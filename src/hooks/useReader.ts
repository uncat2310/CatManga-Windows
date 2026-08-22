import { useAtom } from "jotai";
import { useCallback, useEffect, useRef } from "react";
import { getComic, updateReadingProgress } from "../services/library";
import { getPageImage } from "../services/reader";
import { readerErrorAtom, readerLoadingAtom, readerSessionAtom, readerUiVisibleAtom } from "../state/readerAtom";
import { settingsAtom } from "../state/settingsAtom";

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
      const response = await getComic(comicId);
      if (openRequestIdRef.current !== requestId) return;

      const savedPage = Math.max(
        0,
        Math.min(response.comic.currentPage, Math.max(0, response.pages.length - 1))
      );
      const currentPage = currentSettings.readerMode === "double"
        ? doubleSpreadStart(savedPage)
        : savedPage;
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
      const progressWriteId = ++progressWriteIdRef.current;
      let progressError: string | null = null;
      try {
        await updateReadingProgress(response.comic.id, currentPage);
      } catch (err) {
        progressError = formatError(err);
      }
      if (openRequestIdRef.current !== requestId) return;
      if (progressWriteIdRef.current === progressWriteId) {
        setError(progressError);
      }
      void preloadPages(response.comic.id, response.pages, currentPage, currentSettings.preloadPages);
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
      void updateReadingProgress(pending.comicId, pending.page).catch(() => {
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
    const clamped = Math.max(0, Math.min(page, session.pages.length - 1));
    if (clamped !== session.currentPage) {
      updateSession({ currentPage: clamped });
      void preloadPages(
        session.comic.id,
        session.pages,
        clamped,
        settingsRef.current.preloadPages
      );

      pendingProgressRef.current = { comicId: session.comic.id, page: clamped };
      const progressWriteId = ++progressWriteIdRef.current;
      if (progressTimerRef.current) clearTimeout(progressTimerRef.current);
      progressTimerRef.current = setTimeout(() => {
        const pending = pendingProgressRef.current;
        pendingProgressRef.current = null;
        if (!pending) return;
        void updateReadingProgress(pending.comicId, pending.page)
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
    if (!session) return;
    if (session.readingMode === "double") {
      const spreadStart = doubleSpreadStart(session.currentPage);
      const target = spreadStart === 0 ? 1 : spreadStart + 2;
      if (target < session.pages.length) void goToPage(target);
      return;
    }
    void goToPage(session.currentPage + 1);
  }, [session, goToPage]);

  const prevPage = useCallback(() => {
    if (!session) return;
    if (session.readingMode === "double") {
      const spreadStart = doubleSpreadStart(session.currentPage);
      void goToPage(spreadStart <= 1 ? 0 : spreadStart - 2);
      return;
    }
    void goToPage(session.currentPage - 1);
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

export function doubleSpreadStart(page: number) {
  if (page <= 0) return 0;
  return page % 2 === 0 ? page - 1 : page;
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

  await Promise.all(
    [...candidates]
      .filter((idx) => idx >= 0 && idx < pages.length)
      .map(async (idx) => {
        try {
          await getPageImage(comicId, idx);
        } catch {
          // ignore preload failures
        }
      })
  );
}

function formatError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return "Unexpected error";
}
