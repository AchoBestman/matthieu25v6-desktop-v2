import DisplayAlert from "@/components/dialog/display-alert";
import DownloadProgressModal from "@/components/dialog/download-progress-modal";
import SermonHeader from "@/components/sermons/sermon-header";
import { useLangue } from "@/context/langue-context";
import { useSermon } from "@/context/sermon-context";
import { resources } from "@/lib/resources";
import { findBy, findImage, findCommonImage } from "@/lib/resources/sermon";
import {
  createPaths,
  downloadDrogressType,
  FileExtension,
  fileUrlFormat,
  firstSermonVerse,
  getLocalFilePath,
  openFile,
} from "@/lib/utils";
import { Sermon, Verses } from "@/schemas/sermon";
import { tr } from "@/translation";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
  ChangeEvent,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import PageLoader from "@/components/loaders/page-loader";
import { handleConfirmAlert } from "@/lib/alert-confirm-options";
import { useAudioPlayer } from "@/context/audio-player-context";
import { downloadAudioWithProgress } from "@/components/buttons/download-button";

export const Route = createFileRoute("/sermons")({
  component: RouteComponent,
});

export const DownloadVerseLink = ({
  verset,
  sermon,
  lng,
}: {
  verset: Verses;
  sermon: Sermon;
  lng: string;
}) => {
  const { setAudio } = useAudioPlayer();

  const [progress, setProgress] = useState<downloadDrogressType>({
    percent: 0,
    downloadSize: 0,
    totalSize: 0,
  });

  const openLocalFile = async (
    url: string,
    title: string,
    extension: FileExtension
  ) => {
    await getLocalFilePath(lng, "Others", title, "pdf")
      .then(async () => {
        if (extension === "mp3" || extension === "mp4") {
          setAudio(url, title, sermon.id, undefined, true);
        } else {
          const filePath = await createPaths(lng, "Others", title, extension);
          await openFile(filePath);
        }
      })
      .catch(async () => {
        if (!navigator.onLine) {
          handleConfirmAlert(tr("alert.cannot_download"));
          return;
        }
        downloadAudio(url, title, extension);
        if (extension === "mp3" || extension === "mp4") {
          setAudio(url, title, sermon.id, undefined, true);
        } else {
          if (progress.percent === 100) {
            const filePath = await createPaths(lng, "Others", title, extension);
            await openFile(filePath);
          }
        }
      });
  };

  const downloadAudio = async (
    url: string,
    title: string,
    extension: FileExtension
  ) => {
    try {
      await downloadAudioWithProgress(
        lng,
        url,
        "Others",
        title,
        sermon.id,
        (percent) => {
          setProgress(percent);
        },
        title,
        undefined, //file
        extension
      );
    } catch (err) {
      console.error("❌ Download failed:", err);
    }
  };

  const download = async (value: {
    fileName: string | null;
    url: string;
    content: string | null;
    type: string;
  }) => {
    if (!value.url) return;
    const title = fileUrlFormat(value?.fileName || "");

    if (value.type === "audio" || value.type === "video") {
      openLocalFile(value.url, title, value.type === "audio" ? "mp3" : "mp4");
    } else {
      openLocalFile(value.url, title, "pdf");
    }
  };

  if (!verset?.verse_links?.length) return <></>;

  return (
    <div className="text-blue-600 mb-2 pr-2 flex flex-wrap print-hidden">
      {verset.verse_links?.map((value, key) => {
        const label =
          value.type === "audio"
            ? `${tr("table.lien_audio")} ${value.content}`
            : `${tr("table.lien_audio")} ${value.content}(${value.fileName})`;
        const suffix =
          verset?.verse_links?.length && verset?.verse_links?.length > 1
            ? `(${key + 1})`
            : "";

        return (
          <button
            key={key}
            className="cursor-pointer capitalize pr-2 text-left text-blue-600"
            onClick={() => download(value)}
          >
            <span>
              {label}
              {suffix}
            </span>
          </button>
        );
      })}
      {progress.percent > 0 && progress.percent < 100 && (
        <span className="ml-1 text-sm">{progress.percent}%</span>
      )}
    </div>
  );
};

// Mémorisé : le DOM du verset n'est réécrit que si son contenu change, sinon un
// nouveau rendu (image chargée, etc.) ferait perdre la sélection du texte.
const VerseText = memo(function VerseText({ html }: { html: string }) {
  return <span dangerouslySetInnerHTML={{ __html: html }}></span>;
});

function RouteComponent() {
  const { lng, langName } = useLangue();
  const refs = useRef<(HTMLParagraphElement | null)[]>([]);
  const [message, setMessage] = useState<string>("");
  const [open, setOpen] = useState<boolean>(false);
  const [openProgress, setOpenProgress] = useState<boolean>(false);
  const [progress, setProgress] = useState<downloadDrogressType>({
    percent: 0,
    downloadSize: 0,
    totalSize: 0,
  });
  const [finishedDownload, setFinishedDownload] = useState<boolean>(false);
  const [sermonImage, setSermonImage] = useState<{
    name: string;
    blobUrl: string | null;
  }>({ name: "", blobUrl: null });

  const {
    fontSize,
    verseNumber,
    number,
    search,
    setSearch,
    setNumber,
    setVerseNumber,
    verseToSelect,
    setVerseToSelect,
  } = useSermon();

  const {
    data: sermon,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["sermons", number, lng, finishedDownload],
    queryFn: () =>
      findBy(
        resources.sermons,
        lng,
        {
          column: "number",
          value: number,
        },
        [{ table: resources.verses, type: "HasMany" }],
        (percent) => {
          onOpenChangeProgress();
          setProgress(percent);
        }
      ),
  });

  const navigateToSermon = (sermon_number: number, verse_number: number) => {
    if (sermon_number) {
      setNumber(sermon_number.toString());
    }
    if (verse_number) {
      setVerseNumber(verse_number.toString());
    }
  };

  // Fonction pour surligner le texte
  const highlightText = (
    text: string,
    searchTerm: string,
    shouldHighlight: boolean
  ) => {
    if (!searchTerm || searchTerm.trim().length < 3 || !shouldHighlight) {
      return text.replace(/\n/g, "<br>");
    }

    const regex = new RegExp(
      `(${searchTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`,
      "gi"
    );
    return text
      .replace(
        regex,
        '<mark class="bg-yellow-300 dark:bg-yellow-600">$1</mark>'
      )
      .replace(/\n/g, "<br>");
  };

  const handleLocalSearch = (event: ChangeEvent<HTMLInputElement>) => {
    const term = event.target.value;
    setSearch(term);

    if (term.trim().length > 2) {
      // Trouver le premier verset qui contient le terme
      const firstMatchingVerse = sermon?.verses?.find((item) =>
        item.content.toLowerCase().includes(term.toLowerCase())
      );

      if (firstMatchingVerse) {
        const verseIndex = sermon?.verses!.indexOf(firstMatchingVerse) || 0;
        setVerseNumber(firstMatchingVerse.number.toString());

        // Scroller vers le premier élément
        setTimeout(() => {
          refs.current[verseIndex]?.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
        }, 100);
      } else {
        setVerseNumber("");
      }
    } else {
      setVerseNumber("");
    }
  };

  // const handleLocalSearch = (event: ChangeEvent<HTMLInputElement>) => {
  //   const term = event.target.value;
  //   if (term.trim().length > 2) {
  //     const index = sermon?.verses?.find((item) =>
  //       item.content.toLowerCase().includes(term.toLowerCase())
  //     );
  //     if (index?.number) {
  //       setVerseNumber(index?.number.toString());
  //     }
  //     if (!index?.number) {
  //       //clear coloration if text is not found
  //       setVerseNumber("");
  //     }
  //     setSearch(term);
  //   } else {
  //     //clear coloration if text is not found
  //     setVerseNumber("");
  //   }
  // };

  const handleSearch = useCallback(() => {
    if (!verseNumber) return;
    if (sermon?.verses && Number.parseInt(verseNumber) > sermon.verses.length) {
      setMessage(
        `${sermon.chapter} ${tr(
          "home.search_not_found_vers_message"
        )} ${verseNumber}`
      );
      setOpen(true);
    }
    const index = Number.parseInt(verseNumber) - 1; // Convert search to 0-based index
    if (sermon?.verses && index >= 0 && index < sermon.verses.length) {
      refs.current[index]?.scrollIntoView({
        behavior: "smooth", // Smooth scrolling
        block: search ? "center" : "center", // Align to the start of the viewport
      });
    }
  }, [verseNumber, sermon]);

  useEffect(() => {
    handleSearch();
  }, [handleSearch]);

  // Arrivée depuis un résultat de recherche : sélectionner réellement le texte
  // du verset, pour que « Copier » (clic droit ou Ctrl/Cmd+C) fonctionne.
  useEffect(() => {
    if (!verseToSelect || Number(sermon?.number) !== verseToSelect.sermon) return;
    const index =
      sermon?.verses?.findIndex(
        (item) => Number(item.number) === verseToSelect.verse
      ) ?? -1;
    if (index === -1) return;

    // Laisser le panneau de recherche se fermer et la page s'afficher.
    const timer = setTimeout(() => {
      const node = refs.current[index];
      if (!node) return;
      node.scrollIntoView({ behavior: "smooth", block: "center" });
      window.getSelection()?.selectAllChildren(node);
      setVerseToSelect(null);
    }, 500);

    return () => clearTimeout(timer);
  }, [verseToSelect, sermon]);

  useEffect(() => {
    refs.current[0]?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
    setSearch("");
    setVerseNumber("");
    setNumber("1");
  }, [lng]);

  const onOpenChange = () => {
    setOpen(!open);
  };

  const onOpenChangeProgress = () => {
    setOpenProgress(!openProgress);
  };

  async function loadSermonImage() {
    if (!sermon?.cover) {
      setSermonImage({ name: "", blobUrl: null });
      return;
    }

    try {
      const value = await findImage(lng, sermon.cover);
      setSermonImage(value);
    } catch (err1) {
      try {
        const value = await findCommonImage(lng, sermon.cover);
        setSermonImage(value);
      } catch (err2) {
        console.log(err2, "image error");
      }
    }
  }

  useEffect(() => {
    if (sermon) {
      getLocalFilePath(lng, "Sermons", `${sermon.chapter} : ${sermon.title}`)
        .then(() => {
          setFinishedDownload(true);
        })
        .catch(() => {
          setFinishedDownload(false);
        });
    }

    loadSermonImage();
  }, [sermon]);

  useEffect(() => {
    if (sermon) {
      setNumber(`${sermon.number}`);
      setVerseNumber(firstSermonVerse(sermon));
    }
  }, [lng]);

  return (
    <>
      <DisplayAlert
        open={open}
        onOpenChange={onOpenChange}
        message={message}
        title={tr("home.search_not_found_title")}
        cancel={true}
      ></DisplayAlert>
      <DownloadProgressModal
        open={openProgress}
        onOpenChange={onOpenChangeProgress}
        progress={progress}
        title={tr("download.waiting_for_downloaded_langue")}
        cancel={true}
        type="appLoad"
      />
      <PageLoader
        isLoading={isLoading || !sermon}
        loadMessage={
          isError
            ? `${tr("home.sermon_unvailable")} ${langName}`
            : tr("home.waiting")
        }
      >
        <style>{`
          mark {
            background-color: #fef08a;
            color: inherit;
            padding: 0.1em 0.2em;
            border-radius: 0.25em;
          }
          .dark mark {
            background-color: #ca8a04;
            color: white;
          }
          /* Verset coloré et sélectionné (pour la copie) : la couleur de
             sélection du système ne doit pas se superposer au fond. */
          .verse-highlight::selection,
          .verse-highlight *::selection {
            background: transparent;
            color: #ffffff;
          }
          .dark .verse-highlight::selection,
          .dark .verse-highlight *::selection {
            background: transparent;
            color: #000000;
          }
          .dark .verse-highlight .verse-number::selection {
            color: #ef4444;
          }
        `}</style>
        <div className="bg-pkp-sand dark:bg-gray-800">
          <div
            className="sticky w-full -mt-4 px-2 py-2 bg-pkp-sand dark:bg-gray-800 border-b border-pkp-ocean/20 z-1"
            style={{ top: "var(--app-header-height, 5rem)" }}
          >
            {sermon && (
              <SermonHeader
                sermon={sermon}
                search={search ?? ""}
                handleLocalSearch={handleLocalSearch}
                fileIsDownload={finishedDownload}
                setFinishedDownload={setFinishedDownload}
                sermonImage={sermonImage}
              ></SermonHeader>
            )}
          </div>

          <div
            id="invoice"
            className={`invoice min-h-[100vh] flex-1 md:min-h-min pb-15`}
          >
            <div className="flex justify-center items-center my-4 w-full">
              {sermonImage?.blobUrl && sermon?.number !== 9 && (
                <img alt="" className="w-full" src={sermonImage?.blobUrl} />
              )}
            </div>
            {sermon?.verses?.map((verset: Verses, key: number) => {
              const isCurrentVerse =
                verseNumber?.toString() === verset.number.toString();
              const hasBackground = isCurrentVerse && verset.number > 1;

              return (
                <div key={verset.number} style={{ fontSize }}>
                  <div
                    ref={(el) => {
                      refs.current[key] = el;
                    }}
                    className={`py-1 ${
                      hasBackground
                        ? "verse-highlight bg-blue-600 dark:bg-yellow-300"
                        : "bg-transparent"
                    } ${hasBackground ? "text-white dark:text-black" : ""}`}
                  >
                    {verset.title && (
                      <h1 className="py-1 text-left font-bold">
                        {verset.title}
                      </h1>
                    )}
                    <div>
                      <span className="verse-number font-bold dark:text-red-500">
                        {verset.number}
                      </span>
                      <VerseText
                        // Ne pas surligner si le verset a l'arrière-plan coloré
                        html={` ${highlightText(
                          verset.content,
                          search || "",
                          !hasBackground
                        )}`}
                      />
                    </div>
                  </div>
                  <DownloadVerseLink
                    verset={verset}
                    sermon={sermon}
                    lng={lng}
                  />

                  <div>
                    {verset.concordances?.concordance.map((value: any) => (
                      <span
                        className="cursor-pointer
                print-concordance
                px-2 py-1
                bg-blue-100 dark:bg-blue-900
                text-blue-800 dark:text-blue-200
                rounded
                hover:bg-blue-200 dark:hover:bg-blue-700
                active:bg-blue-300 dark:active:bg-blue-600
                transition-colors
                duration-200
                mr-1 mb-1 text-sm"
                        onClick={() =>
                          navigateToSermon(
                            value.sermon_number,
                            value.verse_number
                          )
                        }
                        key={`${value.sermon_number}-${value.verse_number}`}
                      >
                        {value.label}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
            <div className="mt-4">{sermon?.similar_sermon}</div>
            <div className="flex justify-center items-center w-full my-4">
              {sermonImage?.blobUrl && sermon?.number === 9 && (
                <img alt="" className="w-full" src={sermonImage?.blobUrl} />
              )}
            </div>
          </div>
        </div>
      </PageLoader>
    </>
  );
}
