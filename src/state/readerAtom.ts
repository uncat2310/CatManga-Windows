import { atom } from "jotai";
import type { Comic } from "../types";

export interface ReaderSession {
  comic: Comic;
  currentPage: number;
  readingMode: "single" | "double" | "webtoon";
  direction: "ltr" | "rtl";
  fitMode: "fitPage" | "fitWidth" | "fitHeight" | "original";
  zoom: number;
  background: "black" | "dark" | "white";
  spreadOffset: boolean;
}

export const readerSessionAtom = atom<ReaderSession | null>(null);
export const readerLoadingAtom = atom(false);
export const readerErrorAtom = atom<string | null>(null);
export const readerUiVisibleAtom = atom(true);
