import { STORAGE_KEY } from "./env";
import { AudioFolder, FileExtension } from "./utils";

type DownloadStatus =
  | "downloading"
  | "paused"
  | "completed"
  | "cancelled"
  | "error";

export interface DownloadHistoryItem {
  fileName: string;
  fileOriginalName: string;
  lng: string;
  url: string;
  folder: AudioFolder;
  progress: number; // %
  downloadedSize: number; // en MB
  totalSize: number; // en MB
  status: DownloadStatus;
  modelId: number;
  albumId?: number;
  extension?: FileExtension;
  filePath?: string; // chemin complet, nécessaire pour reprendre
}

export function loadHistory(): DownloadHistoryItem[] {
  const data = localStorage.getItem(STORAGE_KEY);
  return data ? JSON.parse(data) : [];
}

export function saveHistory(history: DownloadHistoryItem[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
}

export function updateHistory(item: DownloadHistoryItem) {
  const history = loadHistory();
  const idx = history.findIndex(
    (h) => h.fileName === item.fileName && h.folder === item.folder
  );
  if (idx >= 0) history[idx] = item;
  else history.push(item);
  saveHistory(history);
}

export const findHistory = (fileName: string, folder: AudioFolder) =>
  loadHistory().find((h) => h.fileName === fileName && h.folder === folder);

/** Retire une seule entrée (plusieurs fichiers peuvent partager le même modelId). */
export const removeFromHistory = (fileName: string, folder: AudioFolder) => {
  saveHistory(
    loadHistory().filter(
      (h) => !(h.fileName === fileName && h.folder === folder)
    )
  );
};

export const clearHistory = (modelId: number) => {
  const response = loadHistory().filter((h) => h.modelId !== modelId);
  saveHistory(response);
};

// Efface l'historique des fichiers terminés ; les téléchargements en cours ou
// en pause sont conservés.
export const clearHistories = () => {
  saveHistory(loadHistory().filter((h) => h.progress < 100));
};

export const getHistory = (id: number, type: '-'|'+', firstAudioId?: number) => {
  const history = loadHistory();

  if (history.length === 0) return undefined;

  let index = history.findIndex(h => h.modelId === id);

  if (index >= 0) {
    // trouvé → retourner le suivant ou le précédent selon le type
    let response = history[
      type === '+'
        ? Math.min(index + 1, history.length - 1)
        : Math.max(index - 1, 0)
    ];

    if(!response && firstAudioId){
      index = history.findIndex(h => h.modelId === firstAudioId);
      response = history[index]
    }

    return response
  }

  // toujours pas trouvé → aucun élément
  return undefined;
};
