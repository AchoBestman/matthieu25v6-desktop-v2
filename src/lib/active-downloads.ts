import { useSyncExternalStore } from "react";
import { downloadDrogressType } from "./utils";

// Suivi global des téléchargements en cours. Il vit en dehors des composants :
// un téléchargement réduit reste visible même si l'on change de page.
export type ActiveDownload = {
  key: string;
  title: string;
  progress: downloadDrogressType;
  pause?: () => void;
  cancel?: () => void;
};

type State = { downloads: ActiveDownload[]; openModals: number };

let state: State = { downloads: [], openModals: 0 };
const listeners = new Set<() => void>();

const setState = (next: State) => {
  state = next;
  listeners.forEach((listener) => listener());
};

export const isDownloadRunning = (key: string) =>
  state.downloads.some((d) => d.key === key);

export const trackDownload = (
  key: string,
  title: string,
  options: Partial<Pick<ActiveDownload, "progress" | "pause" | "cancel">> = {}
) => {
  const entry: ActiveDownload = {
    progress: { percent: 0, downloadSize: 0, totalSize: 0 },
    ...options,
    key,
    title,
  };
  setState({
    ...state,
    downloads: [...state.downloads.filter((d) => d.key !== key), entry],
  });
};

export const updateDownload = (key: string, progress: downloadDrogressType) => {
  setState({
    ...state,
    downloads: state.downloads.map((d) =>
      d.key === key ? { ...d, progress } : d
    ),
  });
};

export const endDownload = (key: string) => {
  setState({
    ...state,
    downloads: state.downloads.filter((d) => d.key !== key),
  });
};

/** Une fenêtre de progression est affichée : la pastille se cache. */
export const registerOpenModal = () => {
  setState({ ...state, openModals: state.openModals + 1 });
  return () => setState({ ...state, openModals: state.openModals - 1 });
};

export const useActiveDownloads = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state
  );
