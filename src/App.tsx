import { useState, useCallback, useEffect } from "react";
import { LibraryGrid } from "./components/library/LibraryGrid";
import { ReaderView } from "./components/reader/ReaderView";
import { SettingsPanel } from "./components/settings/SettingsPanel";
import { useSettings } from "./hooks/useSettings";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { cn } from "./lib/utils";
import { invoke, isTauri } from "@tauri-apps/api/core";

function App() {
  const [readerComicId, setReaderComicId] = useState<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [systemTheme, setSystemTheme] = useState<"dark" | "light">("dark");
  const { settings } = useSettings();

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const update = () => setSystemTheme(media.matches ? "light" : "dark");
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const openComic = useCallback((id: number) => {
    setReaderComicId(id);
  }, []);

  const closeReader = useCallback(() => {
    setReaderComicId(null);
  }, []);

  const openSettings = useCallback(() => setSettingsOpen(true), []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const lightTheme =
    settings.theme === "light" || (settings.theme === "system" && systemTheme === "light");

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.cmTheme = lightTheme ? "light" : "dark";
    if (!isTauri()) return;
    const contrast = window.matchMedia("(forced-colors: active)");
    const syncCaption = () => {
      const styles = getComputedStyle(root);
      const rgb = (name: string) => Number.parseInt(styles.getPropertyValue(name).trim().slice(1), 16);
      void invoke("sync_window_caption", {
        background: contrast.matches ? null : rgb("--cm-caption"),
        foreground: contrast.matches ? null : rgb("--cm-caption-text"),
        dark: !lightTheme && !contrast.matches,
      }).catch((error) => console.warn("Unable to sync native title bar", error));
    };
    syncCaption();
    contrast.addEventListener("change", syncCaption);
    return () => contrast.removeEventListener("change", syncCaption);
  }, [lightTheme]);
  useKeyboardShortcuts(
    {
      "meta+,": openSettings,
      "ctrl+,": openSettings,
    },
    true
  );

  return (
    <div
      data-theme={lightTheme ? "light" : "dark"} className={cn(
        "h-screen w-screen overflow-hidden text-foreground",
        lightTheme ? "light" : ""
      )}
    >
      {readerComicId !== null ? (
        <ReaderView
          comicId={readerComicId}
          shortcutsEnabled={!settingsOpen}
          onClose={closeReader}
        />
      ) : (
        <LibraryGrid onOpenComic={openComic} onOpenSettings={openSettings} />
      )}
      <SettingsPanel open={settingsOpen} onClose={closeSettings} />
    </div>
  );
}

export default App;
