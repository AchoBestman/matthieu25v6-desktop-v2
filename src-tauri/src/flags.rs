//! Drapeaux des langues absents de l'application : téléchargés depuis le site,
//! puis conservés sur le disque pour fonctionner hors ligne. Passer par Rust
//! évite les restrictions CORS de la webview.
use reqwest::header::CONTENT_TYPE;
use serde::Serialize;
use std::path::Path;
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tokio::fs;

const FLAGS_URL: &str = "https://www.philippekacou.org/images/drapeau";
const MAX_SIZE: usize = 2 * 1024 * 1024;
const EXTENSIONS: [(&str, &str); 6] = [
    ("jpg", "image/jpeg"),
    ("png", "image/png"),
    ("jpeg", "image/jpeg"),
    ("webp", "image/webp"),
    ("svg", "image/svg+xml"),
    ("gif", "image/gif"),
];

#[derive(Serialize)]
pub struct FlagFile {
    mime: String,
    bytes: Vec<u8>,
}

/// Le code sert à composer un nom de fichier et une adresse : caractères sûrs seulement.
fn is_valid_code(code: &str) -> bool {
    (2..=20).contains(&code.len())
        && code
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_')
}

async fn read_cached(dir: &Path, code: &str) -> Option<FlagFile> {
    for (extension, mime) in EXTENSIONS {
        if let Ok(bytes) = fs::read(dir.join(format!("{code}.{extension}"))).await {
            return Some(FlagFile {
                mime: mime.to_string(),
                bytes,
            });
        }
    }
    None
}

/// Essaie chaque extension. `Ok(None)` : le site n'a pas ce drapeau.
async fn download(base_url: &str, dir: &Path, code: &str) -> Result<Option<FlagFile>, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())?;

    for (extension, mime) in EXTENSIONS {
        let response = client
            .get(format!("{base_url}/{code}.{extension}"))
            .send()
            .await
            .map_err(|e| e.to_string())?;

        // Une page d'erreur HTML ne doit jamais être enregistrée comme image
        let is_image = response
            .headers()
            .get(CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .is_some_and(|v| v.starts_with("image/"));
        if !response.status().is_success() || !is_image {
            continue;
        }

        let bytes = response.bytes().await.map_err(|e| e.to_string())?.to_vec();
        if bytes.is_empty() || bytes.len() > MAX_SIZE {
            continue;
        }

        fs::create_dir_all(dir).await.map_err(|e| e.to_string())?;
        // Écriture puis renommage : jamais d'image à moitié écrite dans le cache
        let temp = dir.join(format!("{code}.{extension}.part"));
        fs::write(&temp, &bytes).await.map_err(|e| e.to_string())?;
        fs::rename(&temp, dir.join(format!("{code}.{extension}")))
            .await
            .map_err(|e| e.to_string())?;

        return Ok(Some(FlagFile {
            mime: mime.to_string(),
            bytes,
        }));
    }
    Ok(None)
}

#[tauri::command]
pub async fn fetch_flag(code: String, app_handle: AppHandle) -> Result<Option<FlagFile>, String> {
    if !is_valid_code(&code) {
        return Ok(None);
    }
    let dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("flags");

    if let Some(file) = read_cached(&dir, &code).await {
        return Ok(Some(file));
    }
    download(FLAGS_URL, &dir, &code).await
}
