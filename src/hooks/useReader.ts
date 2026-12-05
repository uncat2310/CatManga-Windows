import { formatError } from "../lib/utils";
import { createOrderedWriter } from "../lib/orderedWriter";
import { doubleSpreadStart, nextReaderPage, previousReaderPage, visitedThrough } from "../lib/readerMath";
import { useAtom } from "jotai";
import { useCallback, useEffect, useRef } from "react";
import { getComic, updateReadingProgress } from "../services/library";
import { getPageImage } from "../services/reader";
import { releaseComicPageCache, warmImageDecode } from "../lib/imageCache";
import { invoke, isTauri } from "@tauri-apps/api/core";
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
  const activeComicIdRef = useRef<number | null>(null);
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
        ? doubleSpreadStart(savedPage, false)
        : savedPage;
      currentPageRef.current = currentPage;
      activeComicIdRef.current = response.comic.id;
      setSession({
        comic: response.comic,
        currentPage,
        readingMode: currentSettings.readerMode,
        direction: response.comic.isManga ? "rtl" : currentSettings.direction,
        fitMode: currentSettings.fitMode,
        zoom: 1,
        background: currentSettings.background,
        spreadOffset: false,
      });
      // Kick off page preloading immediately without waiting on the SQLite progress write.
      void preloadPages(response.comic.id, response.comic.pageCount, currentPage, currentSettings.preloadPages);
      const progressWriteId = ++progressWriteIdRef.current;
      let progressError: string | null = null;
      try {
        await orderedProgress.set(
          response.comic.id,
          visitedThrough(currentPage, response.comic.pageCount, currentSettings.readerMode === "double", false)
        );
      } catch (err) {
        progressError = formatError(err);
      }
      if (openRequestIdRef.current !== requestId) return;
      if (progressWriteIdRef.current === progressWriteId) {
        setError(progressError);
      }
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
    const closingComicId = activeComicIdRef.current;
    activeComicIdRef.current = null;
    if (closingComicId !== null) {
      releaseComicPageCache(closingComicId);
      if (isTauri()) {
        void invoke("release_reader_cache", { comicId: closingComicId }).catch(() => {});
      }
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

      pendingProgressRef.current = {
        comicId: session.comic.id,
        page: visitedThrough(
          clamped,
          session.comic.pageCount,
          session.readingMode === "double",
          session.spreadOffset
        ),
      };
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
    if (session) {
      void goToPage(
        nextReaderPage(
          session.currentPage,
          session.comic.pageCount,
          session.readingMode === "double",
          session.spreadOffset
        )
      );
    }
  }, [session, goToPage]);

  const prevPage = useCallback(() => {
    if (session) {
      void goToPage(
        previousReaderPage(
          session.currentPage,
          session.readingMode === "double",
          session.spreadOffset
        )
      );
    }
  }, [session, goToPage]);

  const zoomIn = useCallback(() => {
    if (!session) return;
    updateSession({ zoom: Math.min(Number((session.zoom + 0.25).toFixed(2)), 4) });
  }, [session, updateSession]);

  const zoomOut = useCallback(() => {
    if (!session) return;
    updateSession({ zoom: Math.max(Number((session.zoom - 0.25).toFixed(2)), 0.5) });
  }, [session, updateSession]);

  const resetZoom = useCallback(() => {
    updateSession({ zoom: 1 });
  }, [updateSession]);

  const setZoom = useCallback((zoom: number) => {
    updateSession({ zoom: Math.max(0.5, Math.min(4, Number(zoom.toFixed(2)))) });
  }, [updateSession]);

  const setFitMode = useCallback((fitMode: NonNullable<typeof session>["fitMode"]) => {
    updateSession({ fitMode, zoom: 1 });
  }, [updateSession]);

  const cycleFitMode = useCallback(() => {
    if (!session) return;
    const modes: Array<NonNullable<typeof session>["fitMode"]> = [
      "fitPage",
      "fitWidth",
      "fitHeight",
      "original",
    ];
    const idx = modes.indexOf(session.fitMode);
    updateSession({ fitMode: modes[(idx + 1) % modes.length], zoom: 1 });
  }, [session, updateSession]);

  const cycleBackground = useCallback(() => {
    if (!session) return;
    const backgrounds: Array<NonNullable<typeof session>["background"]> = ["black", "dark", "white"];
    const idx = backgrounds.indexOf(session.background);
    updateSession({ background: backgrounds[(idx + 1) % backgrounds.length] });
  }, [session, updateSession]);

  const toggleReadingMode = useCallback(() => {
    if (!session) return;
    const modes: Array<NonNullable<typeof session>["readingMode"]> = ["single", "double", "webtoon"];
    const idx = modes.indexOf(session.readingMode);
    const nextMode = modes[(idx + 1) % modes.length];
    const nextPageIndex =
      nextMode === "double" ? doubleSpreadStart(session.currentPage, session.spreadOffset) : session.currentPage;
    currentPageRef.current = nextPageIndex;
    updateSession({ readingMode: nextMode, currentPage: nextPageIndex, zoom: 1 });
  }, [session, updateSession]);

  const toggleDirection = useCallback(() => {
    if (!session) return;
    updateSession({ direction: session.direction === "ltr" ? "rtl" : "ltr" });
  }, [session, updateSession]);

  const toggleSpreadOffset = useCallback(() => {
    if (!session) return;
    const nextOffset = !session.spreadOffset;
    const aligned =
      session.readingMode === "double"
        ? doubleSpreadStart(session.currentPage, nextOffset)
        : session.currentPage;
    currentPageRef.current = aligned;
    updateSession({ spreadOffset: nextOffset, currentPage: aligned });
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
    setZoom,
    setFitMode,
    cycleFitMode,
    cycleBackground,
    toggleReadingMode,
    toggleDirection,
    toggleSpreadOffset,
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
  if (preloadCount <= 0) return;
  // Prioritize forward pages (+1, +2, ...) before backward pages (-1, -2, ...).
  const ordered: number[] = [];
  for (let i = 1; i <= preloadCount; i++) {
    if (currentPage + i < pageCount) ordered.push(currentPage + i);
  }
  for (let i = 1; i <= preloadCount; i++) {
    if (currentPage - i >= 0) ordered.push(currentPage - i);
  }

  await Promise.all(
    ordered.map(async (idx) => {
      try {
        const url = await getPageImage(comicId, idx);
        warmImageDecode(url);
      } catch {
        // ignore preload failures
      }
    })
  );
}
