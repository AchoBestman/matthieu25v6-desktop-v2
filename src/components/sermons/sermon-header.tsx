import { Sermon } from "@/schemas/sermon";
import { Input } from "../ui/input";
import { tr } from "@/translation";
import { ChangeEvent, useState } from "react";
import SongPlayerManualButton from "../buttons/manual-player";
import { ChevronDown, Printer } from "lucide-react";
import { pdf } from "@react-pdf/renderer";
import { SermonPrinter } from "./sermon-printer";
import { useLangue } from "@/context/langue-context";
import { writeFile } from "@tauri-apps/plugin-fs";
import { createPaths, DownloadBaseDir, openFile } from "@/lib/utils";

// Plié par défaut. Si on le déplie, il le reste jusqu'à la fermeture de
// l'application ; au prochain lancement, il est de nouveau plié.
const COLLAPSED_KEY = "sermonHeaderCollapsed";

const SermonHeader = ({
  sermon,
  handleLocalSearch,
  search,
  fileIsDownload,
  setFinishedDownload,
  sermonImage,
}: {
  sermon: Sermon;
  search: string;
  fileIsDownload: boolean;
  setFinishedDownload: (fileIsDownload: boolean) => void;
  handleLocalSearch: (event: ChangeEvent<HTMLInputElement>) => void;
  sermonImage?: {
    name: string;
    blobUrl: string | null;
  };
}) => {
  async function handleDownload(sermon: any, lng: string) {
    const blob = await pdf(
      <SermonPrinter sermon={sermon} sermonImage={sermonImage} />
    ).toBlob();
    const arrayBuffer = await blob.arrayBuffer();
    const uint8Array = new Uint8Array(arrayBuffer);

    const fileName = `${sermon.chapter}-${lng}`;

    //create filePath
    const filePath = await createPaths(lng, "Sermons", fileName, "pdf");

    await writeFile(filePath, uint8Array, { baseDir: DownloadBaseDir });
    await openFile(filePath);
  }

  const { lng } = useLangue();
  const [collapsed, setCollapsed] = useState(
    () => sessionStorage.getItem(COLLAPSED_KEY) !== "false"
  );
  const toggleCollapsed = () => {
    sessionStorage.setItem(COLLAPSED_KEY, String(!collapsed));
    setCollapsed(!collapsed);
  };
  const toggleLabel = tr(collapsed ? "button.expand" : "button.collapse");
  const title = `${sermon?.chapter} (Kc.${sermon?.number}) : ${sermon.title}`;

  return (
    <>
      <div className="flex items-start gap-2 pr-1 pt-0.5 text-dark dark:text-white text-xl italic bold">
        {/* Plié : une seule ligne (titre tronqué) ; déplié : titre complet */}
        <div
          className={`min-w-0 flex-1 ${collapsed ? "truncate text-base" : "break-words pb-2"}`}
          title={title}
        >
          {title}
        </div>
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-expanded={!collapsed}
          aria-label={toggleLabel}
          title={toggleLabel}
          className="group relative flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-pkp-ocean text-white shadow-md ring-2 ring-white transition-transform duration-200 hover:scale-110 hover:shadow-lg active:scale-95 dark:bg-yellow-300 dark:text-black dark:ring-gray-700 motion-reduce:transition-none"
        >
          {/* Onde brève après chaque clic et à l'ouverture, pour attirer l'œil */}
          <span
            key={String(collapsed)}
            aria-hidden="true"
            className="sermon-toggle-wave pointer-events-none absolute inset-0 rounded-full border-2 border-pkp-ocean dark:border-yellow-300"
          />
          {/* La flèche pivote ; au survol elle glisse dans le sens de l'action */}
          <ChevronDown
            aria-hidden="true"
            strokeWidth={3}
            className={`h-4 w-4 transition-transform duration-300 motion-reduce:transition-none ${
              collapsed
                ? "rotate-0 group-hover:translate-y-0.5"
                : "rotate-180 group-hover:-translate-y-0.5"
            }`}
          />
        </button>
      </div>
      {/* Masqué plutôt que retiré : la recherche et le téléchargement en cours
          gardent leur état. */}
      <div
        className={`grid transition-all duration-300 ease-in-out motion-reduce:transition-none ${
          collapsed
            ? "invisible grid-rows-[0fr] opacity-0"
            : "visible grid-rows-[1fr] opacity-100"
        }`}
      >
      <div className="min-h-0 overflow-hidden">
      <div className="flex items-center justify-end p-0.5">
        <div className="flex justify-start items-center mr-4">
          {sermon.audio && (
            <SongPlayerManualButton
              setFinishedDownload={setFinishedDownload}
              type="Sermons"
              data={sermon}
              fileIsDownload={fileIsDownload}
            />
          )}
          <Printer
            onClick={() => handleDownload(sermon, lng)}
            className="cursor-pointer mx-2 text-pkp-ocean dark:text-white"
          ></Printer>
        </div>
        <Input
          type="text"
          placeholder={tr("button.search")}
          defaultValue={search}
          onChange={handleLocalSearch}
          className="border-pkp-ocean dark:border-white border-2 w-full outline-none"
        />
      </div>
      </div>
      </div>
    </>
  );
};

export default SermonHeader;
