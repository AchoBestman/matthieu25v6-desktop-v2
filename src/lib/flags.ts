// Drapeau d'une langue. Les nouvelles langues n'exigent pas de nouvelle version
// de l'application : un drapeau absent est téléchargé depuis le site puis gardé
// sur le disque.
import { useEffect, useState, useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";

const EXTENSIONS = ["jpg", "png", "jpeg"];
const STORAGE_KEY = "langueFlagCodes";

/**
 * Nom du drapeau d'une langue : `other_initials` s'il est renseigné (drapeau
 * mixte des langues parlées dans plusieurs pays), sinon le pays de la langue.
 */
export function flagCodeOf(initial: string, otherInitials?: string | null) {
  // Tolère d'anciennes valeurs du type "py-gn|py" : on garde la dernière partie
  const other = otherInitials?.split("|").pop()?.trim().toLowerCase();
  return other || countryOf(initial);
}

export const countryOf = (initial: string) =>
  initial.split("-")[0].toLowerCase();

// ---------- Résolution de l'image ----------

const loads = (src: string) =>
  new Promise<boolean>((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image.naturalWidth > 0);
    image.onerror = () => resolve(false);
    image.src = src;
  });

async function resolveFlag(code: string): Promise<string | null> {
  // 1. Drapeau inclus dans l'application
  for (const extension of EXTENSIONS) {
    const src = `/images/drapeau/${code}.${extension}`;
    if (await loads(src)) return src;
  }
  // 2. Drapeau déjà téléchargé, sinon téléchargement depuis le site
  const file = await invoke<{ mime: string; bytes: number[] } | null>(
    "fetch_flag",
    { code }
  );
  if (!file) return null;
  return URL.createObjectURL(
    new Blob([new Uint8Array(file.bytes)], { type: file.mime })
  );
}

const cache = new Map<string, Promise<string | null>>();

export function getFlag(code: string) {
  let flag = cache.get(code);
  if (!flag) {
    flag = resolveFlag(code).catch(() => {
      cache.delete(code); // hors ligne : on réessaiera plus tard
      return null;
    });
    cache.set(code, flag);
  }
  return flag;
}

/**
 * Adresse de l'image à afficher. Tant que le drapeau demandé est introuvable
 * (hors ligne par exemple), celui du pays est affiché à la place.
 */
export function useFlag(code: string, fallbackCode?: string) {
  const [src, setSrc] = useState<string>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // Au retour de la connexion, réessayer les drapeaux manquants
    const retry = () => setAttempt((value) => value + 1);
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let flag = code ? await getFlag(code) : null;
      if (!flag && fallbackCode && fallbackCode !== code) {
        flag = await getFlag(fallbackCode);
      }
      if (!cancelled) setSrc(flag ?? undefined);
    })();
    return () => {
      cancelled = true;
    };
  }, [code, fallbackCode, attempt]);

  return src;
}

// ---------- Code du drapeau par langue (pour la barre latérale) ----------

const load = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
  } catch {
    return {};
  }
};

let codes = load();
const listeners = new Set<() => void>();

export function rememberFlagCodes(next: Record<string, string>) {
  const serialized = JSON.stringify(next);
  if (serialized === JSON.stringify(codes)) return;
  codes = next;
  localStorage.setItem(STORAGE_KEY, serialized);
  listeners.forEach((listener) => listener());
}

export const useFlagCode = (initial: string) =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => codes[initial] ?? countryOf(initial)
  );
