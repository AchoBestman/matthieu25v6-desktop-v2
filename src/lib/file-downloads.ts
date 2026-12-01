// Pilotage des téléchargements de fichiers (audio, PDF…) : démarrer, mettre en
// pause, reprendre (même après un redémarrage) et annuler.
import { invoke } from "@tauri-apps/api/core";
import { downloadDir } from "@tauri-apps/api/path";
import {
  endDownload,
  isDownloadRunning,
  trackDownload,
  updateDownload,
} from "./active-downloads";
import {
  DownloadHistoryItem,
  findHistory,
  loadHistory,
  removeFromHistory,
  saveHistory,
  updateHistory,
} from "./download-history";
import { createPaths, downloadDrogressType, startDownload } from "./utils";
import { handleConfirmAlert } from "./alert-confirm-options";
import { tr } from "@/translation";

export type DownloadResult = "completed" | "paused" | "stopped" | "running";

type ProgressCallback = (progress: downloadDrogressType) => void;

// Le composant qui a lancé le téléchargement continue de recevoir la
// progression, même si la reprise est faite depuis la pastille.
const callbacks = new Map<string, ProgressCallback>();

/** Chemin complet du fichier : il sert aussi d'identifiant du téléchargement. */
export async function fullPathOf(item: DownloadHistoryItem) {
  if (item.filePath) return item.filePath;
  const relative = await createPaths(
    item.lng,
    item.folder,
    item.fileName,
    item.extension ?? "mp3"
  );
  return `${await downloadDir()}/${relative}`;
}

export async function runFileDownload(
  item: DownloadHistoryItem,
  onProgress?: ProgressCallback
): Promise<DownloadResult> {
  const filePath = await fullPathOf(item);
  if (onProgress) callbacks.set(filePath, onProgress);
  if (isDownloadRunning(filePath)) return "running";

  const current: DownloadHistoryItem = {
    ...item,
    filePath,
    status: "downloading",
  };
  updateHistory(current);
  trackDownload(filePath, current.fileOriginalName || current.fileName, {
    progress: {
      percent: current.progress,
      downloadSize: current.downloadedSize,
      totalSize: current.totalSize,
    },
    pause: () => pauseFileDownload(current),
    cancel: () => cancelFileDownload(current),
  });

  try {
    return await startDownload(
      filePath,
      current.url,
      // Ne jamais réinscrire une entrée que l'utilisateur vient d'annuler.
      (changes) => {
        const stored = findHistory(current.fileName, current.folder);
        if (stored) updateHistory({ ...stored, ...changes });
      },
      (progress) => {
        updateDownload(filePath, progress);
        callbacks.get(filePath)?.(progress);
      }
    );
  } finally {
    endDownload(filePath);
  }
}

export async function pauseFileDownload(item: DownloadHistoryItem) {
  await invoke("pause_download", { id: await fullPathOf(item) });
}

export async function resumeFileDownload(item: DownloadHistoryItem) {
  if (!navigator.onLine) {
    handleConfirmAlert(tr("alert.cannot_download"));
    return "paused" as const;
  }
  // Repartir de l'état le plus récent (progression enregistrée)
  const latest = findHistory(item.fileName, item.folder) ?? item;
  return runFileDownload(latest).catch((error) => {
    console.error("❌ Download failed:", error);
    return "paused" as const;
  });
}

export async function cancelFileDownload(item: DownloadHistoryItem) {
  const filePath = await fullPathOf(item);
  // Retirer d'abord de l'historique, pour que rien ne le réinscrive ensuite.
  removeFromHistory(item.fileName, item.folder);
  callbacks.delete(filePath);
  await invoke("cancel_download", { id: filePath });
  await invoke("discard_download", { fileFullPath: filePath });
  window.dispatchEvent(new Event("downloadHistoryUpdated"));
}

/**
 * Au démarrage, aucun téléchargement n'est en cours : ceux restés inachevés
 * (application fermée, coupure) passent « en pause » et peuvent être repris.
 */
export function markInterruptedDownloads() {
  saveHistory(
    loadHistory().map((item) =>
      item.status !== "completed" && item.progress < 100
        ? { ...item, status: "paused" }
        : item
    )
  );
}
