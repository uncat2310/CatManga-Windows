import { atom } from "jotai";
import type { Comic, Page } from "../types";

export interface ReaderSession {
  comic: Comic;
  pages: Page[];
  currentPage: number;
  readingMode: "single" | "double" | "webtoon";
  direction: "ltr" | "rtl";
  fitMode: "fitPage" | "fitWidth" | "fitHeight" | "original";
  zoom: number;
  background: "black" | "dark" | "white";
}

export const readerSessionAtom = atom<ReaderSession | null>(null);
export const readerLoadingAtom = atom(false);
export const readerErrorAtom = atom<string | null>(null);
export const readerUiVisibleAtom = atom(true);
export const readerFullscreenAtom = atom(false);
