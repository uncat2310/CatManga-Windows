import { atom } from "jotai";
import type { AppSettings } from "../types";

export const defaultSettings: AppSettings = {
  theme: "dark",
  readerMode: "double",
  fitMode: "fitPage",
  direction: "ltr",
  background: "black",
  uiHideDelay: 3000,
  preloadPages: 3,
  thumbnailSize: 300,
  autoScanInterval: 5,
};

export const settingsAtom = atom<AppSettings>(defaultSettings);
