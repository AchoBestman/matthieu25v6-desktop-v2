use futures_util::StreamExt;
use reqwest::header::{CONTENT_RANGE, ETAG, IF_RANGE, LAST_MODIFIED, RANGE};
use reqwest::{Client, Response, StatusCode};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};
use tokio::fs;
use tokio::fs::OpenOptions;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio_util::sync::CancellationToken;

#[derive(Serialize, Clone)]
#[serde(rename_all = "PascalCase")]
pub enum DownloadStatus {
    Downloading,
    Paused,
    Completed,
    Failed(String),
    Cancelled,
}

#[derive(Serialize, Clone)]
pub struct DownloadProgress {
    pub id: String,
    pub file_path: String,
    pub percent: f64,
    pub downloaded_mb: f64,
    pub total_mb: f64,
    pub status: DownloadStatus, // état actuel
}

/// Informations conservées à côté du fichier partiel pour pouvoir reprendre,
/// même après un redémarrage de l'application.
#[derive(Serialize, Deserialize, Default, Clone)]
struct PartMeta {
    url: String,
    /// ETag fort ou Last-Modified : garantit que le fichier distant n'a pas changé.
    validator: Option<String>,
    total: u64,
}

#[derive(Clone)]
pub struct TaskHandle {
    token: CancellationToken,
    /// Vrai : l'arrêt demandé est une pause (on garde le fichier partiel).
    pause: Arc<AtomicBool>,
}

pub struct DownloadManager {
    pub tasks: Mutex<HashMap<String, TaskHandle>>,
}

impl DownloadManager {
    //constructor, don't forget to initialize in main.rs
    pub fn new() -> Self {
        Self {
            tasks: Mutex::new(HashMap::new()),
        }
    }

    /// Refuse un second téléchargement du même fichier en parallèle.
    fn add_task(&self, id: &str) -> Option<TaskHandle> {
        let mut tasks = self.tasks.lock().unwrap();
        if tasks.contains_key(id) {
            return None;
        }
        let handle = TaskHandle {
            token: CancellationToken::new(),
            pause: Arc::new(AtomicBool::new(false)),
        };
        tasks.insert(id.to_string(), handle.clone());
        Some(handle)
    }

    fn remove_task(&self, id: &str) {
        self.tasks.lock().unwrap().remove(id);
    }

    fn stop_task(&self, id: &str, pause: bool) -> bool {
        match self.tasks.lock().unwrap().get(id) {
            Some(handle) => {
                handle.pause.store(pause, Ordering::SeqCst);
                handle.token.cancel();
                true
            }
            None => false,
        }
    }
}

fn part_path(final_path: &str) -> PathBuf {
    PathBuf::from(format!("{final_path}.part"))
}

fn meta_path(final_path: &str) -> PathBuf {
    PathBuf::from(format!("{final_path}.part.json"))
}

async fn discard_partial(final_path: &str) {
    let _ = fs::remove_file(part_path(final_path)).await;
    let _ = fs::remove_file(meta_path(final_path)).await;
}

async fn read_meta(final_path: &str) -> Option<PartMeta> {
    let raw = fs::read(meta_path(final_path)).await.ok()?;
    serde_json::from_slice(&raw).ok()
}

/// "bytes 1000-1999/5000" -> (1000, 5000)
fn parse_content_range(response: &Response) -> Option<(u64, u64)> {
    let value = response.headers().get(CONTENT_RANGE)?.to_str().ok()?;
    let (range, total) = value.strip_prefix("bytes ")?.split_once('/')?;
    let start = range.split_once('-')?.0;
    Some((start.parse().ok()?, total.parse().ok()?))
}

fn validator_of(response: &Response) -> Option<String> {
    let header = |name| {
        response
            .headers()
            .get(name)
            .and_then(|v| v.to_str().ok())
            .map(str::to_string)
    };
    header(ETAG)
        .filter(|etag| !etag.starts_with("W/"))
        .or_else(|| header(LAST_MODIFIED))
}

fn progress_of(
    id: &str,
    final_path: &str,
    received: u64,
    total: u64,
    status: DownloadStatus,
) -> DownloadProgress {
    let mb = |bytes: u64| bytes as f64 / (1024.0 * 1024.0);
    DownloadProgress {
        id: id.to_string(),
        file_path: Path::new(final_path)
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default(),
        percent: if total > 0 {
            (received as f64 / total as f64) * 100.0
        } else {
            0.0
        },
        downloaded_mb: mb(received),
        total_mb: mb(total),
        status,
    }
}

fn emit(app_handle: &AppHandle, progress: &DownloadProgress) {
    let _ = app_handle.emit("download_progress", Some(progress.clone()));
}

/// Arrêt demandé par l'utilisateur : pause (on garde tout) ou annulation (on efface).
async fn stopped(
    handle: &TaskHandle,
    app_handle: &AppHandle,
    id: &str,
    final_path: &str,
    received: u64,
    total: u64,
) -> Result<DownloadProgress, String> {
    if handle.pause.load(Ordering::SeqCst) {
        let progress = progress_of(id, final_path, received, total, DownloadStatus::Paused);
        emit(app_handle, &progress);
        return Ok(progress);
    }
    discard_partial(final_path).await;
    emit(
        app_handle,
        &progress_of(id, final_path, received, total, DownloadStatus::Cancelled),
    );
    Err("Download cancelled".into())
}

async fn finish(
    app_handle: &AppHandle,
    id: &str,
    final_path: &str,
    total: u64,
) -> Result<DownloadProgress, String> {
    // --- remplacer l'ancien fichier par le nouveau ---
    fs::rename(part_path(final_path), final_path)
        .await
        .map_err(|e| e.to_string())?;
    let _ = fs::remove_file(meta_path(final_path)).await;

    let mut progress = progress_of(id, final_path, total, total, DownloadStatus::Completed);
    progress.percent = 100.0;
    emit(app_handle, &progress);
    Ok(progress)
}

async fn run(
    handle: &TaskHandle,
    app_handle: &AppHandle,
    id: &str,
    url: &str,
    final_path: &str,
) -> Result<DownloadProgress, String> {
    let client = Client::new();

    // Reprise possible seulement si le fichier partiel vient de la même adresse.
    let mut meta = read_meta(final_path)
        .await
        .filter(|m| m.url == url)
        .unwrap_or_default();
    let mut offset = if meta.url.is_empty() {
        0
    } else {
        fs::metadata(part_path(final_path))
            .await
            .map(|m| m.len())
            .unwrap_or(0)
    };

    // Au plus deux essais : si la reprise est refusée, on repart de zéro.
    let (response, total) = loop {
        // Toujours l'adresse d'origine : les liens signés après redirection expirent.
        let mut request = client.get(url);
        if offset > 0 {
            request = request.header(RANGE, format!("bytes={offset}-"));
            if let Some(validator) = &meta.validator {
                request = request.header(IF_RANGE, validator.clone());
            }
        }

        let response = tokio::select! {
            _ = handle.token.cancelled() => {
                return stopped(handle, app_handle, id, final_path, offset, meta.total).await;
            }
            result = request.send() => result.map_err(|e| e.to_string())?,
        };

        match response.status() {
            StatusCode::PARTIAL_CONTENT if offset > 0 => match parse_content_range(&response) {
                Some((start, total))
                    if start == offset && (meta.total == 0 || meta.total == total) =>
                {
                    break (response, total);
                }
                _ => {
                    discard_partial(final_path).await;
                    offset = 0;
                }
            },
            StatusCode::RANGE_NOT_SATISFIABLE if offset > 0 => {
                if meta.total > 0 && offset == meta.total {
                    return finish(app_handle, id, final_path, meta.total).await;
                }
                discard_partial(final_path).await;
                offset = 0;
            }
            // 200 : le serveur renvoie tout le fichier (pas de reprise, ou fichier modifié)
            StatusCode::OK => {
                offset = 0;
                let total = response.content_length().unwrap_or(0);
                meta.validator = validator_of(&response);
                break (response, total);
            }
            status => {
                let message = format!("Upstream error: {status}");
                emit(
                    app_handle,
                    &progress_of(
                        id,
                        final_path,
                        offset,
                        meta.total,
                        DownloadStatus::Failed(message.clone()),
                    ),
                );
                return Err(message);
            }
        }
    };

    meta.url = url.to_string();
    meta.total = total;
    let raw = serde_json::to_vec(&meta).map_err(|e| e.to_string())?;
    fs::write(meta_path(final_path), raw)
        .await
        .map_err(|e| e.to_string())?;

    let mut options = OpenOptions::new();
    if offset > 0 {
        options.append(true);
    } else {
        options.write(true).create(true).truncate(true);
    }
    let mut file = options
        .open(part_path(final_path))
        .await
        .map_err(|e| e.to_string())?;

    let mut received = offset;
    let mut stream = response.bytes_stream();

    loop {
        // La pause agit tout de suite, même si le réseau ne répond plus.
        let next = tokio::select! {
            biased;
            _ = handle.token.cancelled() => {
                file.flush().await.map_err(|e| e.to_string())?;
                drop(file);
                return stopped(handle, app_handle, id, final_path, received, total).await;
            }
            chunk = stream.next() => chunk,
        };
        let Some(chunk) = next else { break };

        // En cas d'erreur réseau, le fichier partiel est gardé : reprise possible.
        let data = match chunk {
            Ok(data) => data,
            Err(error) => {
                let _ = file.flush().await;
                return Err(error.to_string());
            }
        };
        file.write_all(&data).await.map_err(|e| e.to_string())?;
        received += data.len() as u64;

        emit(
            app_handle,
            &progress_of(id, final_path, received, total, DownloadStatus::Downloading),
        );
    }

    file.flush().await.map_err(|e| e.to_string())?;
    drop(file);

    if total > 0 && received != total {
        return Err("Incomplete download".into());
    }

    finish(app_handle, id, final_path, received).await
}

#[tauri::command]
pub async fn download_audio(
    id: String,
    url: String,
    file_full_path: String, // chemin complet fourni par React
    app_handle: AppHandle,
    manager: tauri::State<'_, DownloadManager>,
) -> Result<DownloadProgress, String> {
    let Some(handle) = manager.add_task(&id) else {
        return Err("Download already running".into());
    };
    let result = run(&handle, &app_handle, &id, &url, &file_full_path).await;
    manager.remove_task(&id);
    result
}

#[tauri::command]
pub fn pause_download(id: String, manager: tauri::State<'_, DownloadManager>) -> bool {
    manager.stop_task(&id, true)
}

#[tauri::command]
pub fn cancel_download(id: String, manager: tauri::State<'_, DownloadManager>) -> bool {
    manager.stop_task(&id, false)
}

/// Efface le fichier partiel d'un téléchargement abandonné (en pause ou interrompu).
/// Ne supprime jamais le fichier final : seulement `.part` et `.part.json`.
#[tauri::command]
pub async fn discard_download(file_full_path: String) {
    discard_partial(&file_full_path).await;
}

/// Installe une base de langue téléchargée : vérifie que c'est bien une base
/// SQLite, la copie à la place de l'ancienne, puis efface le fichier reçu.
/// La copie écrase le contenu sans renommer, ce qui reste possible sous Windows
/// quand la base est ouverte.
async fn install_db(db_path: &str) -> Result<(), String> {
    if !db_path.ends_with(".db") {
        return Err("Not a database path".into());
    }
    let staging = format!("{db_path}.download");

    let mut header = [0u8; 16];
    let mut file = fs::File::open(&staging).await.map_err(|e| e.to_string())?;
    let read = file.read_exact(&mut header).await;
    drop(file);
    if read.is_err() || &header != b"SQLite format 3\0" {
        let _ = fs::remove_file(&staging).await;
        return Err("Downloaded file is not a SQLite database".into());
    }

    fs::copy(&staging, db_path)
        .await
        .map_err(|e| e.to_string())?;
    let _ = fs::remove_file(&staging).await;
    Ok(())
}

#[tauri::command]
pub async fn install_database(db_path: String) -> Result<(), String> {
    install_db(&db_path).await
}
