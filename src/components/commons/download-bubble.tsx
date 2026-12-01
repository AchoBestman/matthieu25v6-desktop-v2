import { useEffect, useState } from "react";
import { Download, Minus, Pause, Play, X } from "lucide-react";
import { useDownloadHistory } from "@/context/download-history-context";
import {
  cancelFileDownload,
  resumeFileDownload,
} from "@/lib/file-downloads";
import {
  cancelLangueDownload,
  langueDownloadKey,
  resumeLangueDownload,
  useLangueDownloads,
} from "@/lib/langue-downloads";
import { useActiveDownloads } from "@/lib/active-downloads";
import { handleConfirmAlert } from "@/lib/alert-confirm-options";
import { tr } from "@/translation";

// Pastille « téléchargements réduits » : rond en bas à droite avec le nombre de
// téléchargements en cours et leur progression globale. Un clic ouvre la liste.
const DownloadBubble = () => {
  const { downloads: running, openModals } = useActiveDownloads();
  const { history } = useDownloadHistory();
  const langueDownloads = useLangueDownloads();
  const [expanded, setExpanded] = useState(false);
  // Les téléchargements en pause (y compris d'une session précédente) viennent
  // de l'historique ; ceux en cours, du suivi en mémoire.
  const paused = history
    .filter(
      (item) =>
        item.status === "paused" &&
        !running.some((d) => d.key === item.filePath)
    )
    .map((item) => ({
      key: item.filePath ?? `${item.folder}:${item.fileName}`,
      title: item.fileOriginalName || item.fileName,
      progress: {
        percent: item.progress,
        downloadSize: item.downloadedSize,
        totalSize: item.totalSize,
      },
      pause: undefined,
      resume: () => resumeFileDownload(item),
      cancel: () => cancelFileDownload(item),
    }));
  const pausedLangues = langueDownloads
    .filter(
      (item) =>
        item.status === "paused" &&
        !running.some((d) => d.key === langueDownloadKey(item.initial))
    )
    .map((item) => ({
      key: langueDownloadKey(item.initial),
      title: item.name,
      progress: {
        percent: item.progress,
        downloadSize: item.downloadedSize,
        totalSize: item.totalSize,
      },
      pause: undefined,
      resume: () => resumeLangueDownload(item.initial),
      cancel: () => cancelLangueDownload(item.initial),
    }));
  const downloads = [
    ...running.map((d) => ({ ...d, resume: undefined })),
    ...paused,
    ...pausedLangues,
  ];
  const count = downloads.length;
  const allPaused = count > 0 && running.length === 0;

  useEffect(() => {
    if (count === 0) setExpanded(false);
  }, [count]);

  if (count === 0 || openModals > 0) return null;

  const average = Math.round(
    downloads.reduce((sum, d) => sum + d.progress.percent, 0) / count
  );
  const radius = 26;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="fixed bottom-28 right-5 z-40 flex flex-col items-end gap-3 print:hidden">
      {expanded && (
        <div className="w-80 max-w-[calc(100vw-2.5rem)] rounded-lg border-2 border-pkp-ocean dark:border-white bg-pkp-sand dark:bg-gray-800 p-3 shadow-2xl">
          <div className="mb-2 flex justify-end">
            <button
              type="button"
              className="cursor-pointer"
              aria-label={tr("button.minimize")}
              title={tr("button.minimize")}
              onClick={() => setExpanded(false)}
            >
              <Minus className="h-5 w-5" />
            </button>
          </div>
          <ul className="max-h-72 space-y-3 overflow-y-auto text-sm italic">
            {downloads.map((d) => (
              <li key={d.key}>
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 flex-1 break-words">{d.title}</span>
                  {d.pause && (
                    <button
                      type="button"
                      className="cursor-pointer"
                      aria-label={tr("button.pause")}
                      title={tr("button.pause")}
                      onClick={d.pause}
                    >
                      <Pause className="h-4 w-4" />
                    </button>
                  )}
                  {d.resume && (
                    <button
                      type="button"
                      className="cursor-pointer"
                      aria-label={tr("button.resume")}
                      title={tr("button.resume")}
                      onClick={() => d.resume?.()}
                    >
                      <Play className="h-4 w-4" />
                    </button>
                  )}
                  {d.cancel && (
                    <button
                      type="button"
                      className="cursor-pointer"
                      aria-label={tr("button.cancel")}
                      title={tr("button.cancel")}
                      onClick={() =>
                        handleConfirmAlert(
                          tr("button.confirm_action"),
                          false,
                          () => d.cancel?.()
                        )
                      }
                    >
                      <X className="h-4 w-4 text-red-500" />
                    </button>
                  )}
                </div>
                <div className="mt-1 h-3 overflow-hidden rounded bg-gray-200">
                  <div
                    className="h-full bg-blue-600 transition-all duration-300"
                    style={{ width: `${d.progress.percent}%` }}
                  />
                </div>
                <div className="flex justify-between">
                  <span>{d.progress.percent}%</span>
                  {d.progress.totalSize > 0 && (
                    <span>
                      {d.progress.downloadSize}M / {d.progress.totalSize}M
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        aria-label={`${tr("button.download")} (${count}) ${average}%`}
        title={`${count} — ${average}%`}
        className="relative h-14 w-14 cursor-pointer rounded-full bg-white dark:bg-gray-900 shadow-2xl"
      >
        <svg viewBox="0 0 56 56" className="absolute inset-0 -rotate-90">
          <circle cx="28" cy="28" r={radius} fill="none" strokeWidth="4" className="stroke-gray-200 dark:stroke-gray-700" />
          <circle
            cx="28"
            cy="28"
            r={radius}
            fill="none"
            strokeWidth="4"
            strokeLinecap="round"
            className="stroke-blue-600 transition-all duration-300"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - average / 100)}
          />
        </svg>
        {allPaused ? (
          <Pause className="mx-auto h-6 w-6 text-blue-600 dark:text-white" />
        ) : (
          <Download className="mx-auto h-6 w-6 text-blue-600 dark:text-white" />
        )}
        <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-xs font-bold text-white">
          {count}
        </span>
      </button>
    </div>
  );
};

export default DownloadBubble;
