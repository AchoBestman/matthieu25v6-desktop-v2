import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { downloadDrogressType } from "@/lib/utils";
import { tr } from "@/translation";
import { Delete, Minus, Pause, Play } from "lucide-react";
import { useEffect } from "react";
import { registerOpenModal } from "@/lib/active-downloads";

const DownloadProgressModal = ({
  open,
  onOpenChange,
  title,
  progress,
  cancel,
  stopDownloading,
  type,
  itemName,
  paused,
  onTogglePause,
}: {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  stopDownloading?: () => void;
  title: string;
  progress: downloadDrogressType;
  cancel?: boolean;
  type?: string;
  itemName?: string; // titre de ce qui est téléchargé
  paused?: boolean;
  onTogglePause?: () => void;
}) => {
  useEffect(() => {
    if (open) return registerOpenModal();
  }, [open]);

  return (
    <div>
      <AlertDialog open={open} onOpenChange={onOpenChange}>
        <AlertDialogContent className="bg-pkp-sand dark:bg-gray-800 border-pkp-ocean dark:border-white border-2">
          <AlertDialogHeader>
            <AlertDialogTitle className="italic text-sm">
              {progress.percent === 100
                ? tr("download.langue_is_downloaded")
                : title}
            </AlertDialogTitle>
            {itemName && (
              <p className="text-sm font-bold break-words">{itemName}</p>
            )}
            <div className="w-full italic">
              <div className="flex items-center space-x-2 w-full">
                <div className="relative flex-1 h-4 bg-gray-200 rounded overflow-hidden">
                  <div
                    className="bg-blue-600 h-full transition-all duration-300"
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
                {(!type || (type && type !== "appLoad")) && (
                  <Delete
                    className="text-red-500 cursor-pointer"
                    onClick={() => {
                      if (progress.percent !== 100) {
                        stopDownloading?.();
                        onOpenChange(false);
                      }
                    }}
                  />
                )}
              </div>
              <div className="flex my-2 justify-between">
                <div>{progress.percent}%</div>
                {progress.totalSize > 0 && (
                  <div className="mr-1">
                    {progress.downloadSize + "M"} / {progress.totalSize + "M"}
                  </div>
                )}
              </div>
            </div>
          </AlertDialogHeader>
          {(!type ||
            (type && type !== "appLoad") ||
            progress.percent === 100) && (
            <AlertDialogFooter>
              {onTogglePause && progress.percent < 100 && (
                <button
                  type="button"
                  onClick={onTogglePause}
                  className="border-pkp-ocean italic dark:border-white border-2 cursor-pointer inline-flex h-9 items-center justify-center rounded-md px-4 text-sm font-medium"
                >
                  {paused ? (
                    <Play className="mr-1 h-4 w-4" />
                  ) : (
                    <Pause className="mr-1 h-4 w-4" />
                  )}
                  {paused ? tr("button.resume") : tr("button.pause")}
                </button>
              )}
              {cancel && (
                <AlertDialogCancel className="border-pkp-ocean italic dark:border-white border-2 cursor-pointer">
                  {progress.percent === 100 ? (
                    tr("button.close")
                  ) : (
                    <>
                      <Minus className="mr-1 h-4 w-4" />
                      {tr("button.minimize")}
                    </>
                  )}
                </AlertDialogCancel>
              )}
            </AlertDialogFooter>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default DownloadProgressModal;
