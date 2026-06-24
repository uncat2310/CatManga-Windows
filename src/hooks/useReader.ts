import { useAtom } from "jotai";
import { useCallback, useEffect, useRef } from "react";
import { getComic, updateReadingProgress } from "../services/library";
import { getPageImage } from "../services/reader";
import { readerErrorAtom, readerLoadingAtom, readerSessionAtom, readerUiVisibleAtom } from "../state/readerAtom";
import { useSettings } from "./useSettings";

export function useReader() {
  const [session, setSession] = useAtom(readerSessionAtom);
  const [uiVisible, setUiVisible] = useAtom(readerUiVisibleAtom);
  const [loading, setLoading] = useAtom(readerLoadingAtom);
  const [error, setError] = useAtom(readerErrorAtom);
  const { settings } = useSettings();
  const settingsRef = useRef(settings);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    settingsRef.current = settings;
    setSession((prev) =>
      prev
        ? {
            ...prev,
            readingMode: settings.readerMode,
            direction: prev.comic.isManga ? "rtl" : settings.direction,
            fitMode: settings.fitMode,
            background: settings.background,
          }
        : prev
    );
  }, [
    setSession,
    settings.background,
    settings.direction,
    settings.fitMode,
    settings.readerMode,
  ]);

  const openComic = useCallback(async (comicId: number) => {
    setLoading(true);
    setError(null);
    try {
      const currentSettings = settingsRef.current;
      const response = await getComic(comicId);
      const currentPage = Math.max(
        0,
        Math.min(response.comic.currentPage, Math.max(0, response.pages.length - 1))
      );
      setSession({
        comic: response.comic,
        pages: response.pages,
        currentPage,
        readingMode: currentSettings.readerMode,
        direction: response.comic.isManga ? "rtl" : currentSettings.direction,
        fitMode: currentSettings.fitMode,
        zoom: 1,
        background: currentSettings.background,
      });
      await updateReadingProgress(response.comic.id, currentPage);
      await preloadPages(response.comic.id, response.pages, currentPage, currentSettings.preloadPages);
    } catch (err) {
      setSession(null);
      setError(formatError(err));
    } finally {
      setLoading(false);
    }
  }, [
    setError,
    setLoading,
    setSession,
  ]);

  const closeComic = useCallback(() => {
    setSession(null);
  }, [setSession]);

  const updateSession = useCallback((patch: Partial<NonNullable<typeof session>>) => {
    setSession((prev) => (prev ? { ...prev, ...patch } : prev));
  }, [setSession]);

  const goToPage = useCallback(async (page: number) => {
    if (!session) return;
    const clamped = Math.max(0, Math.min(page, session.pages.length - 1));
    if (clamped !== session.currentPage) {
      updateSession({ currentPage: clamped });
      try {
        await updateReadingProgress(session.comic.id, clamped);
        await preloadPages(session.comic.id, session.pages, clamped, settings.preloadPages);
        setError(null);
      } catch (err) {
        setError(formatError(err));
      }
    }
  }, [session, setError, settings.preloadPages, updateSession]);

  const nextPage = useCallback(() => {
    if (!session) return;
    const step = session.readingMode === "double" ? 2 : 1;
    void goToPage(session.currentPage + step);
  }, [session, goToPage]);

  const prevPage = useCallback(() => {
    if (!session) return;
    const step = session.readingMode === "double" ? 2 : 1;
    void goToPage(session.currentPage - step);
  }, [session, goToPage]);

  const zoomIn = useCallback(() => {
    if (!session) return;
    updateSession({ zoom: Math.min(session.zoom + 0.25, 5) });
  }, [session, updateSession]);

  const zoomOut = useCallback(() => {
    if (!session) return;
    updateSession({ zoom: Math.max(session.zoom - 0.25, 0.25) });
  }, [session, updateSession]);

  const resetZoom = useCallback(() => {
    updateSession({ zoom: 1 });
  }, [updateSession]);

  const setFitMode = useCallback((fitMode: NonNullable<typeof session>["fitMode"]) => {
    updateSession({ fitMode, zoom: 1 });
  }, [updateSession]);

  const toggleReadingMode = useCallback(() => {
    if (!session) return;
    const modes: Array<NonNullable<typeof session>["readingMode"]> = ["single", "double", "webtoon"];
    const idx = modes.indexOf(session.readingMode);
    updateSession({ readingMode: modes[(idx + 1) % modes.length] });
  }, [session, updateSession]);

  const toggleDirection = useCallback(() => {
    if (!session) return;
    updateSession({ direction: session.direction === "ltr" ? "rtl" : "ltr" });
  }, [session, updateSession]);

  const resetHideTimer = useCallback(() => {
    setUiVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      setUiVisible(false);
    }, settings.uiHideDelay);
  }, [setUiVisible, settings.uiHideDelay]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, []);

  return {
    session,
    uiVisible,
    loading,
    error,
    openComic,
    closeComic,
    goToPage,
    nextPage,
    prevPage,
    zoomIn,
    zoomOut,
    resetZoom,
    setFitMode,
    toggleReadingMode,
    toggleDirection,
    updateSession,
    resetHideTimer,
  };
}

async function preloadPages(
  comicId: number,
  pages: { path: string }[],
  currentPage: number,
  preloadCount: number
) {
  const candidates = new Set<number>();
  for (let i = 1; i <= preloadCount; i++) {
    candidates.add(currentPage + i);
    candidates.add(currentPage - i);
  }

  for (const idx of candidates) {
    if (idx >= 0 && idx < pages.length) {
      try {
        await getPageImage(comicId, idx);
      } catch {
        // ignore preload failures
      }
    }
  }
}

function formatError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return "Unexpected error";
}
