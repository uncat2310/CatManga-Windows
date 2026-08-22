import { useState, useCallback, useEffect } from "react";
import { LibraryGrid } from "./components/library/LibraryGrid";
import { ReaderView } from "./components/reader/ReaderView";
import { SettingsPanel } from "./components/settings/SettingsPanel";
import { useSettings } from "./hooks/useSettings";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { cn } from "./lib/utils";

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

  useKeyboardShortcuts(
    {
      "meta+,": openSettings,
      "ctrl+,": openSettings,
    },
    true
  );

  return (
    <div
      className={cn(
        "h-screen w-screen overflow-hidden",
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
