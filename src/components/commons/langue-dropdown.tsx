import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { resources } from "@/lib/resources";
import { findAll } from "@/lib/resources/langue";
import React, { ChangeEvent, useEffect, useRef, useState } from "react";
import { dbExist, deleteDb } from "@/lib/database";
import { handleConfirmAlert } from "@/lib/alert-confirm-options";
import {
  cancelLangueDownload,
  findLangueDownload,
  LANGUE_INSTALLED_EVENT,
  pauseLangueDownload,
  runLangueDownload,
} from "@/lib/langue-downloads";
import { Download, RefreshCcw, Trash } from "lucide-react";
import { downloadDrogressType } from "@/lib/utils";
import { tr } from "@/translation";
import DownloadProgressModal from "@/components/dialog/download-progress-modal";
import DisplayAlert from "@/components/dialog/display-alert";
import { Langue } from "@/schemas/langue";
import { useLangue } from "@/context/langue-context";
import { Avatar } from "../ui/avatar";
import LangueFlag from "./langue-flag";
import { flagCodeOf, rememberFlagCodes } from "@/lib/flags";
import { useSermon } from "@/context/sermon-context";
import { AppDataUpdate, dbHasNewUpdate, getTotalAppDataUpdatesAvailable } from "@/lib/db-updates";

export type LangueDataType = {
  id: number;
  name: string;
  lang: string;
  countryFip: string;
  flagCode?: string;
  icon?: string; // liste fixe de la page d'accueil
  translation: string;
  exist: boolean;
  currentUpdate?: AppDataUpdate;
};

export const isCommon = false;

const LangueDropdown = () => {
  const { setDefaultLangue, lng } = useLangue();
  const { setVerseNumber, setNumber } = useSermon();
  const [isOpen, setIsOpen] = useState(false);
  const [langues, setLangues] = useState<Array<LangueDataType>>([]);
  const [searchLangues, setSearchLangues] = useState<Array<LangueDataType>>([]);
  const [searchValue, setSearchValue] = useState(""); // Ajout d'un état pour la valeur de recherche
  const [openProgress, setOpenProgress] = useState<boolean>(false);
  const [progress, setProgress] = useState<downloadDrogressType>({
    percent: 0,
    downloadSize: 0,
    totalSize: 0,
  });
  const [open, setOpen] = useState<boolean>(false);
  // Langue affichée dans la fenêtre de progression
  const [downloading, setDownloading] = useState<{
    initial: string;
    name: string;
    update?: AppDataUpdate;
  }>({ initial: "", name: "" });
  const [paused, setPaused] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null); // Ref pour l'input
  const onOpenChange = () => {
    setOpen(!open);
  };

  const onOpenChangeProgress = () => {
    setOpenProgress(!openProgress);
  };

  const stopDownloading = async () => {
    await cancelLangueDownload(downloading.initial);
    setPaused(false);
  };

  const download = async (target: typeof downloading) => {
    try {
      setPaused(false);
      const result = await runLangueDownload(
        target.initial,
        target.name,
        target.update,
        (percent) => setProgress(percent)
      );
      setPaused(result === "paused");
    } catch (err) {
      console.error("Error downloading database:", err);
      setPaused(Boolean(findLangueDownload(target.initial)));
    }
  };

  const downloadDb = async (initial: string, currentUpdate?: AppDataUpdate) => {
    if (!navigator.onLine) {
      handleConfirmAlert(tr("alert.cannot_download"));
      return;
    }
    const name = langues.find((item) => item.lang === initial)?.name ?? initial;
    const target = { initial, name, update: currentUpdate };
    const previous = findLangueDownload(initial);
    setDownloading(target);
    setProgress({
      percent: previous?.progress ?? 0,
      downloadSize: previous?.downloadedSize ?? 0,
      totalSize: previous?.totalSize ?? 0,
    });
    onOpenChangeProgress();
    await download(target);
  };

  const togglePause = async () => {
    if (!paused) {
      await pauseLangueDownload(downloading.initial);
      return;
    }
    if (!navigator.onLine) {
      handleConfirmAlert(tr("alert.cannot_download"));
      return;
    }
    await download(downloading);
  };

  const removeDb = async (initial: string) => {
    try {
      // Abandonner aussi une mise à jour inachevée de cette langue
      if (findLangueDownload(initial)) await cancelLangueDownload(initial);
      await deleteDb(initial, isCommon);
      await availabeLangues();
    } catch (err) {
      console.error("Error deleting database:", err);
      throw err;
    }
  };

  const availabeLangues = async () => {
    const response = await findAll(
      resources.langues,
      lng,
      {
        is_active: true,
        web_translation: true,
        per_page: 1000,
      },
      { column: "order", direction: "ASC" }
    );

    const data = response.data;
    const priorityLangues = ["en-en", "fr-fr", "es-es", "pt-pt"];

    const customLangues = await Promise.all(
      data.map(async (item: Langue) => {
        const status = await dbExist(item.initial, isCommon);
        const itemToArray = item.initial.split("-");
        const countryFip = itemToArray[0];

        return {
          id: item.id,
          flagCode: flagCodeOf(item.initial, item.other_initials),
          lang: item.initial,
          name: item.libelle,
          countryFip,
          translation: item.web_translation,
          exist: status,
          currentUpdate: dbHasNewUpdate(item.initial),
        };
      })
    );

    rememberFlagCodes(
      Object.fromEntries(
        customLangues.map((item) => [item.lang, item.flagCode])
      )
    );

    // Tri personnalisé : existence, priorité, updatedAt, order
    // Tri personnalisé : existence + priorité
    customLangues.sort((a, b) => {
      // 1️⃣ Langues existantes avant non-existantes
      if (a.exist && !b.exist) return -1;
      if (!a.exist && b.exist) return 1;

      // 2️⃣ Langues prioritaires en tête parmi les existantes
      const aPriority = priorityLangues.indexOf(a.lang);
      const bPriority = priorityLangues.indexOf(b.lang);
      if (aPriority !== -1 && bPriority === -1) return -1;
      if (aPriority === -1 && bPriority !== -1) return 1;
      if (aPriority !== -1 && bPriority !== -1) return aPriority - bPriority;

      // 3️⃣ Sinon on garde l'ordre actuel
      return 0;
    });

    // Mise à jour des états
    setLangues(customLangues);
    setSearchLangues(customLangues);
  };

  const changeUrl = (langue: LangueDataType) => {
    setDefaultLangue(langue);
    setNumber("1");
    setVerseNumber("");
  };

  function toggleDropdown(e: React.MouseEvent<HTMLButtonElement, MouseEvent>) {
    e.stopPropagation();
    setIsOpen((prev) => !prev);
  }

  function closeDropdown() {
    setIsOpen(false);
    setSearchValue(""); // Réinitialiser la recherche
  }

  function activeLang() {
    return searchLangues.find(
      (current: LangueDataType) => current.lang === lng
    ) as LangueDataType;
  }

  const searchLangue = (e: ChangeEvent<HTMLInputElement>) => {
    const search = e.target.value;
    setSearchValue(search); // Mettre à jour la valeur de recherche
    const lngs = searchLangues.filter((value: LangueDataType) =>
      value.name.toLowerCase().includes(search.toLowerCase())
    );
    setLangues(lngs);
  };

  useEffect(() => {
    availabeLangues();
  }, [lng]);

  // Une base vient d'être installée (même reprise depuis la pastille)
  useEffect(() => {
    const refresh = () => {
      availabeLangues();
    };
    window.addEventListener(LANGUE_INSTALLED_EVENT, refresh);
    return () => window.removeEventListener(LANGUE_INSTALLED_EVENT, refresh);
  }, [lng]);

  // Focus automatique sur l'input quand le dropdown s'ouvre
  useEffect(() => {
    if (isOpen && searchInputRef.current) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 0);
    }
  }, [isOpen]);

  return (
    <>
      <DownloadProgressModal
        open={openProgress}
        onOpenChange={onOpenChangeProgress}
        progress={progress}
        title={tr("download.waiting_for_downloaded_langue")}
        itemName={downloading.name}
        paused={paused}
        onTogglePause={togglePause}
        cancel={true}
        stopDownloading={stopDownloading}
      />
      <DisplayAlert
        open={open}
        onOpenChange={onOpenChange}
        message={""}
        title={tr("download.langue_not_found")}
        cancel={true}
      ></DisplayAlert>
      <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
        <DropdownMenuTrigger asChild className="outline-none">
          <button
            onClick={toggleDropdown}
            className="flex items-center text-gray-700 dark:text-gray-400"
          >
            <span className="h-8 w-8  ml-1.5 cursor-pointer">
              {activeLang() && (
                <Avatar>
                  <LangueFlag
                    code={activeLang().flagCode ?? activeLang().countryFip}
                    fallbackCode={activeLang().countryFip}
                    alt={activeLang().name}
                    className="object-cover p-0.5 rounded-full"
                  />
                </Avatar>
              )}
            </span>
            <span className="text-white cursor-pointer">
              {getTotalAppDataUpdatesAvailable().length > 0 && getTotalAppDataUpdatesAvailable().includes(lng) && (
                <span className="bg-red-500 px-1 py-0.5 rounded-full">
                  {getTotalAppDataUpdatesAvailable().length}
                </span>
              )}
              <svg
                className={`stroke-gray-500 dark:stroke-gray-400 transition-transform duration-200 ${
                  isOpen ? "rotate-180" : ""
                }`}
                width="18"
                height="20"
                viewBox="0 0 18 20"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M4.3125 8.65625L9 13.3437L13.6875 8.65625"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </button>
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align="end"
          className="w-[300px] mb-4 rounded-2xl border border-gray-200 p-3 shadow-lg dark:border-gray-800 bg-pkp-sand dark:bg-gray-800"
          onInteractOutside={(e) => {
            // Empêcher la fermeture si on clique dans l'input
            if (searchInputRef.current?.contains(e.target as Node)) {
              e.preventDefault();
            }
          }}
        >
          <Input
            ref={searchInputRef}
            type="search"
            placeholder={tr("button.search")}
            className="mb-2 border border-pkp-ocean"
            value={searchValue}
            onChange={searchLangue}
            onKeyDown={(e) => e.stopPropagation()} // Empêcher la propagation des touches
          />
          <ul className="max-h-[500px] overflow-auto border-t pt-4 pb-8 border-gray-200 dark:border-gray-800 flex flex-col gap-1">
            {langues?.length > 0 &&
              langues.map((item: LangueDataType) => {
                return (
                  <li key={item.id}>
                    <DropdownMenuItem className="flex -mt-1 items-center justify-between font-medium text-gray-700 rounded-lg hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-gray-300">
                      <button
                        className="flex cursor-pointer"
                        onClick={() => {
                          if (item.exist) {
                            changeUrl(item);
                            closeDropdown();
                          } else {
                            onOpenChange();
                          }
                        }}
                      >
                        <div className="flex items-center justify-center">
                          <Avatar>
                            <LangueFlag
                              alt={item.lang}
                              code={item.flagCode ?? item.countryFip}
                              fallbackCode={item.countryFip}
                              width={20}
                              height={20}
                              className="rounded-full p-0.5"
                            />
                          </Avatar>
                          {item.name}
                        </div>
                      </button>

                      <button className="flex cursor-pointer mr-4">
                        {item.exist ? (
                          <>
                            {item.currentUpdate && (
                              <button
                                className="cursor-pointer"
                                onClick={() =>
                                  downloadDb(item.lang, item.currentUpdate)
                                }
                              >
                                <RefreshCcw className="w-5 text-pkp-ocean dark:text-white mx-2"></RefreshCcw>
                              </button>
                            )}
                            <button
                              className="cursor-pointer"
                              onClick={() => removeDb(item.lang)}
                            >
                              <Trash className="w-5 text-red-500"></Trash>
                            </button>
                          </>
                        ) : (
                          <button
                            className="cursor-pointer"
                            onClick={() => downloadDb(item.lang)}
                          >
                            <Download className="w-5 text-pkp-ocean dark:text-white"></Download>
                          </button>
                        )}
                      </button>
                    </DropdownMenuItem>
                  </li>
                );
              })}
          </ul>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
};

export default LangueDropdown;
