"use client";
import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { AudioFolder, createPaths, downloadDrogressType, FileExtension } from "@/lib/utils";
import { tr } from "@/translation";
import DownloadProgressModal from "../dialog/download-progress-modal";
import { useLangue } from "@/context/langue-context";
import { handleConfirmAlert } from "@/lib/alert-confirm-options";
import { DownloadHistoryItem, findHistory } from "@/lib/download-history";
import { downloadDir } from "@tauri-apps/api/path";
import {
  cancelFileDownload,
  pauseFileDownload,
  runFileDownload,
} from "@/lib/file-downloads";

export async function downloadAudioWithProgress(
  initial: string,
  url: string,
  subFolder: AudioFolder,
  fileName: string,
  modelId: number,
  onProgress?: (percent: downloadDrogressType) => void,
  fileOriginalName?: string,
  albumId?:number,
  extension: FileExtension = "mp3"
) {
  //, { redirect: "follow" }
  const filePath = await createPaths(initial,subFolder, fileName, extension);
  const downloads = await downloadDir();
  const fullPath = `${downloads}/${filePath}`;

  // Reprendre là où l'on s'était arrêté si ce fichier est resté inachevé
  const previous = findHistory(fileName, subFolder);
  const resumable =
    previous && previous.url === url && previous.progress < 100
      ? previous
      : undefined;

  const historyItem: DownloadHistoryItem = {
    fileName,
    fileOriginalName: fileOriginalName || "",
    url,
    lng: initial,
    folder: subFolder,
    progress: resumable?.progress ?? 0,
    downloadedSize: resumable?.downloadedSize ?? 0,
    totalSize: resumable?.totalSize ?? 0,
    status: "downloading",
    modelId,
    albumId,
    extension,
    filePath: fullPath,
  };

  return runFileDownload(historyItem, onProgress);
}

export const DownloadButton = ({
  audioUrl,
  fileName,
  subFolder,
  setFinishedDownload,
  children,
  fileOriginalName,
  modelId,
  albumId
}: {
  audioUrl: string;
  fileName: string;
  subFolder: AudioFolder;
  setFinishedDownload: (state: boolean) => void;
  children?: React.ReactNode;
  fileOriginalName?: string,
  modelId: number,
  albumId?:number
}) => {
  const { lng } = useLangue();
  const [isDownloading, setIsDownloading] = useState(false);
  const [progress, setProgress] = useState<downloadDrogressType>({
    percent: 0,
    downloadSize: 0,
    totalSize: 0,
  });
  const [openProgress, setOpenProgress] = useState<boolean>(false);

  const onOpenChangeProgress = () => {
    setOpenProgress(!openProgress);
  };

  const [paused, setPaused] = useState(false);

  const stopDownloading = async () => {
    const item = findHistory(fileName, subFolder);
    if (item) await cancelFileDownload(item);
    setPaused(false);
  };

  useEffect(() => {
    if (progress.percent === 100) {
      setFinishedDownload(true);
    }

    //console.log(progress, 'song progress')
    return () => {};
  }, [progress]);

  const download = async () => {
    try {
      setPaused(false);
      setIsDownloading(true);
      setFinishedDownload(false);
      const result = await downloadAudioWithProgress(
        lng,
        audioUrl,
        subFolder,
        fileName,
        modelId,
        (percent) => {
          setProgress(percent);
        },
        fileOriginalName,
        albumId
      );
      setPaused(result === "paused");
    } catch (error) {
      console.error("❌ Download failed:", error);
      // Coupure : le fichier partiel est gardé, on propose de reprendre
      setPaused(Boolean(findHistory(fileName, subFolder)));
    } finally {
      setIsDownloading(false);
    }
  };

  const handleDownload = async () => {
    if (!navigator.onLine) {
      handleConfirmAlert(tr("alert.cannot_download"))
      return;
    }
    onOpenChangeProgress();
    await download();
  };

  const togglePause = async () => {
    if (!paused) {
      const item = findHistory(fileName, subFolder);
      if (item) await pauseFileDownload(item);
      return;
    }
    if (!navigator.onLine) {
      handleConfirmAlert(tr("alert.cannot_download"))
      return;
    }
    await download();
  };

  return (
    <div className="">
      <DownloadProgressModal
        open={openProgress}
        onOpenChange={onOpenChangeProgress}
        progress={progress}
        title={tr("download.waiting_for_downloaded_audio")}
        cancel={true}
        stopDownloading={stopDownloading}
        itemName={fileOriginalName || fileName}
        paused={paused}
        onTogglePause={togglePause}
      />
      <div onClick={handleDownload} id="downloadBtn">
        {children || (
          <Button disabled={isDownloading}>
            {isDownloading ? (
              <div style={{ marginTop: "10px" }}>
                <progress
                  style={{ backgroundColor: "white" }}
                  value={progress.percent}
                  max={100}
                />
                <div className="flex my-2 justify-between">
                  <div>{progress.percent}%</div>
                  {progress.totalSize > 0 && (
                    <div className="mr-1">
                      {progress.downloadSize + "M"} / {progress.totalSize + "M"}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              tr("button.audio")
            )}
          </Button>
        )}
      </div>
    </div>
  );
};
