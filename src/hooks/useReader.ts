import { formatError } from "../lib/utils";
import { createOrderedWriter } from "../lib/orderedWriter";
import { doubleSpreadStart, nextReaderPage, previousReaderPage, visitedThrough } from "../lib/readerMath";
import { useAtom } from "jotai";
import { useCallback, useEffect, useRef } from "react";
import { getComic, updateReadingProgress } from "../services/library";
import { getPageImage } from "../services/reader";
import { readerErrorAtom, readerLoadingAtom, readerSessionAtom, readerUiVisibleAtom } from "../state/readerAtom";
import { settingsAtom } from "../state/settingsAtom";

const orderedProgress = createOrderedWriter(updateReadingProgress);
export { doubleSpreadStart } from "../lib/readerMath";

export function useReader() {
  const [session, setSession] = useAtom(readerSessionAtom);
  const [uiVisible, setUiVisible] = useAtom(readerUiVisibleAtom);
  const [loading, setLoading] = useAtom(readerLoadingAtom);
  const [error, setError] = useAtom(readerErrorAtom);
  const [settings] = useAtom(settingsAtom);
  const settingsRef = useRef(settings);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingProgressRef = useRef<{ comicId: number; page: number } | null>(null);
  const currentPageRef = useRef(0);
  const openRequestIdRef = useRef(0);
  const progressWriteIdRef = useRef(0);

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
    const requestId = ++openRequestIdRef.current;
    progressWriteIdRef.current += 1;
    setLoading(true);
    setError(null);
    try {
      const currentSettings = settingsRef.current;
      await orderedProgress.drain(comicId);
      if (openRequestIdRef.current !== requestId) return;
      const response = await getComic(comicId);
      if (openRequestIdRef.current !== requestId) return;

      const savedPage = Math.max(
        0,
        Math.min(response.comic.currentPage, Math.max(0, response.comic.pageCount - 1))
      );
      const currentPage = currentSettings.readerMode === "double"
        ? doubleSpreadStart(savedPage)
        : savedPage;
      currentPageRef.current = currentPage;
      setSession({
        comic: response.comic,
        currentPage,
        readingMode: currentSettings.readerMode,
        direction: response.comic.isManga ? "rtl" : currentSettings.direction,
        fitMode: currentSettings.fitMode,
        zoom: 1,
        background: currentSettings.background,
      });
      const progressWriteId = ++progressWriteIdRef.current;
      let progressError: string | null = null;
      try {
        await orderedProgress.set(response.comic.id, visitedThrough(currentPage, response.comic.pageCount, currentSettings.readerMode === "double"));
      } catch (err) {
        progressError = formatError(err);
      }
      if (openRequestIdRef.current !== requestId) return;
      if (progressWriteIdRef.current === progressWriteId) {
        setError(progressError);
      }
      void preloadPages(response.comic.id, response.comic.pageCount, currentPage, currentSettings.preloadPages);
    } catch (err) {
      if (openRequestIdRef.current !== requestId) return;
      setSession(null);
      setError(formatError(err));
    } finally {
      if (openRequestIdRef.current === requestId) {
        setLoading(false);
      }
    }
  }, [
    setError,
    setLoading,
    setSession,
  ]);

  const closeComic = useCallback(() => {
    openRequestIdRef.current += 1;
    progressWriteIdRef.current += 1;
    if (progressTimerRef.current) clearTimeout(progressTimerRef.current);
    const pending = pendingProgressRef.current;
    pendingProgressRef.current = null;
    if (pending) {
      void orderedProgress.set(pending.comicId, pending.page).catch(() => {
        // The reader is already closing, so there is no mounted UI to report this error to.
      });
    }
    setError(null);
    setLoading(false);
    setSession(null);
  }, [setError, setLoading, setSession]);

  const updateSession = useCallback((patch: Partial<NonNullable<typeof session>>) => {
    setSession((prev) => (prev ? { ...prev, ...patch } : prev));
  }, [setSession]);

  const goToPage = useCallback((page: number) => {
    if (!session) return;
    const clamped = Math.max(0, Math.min(page, session.comic.pageCount - 1));
    if (clamped !== currentPageRef.current) {
      currentPageRef.current = clamped;
      updateSession({ currentPage: clamped });
      void preloadPages(
        session.comic.id,
        session.comic.pageCount,
        clamped,
        settingsRef.current.preloadPages
      );

      pendingProgressRef.current = { comicId: session.comic.id, page: visitedThrough(clamped, session.comic.pageCount, session.readingMode === "double") };
      const progressWriteId = ++progressWriteIdRef.current;
      if (progressTimerRef.current) clearTimeout(progressTimerRef.current);
      progressTimerRef.current = setTimeout(() => {
        const pending = pendingProgressRef.current;
        pendingProgressRef.current = null;
        if (!pending) return;
        void orderedProgress.set(pending.comicId, pending.page)
          .then(() => {
            if (progressWriteIdRef.current === progressWriteId) setError(null);
          })
          .catch((err) => {
            if (progressWriteIdRef.current === progressWriteId) setError(formatError(err));
          });
      }, 250);
    }
  }, [session, setError, updateSession]);

  const nextPage = useCallback(() => {
    if (session) void goToPage(nextReaderPage(session.currentPage, session.comic.pageCount, session.readingMode === "double"));
  }, [session, goToPage]);

  const prevPage = useCallback(() => {
    if (session) void goToPage(previousReaderPage(session.currentPage, session.readingMode === "double"));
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
    if (settings.uiHideDelay <= 0) return;
    hideTimerRef.current = setTimeout(() => {
      setUiVisible(false);
    }, settings.uiHideDelay);
  }, [setUiVisible, settings.uiHideDelay]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      if (progressTimerRef.current) clearTimeout(progressTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (session) resetHideTimer();
  }, [resetHideTimer, session?.comic.id]);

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
  pageCount: number,
  currentPage: number,
  preloadCount: number
) {
  const candidates = new Set<number>();
  for (let i = 1; i <= preloadCount; i++) {
    candidates.add(currentPage + i);
    candidates.add(currentPage - i);
  }

  await Promise.all(
    [...candidates]
      .filter((idx) => idx >= 0 && idx < pageCount)
      .map(async (idx) => {
        try {
          await getPageImage(comicId, idx);
        } catch {
          // ignore preload failures
        }
      })
  );
}

