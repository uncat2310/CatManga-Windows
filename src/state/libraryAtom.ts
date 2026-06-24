import { atom } from "jotai";
import type { Comic, ComicFilter } from "../types";

export const libraryFilterAtom = atom<ComicFilter>({
  status: "all",
  sortBy: "added",
  sortOrder: "desc",
});

export const libraryComicsAtom = atom<Comic[]>([]);
export const libraryLoadingAtom = atom(false);
export const selectedComicIdAtom = atom<number | null>(null);
