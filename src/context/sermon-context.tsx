"use client";

import { createContext, useContext, useMemo, useState, ReactNode } from "react";

type VerseToSelect = { sermon: number; verse: number };

type SermonContextType = {
  number: string;
  fontSize: number;
  verseNumber: string;
  search?: string;
  // Verset à sélectionner (pour pouvoir le copier) après un clic sur un résultat
  verseToSelect: VerseToSelect | null;
  setVerseToSelect: (target: VerseToSelect | null) => void;
  setNumber: (number: string) => void;
  setFontSize: (fontSize: number) => void;
  setVerseNumber: (verseNumber: string) => void;
  setSearch: (search: string) => void;
};

const SermonContext = createContext<SermonContextType | null>(null);

export function useSermon() {
  const context = useContext(SermonContext);
  if (!context) {
    throw new Error("useSermon must be used within an SermonProvider");
  }
  return context;
}

export function SermonProvider({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  const [number, setNumber] = useState("1");
  const [fontSize, setFontSize] = useState(16);
  const [verseNumber, setVerseNumber] = useState("");
  const [search, setSearch] = useState("");
  const [verseToSelect, setVerseToSelect] = useState<VerseToSelect | null>(
    null
  );

  const value = useMemo(
    () => ({
      number,
      fontSize,
      verseNumber,
      search,
      verseToSelect,
      setVerseToSelect,
      setNumber,
      setFontSize,
      setVerseNumber,
      setSearch,
    }),
    [number, fontSize, verseNumber, search, verseToSelect]
  );

  return (
    <SermonContext.Provider value={value}>{children}</SermonContext.Provider>
  );
}
