// Téléchargement des bases de langue, avec pause et reprise (même après un
// redémarrage). La base est reçue dans un fichier à part (`.download`) et ne
// remplace l'ancienne qu'une fois complète et vérifiée : pendant une pause ou
// après une coupure, la base installée reste intacte.
import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { appDataDir, join } from "@tauri-apps/api/path";
import { mkdir } from "@tauri-apps/plugin-fs";
import {
  endDownload,
  isDownloadRunning,
  trackDownload,
  updateDownload,
} from "./active-downloads";
import { AppDataUpdate, updateLangueLastUpdate } from "./db-updates";
import { API_URL } from "./env";
import {
  AppDatabaseDir,
  downloadDrogressType,
  getDbInfo,
  startDownload,
} from "./utils";
import { handleConfirmAlert } from "./alert-confirm-options";
import { tr } from "@/translation";

export const LANGUE_INSTALLED_EVENT = "langueInstalled";
const STORAGE_KEY = "langueDownloads";
// Les bases de langue (non communes), comme dans le menu des langues
const IS_COMMON = false;

export type LangueDownload = {
  initial: string;
  name: string;
  progress: number;
  downloadedSize: number;
  totalSize: number;
  status: "downloading" | "paused";
  update?: AppDataUpdate; // mise à jour à valider une fois la base installée
};

export type LangueDownloadResult =
  | "completed"
  | "paused"
  | "stopped"
  | "running";

type ProgressCallback = (progress: downloadDrogressType) => void;

export const langueDownloadKey = (initial: string) => `db:${initial}`;

// ---------- Enregistrements persistés ----------

const load = (): LangueDownload[] => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
  } catch {
    return [];
  }
};

let snapshot: LangueDownload[] = load();
const listeners = new Set<() => void>();

const store = (items: LangueDownload[]) => {
  snapshot = items;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  listeners.forEach((listener) => listener());
};

export const findLangueDownload = (initial: string) =>
  snapshot.find((item) => item.initial === initial);

const put = (record: LangueDownload) =>
  store([
    ...snapshot.filter((item) => item.initial !== record.initial),
    record,
  ]);

// Ne jamais réinscrire un téléchargement que l'utilisateur vient d'annuler.
const patch = (initial: string, changes: Partial<LangueDownload>) => {
  const current = findLangueDownload(initial);
  if (current) put({ ...current, ...changes });
};

const drop = (initial: string) =>
  store(snapshot.filter((item) => item.initial !== initial));

export const useLangueDownloads = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => snapshot
  );

// Au démarrage, rien n'est en cours : les téléchargements inachevés sont en pause.
store(snapshot.map((item) => ({ ...item, status: "paused" })));

// ---------- Pilotage ----------

const callbacks = new Map<string, ProgressCallback>();
// Pause ou annulation demandée avant que le transfert Rust ne soit lancé
const requested = new Map<string, "pause" | "cancel">();

// La base est reçue dans `<base>.download`, puis installée par Rust
// (commande install_database).
async function pathsOf(initial: string) {
  const dbInfo = await getDbInfo(initial, IS_COMMON);
  const dbFull = await join(await appDataDir(), dbInfo.dbpath);
  return { dbInfo, dbFull, stagingFull: `${dbFull}.download` };
}

export async function runLangueDownload(
  initial: string,
  name: string,
  update?: AppDataUpdate,
  onProgress?: ProgressCallback
): Promise<LangueDownloadResult> {
  const key = langueDownloadKey(initial);
  if (onProgress) callbacks.set(key, onProgress);
  if (isDownloadRunning(key)) return "running";

  const previous = findLangueDownload(initial);
  const record: LangueDownload = {
    initial,
    name,
    progress: previous?.progress ?? 0,
    downloadedSize: previous?.downloadedSize ?? 0,
    totalSize: previous?.totalSize ?? 0,
    update: update ?? previous?.update,
    status: "downloading",
  };
  requested.delete(key);
  put(record);

  const emit = (progress: downloadDrogressType) => {
    updateDownload(key, progress);
    callbacks.get(key)?.(progress);
  };

  trackDownload(key, name, {
    progress: {
      percent: record.progress,
      downloadSize: record.downloadedSize,
      totalSize: record.totalSize,
    },
    pause: () => pauseLangueDownload(initial),
    cancel: () => cancelLangueDownload(initial),
  });

  try {
    const { dbInfo, dbFull, stagingFull } = await pathsOf(initial);
    await mkdir(dbInfo.subdir, { baseDir: AppDatabaseDir, recursive: true });

    const response = await fetch(
      `${API_URL}/${initial}/download-url?t=${Date.now()}`,
      { cache: "no-store" }
    );
    if (!response.ok) throw new Error("Failed to fetch signed url.");
    const { download_url } = (await response.json()) as {
      download_url: string;
    };

    const asked = requested.get(key);
    if (asked === "cancel") return "stopped";
    if (asked === "pause") {
      patch(initial, { status: "paused" });
      return "paused";
    }

    // 100 % n'est annoncé qu'après l'installation de la base
    let last: downloadDrogressType | undefined;
    const result = await startDownload(
      stagingFull,
      download_url,
      ({ progress, downloadedSize, totalSize }) => {
        if (progress === undefined || progress >= 100) return;
        patch(initial, {
          progress,
          downloadedSize: downloadedSize ?? 0,
          totalSize: totalSize ?? 0,
        });
      },
      (progress) => {
        last = progress;
        emit({ ...progress, percent: Math.min(progress.percent, 99) });
      }
    );

    if (result === "paused") {
      patch(initial, { status: "paused" });
      return "paused";
    }
    if (result === "stopped") return "stopped";

    await invoke("install_database", { dbPath: dbFull });
    const done = findLangueDownload(initial)?.update ?? record.update;
    if (done) await updateLangueLastUpdate(done);
    drop(initial);
    emit({
      percent: 100,
      downloadSize: last?.totalSize ?? 0,
      totalSize: last?.totalSize ?? 0,
    });
    callbacks.delete(key);
    window.dispatchEvent(new Event(LANGUE_INSTALLED_EVENT));
    return "completed";
  } catch (error) {
    // Coupure réseau… : le fichier partiel est gardé, la reprise reste possible
    patch(initial, { status: "paused" });
    throw error;
  } finally {
    endDownload(key);
  }
}

export async function pauseLangueDownload(initial: string) {
  requested.set(langueDownloadKey(initial), "pause");
  const { stagingFull } = await pathsOf(initial);
  await invoke("pause_download", { id: stagingFull });
}

export async function resumeLangueDownload(initial: string) {
  const record = findLangueDownload(initial);
  if (!record) return;
  if (!navigator.onLine) {
    handleConfirmAlert(tr("alert.cannot_download"));
    return;
  }
  await runLangueDownload(initial, record.name, record.update).catch((error) =>
    console.error("Error downloading database:", error)
  );
}

export async function cancelLangueDownload(initial: string) {
  const key = langueDownloadKey(initial);
  requested.set(key, "cancel");
  drop(initial);
  callbacks.delete(key);
  const { stagingFull } = await pathsOf(initial);
  await invoke("cancel_download", { id: stagingFull });
  await invoke("discard_download", { fileFullPath: stagingFull });
}
