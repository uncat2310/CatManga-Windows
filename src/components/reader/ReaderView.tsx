import { nextReaderPage, previousReaderPage } from "../../lib/readerMath";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { doubleSpreadStart, useReader } from "../../hooks/useReader";
import { useKeyboardShortcuts } from "../../hooks/useKeyboardShortcuts";
import { PageRenderer } from "./PageRenderer";
import { NavigationOverlay } from "./NavigationOverlay";
import { ProgressBar } from "./ProgressBar";
import { ChevronUp } from "lucide-react";
import { WebtoonViewport, type WebtoonViewportHandle } from "./WebtoonViewport";
import { cn } from "../../lib/utils";

interface ReaderViewProps {
  comicId: number;
  shortcutsEnabled?: boolean;
  onClose: () => void;
}

export function ReaderView({ comicId, shortcutsEnabled = true, onClose }: ReaderViewProps) {
  const {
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
    setFitMode,
    toggleReadingMode,
    toggleDirection,
    resetHideTimer,
  } = useReader();
  const webtoonViewportRef = useRef<WebtoonViewportHandle | null>(null);
  const pagedScrollRef = useRef<HTMLDivElement | null>(null);
  const webtoonProgressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restoredWebtoonSessionRef = useRef<string | null>(null);
  const wheelNavigationLockedUntilRef = useRef(0);
  const touchStartRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement);
  const [immersive, setImmersive] = useState(false);
  const [windowMessage, setWindowMessage] = useState<string | null>(null);
  const fullscreenBusyRef = useRef(false);
  const enteredFullscreenRef = useRef(false);
  const visible = uiVisible && !immersive;
  const toggleControls = useCallback(() => {
    if (immersive || !uiVisible) {
      setImmersive(false);
      resetHideTimer();
    } else {
      setImmersive(true);
    }
  }, [immersive, uiVisible, resetHideTimer]);
  const keepControlsVisible = useCallback(() => {
    if (visible) resetHideTimer();
  }, [visible, resetHideTimer]);

  useEffect(() => {
    openComic(comicId);
    return () => closeComic();
  }, [comicId, openComic, closeComic]);

  useEffect(() => {
    return () => {
      if (webtoonProgressTimerRef.current) clearTimeout(webtoonProgressTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const updateFullscreen = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", updateFullscreen);
    return () => document.removeEventListener("fullscreenchange", updateFullscreen);
  }, []);

  const toggleFullscreen = useCallback(async (wanted?: boolean) => {
    if (fullscreenBusyRef.current) return;
    fullscreenBusyRef.current = true;
    setWindowMessage(null);
    try {
      if (isTauri()) {
        const appWindow = getCurrentWindow();
        const before = await appWindow.isFullscreen();
        const next = wanted ?? !before;
        if (before !== next) await appWindow.setFullscreen(next);
        const actual = await appWindow.isFullscreen();
        if (actual !== next) throw new Error("Window did not switch");
        enteredFullscreenRef.current = actual;
        setFullscreen(actual);
      } else {
        const next = wanted ?? !document.fullscreenElement;
        if (next && !document.fullscreenElement) await document.documentElement.requestFullscreen();
        else if (!next && document.fullscreenElement) await document.exitFullscreen();
      }
      setImmersive(false);
      resetHideTimer();
    } catch {
      setWindowMessage("无法切换全屏。请重试，或按 F 再试一次。");
    } finally {
      fullscreenBusyRef.current = false;
    }
  }, [resetHideTimer]);

  const handleBack = useCallback(async () => {
    if (fullscreen && isTauri()) await toggleFullscreen(false);
    onClose();
  }, [fullscreen, onClose, toggleFullscreen]);
  const handleEscape = useCallback(() => {
    if (fullscreen) void toggleFullscreen(false);
    else if (immersive) { setImmersive(false); resetHideTimer(); }
    else onClose();
  }, [fullscreen, immersive, onClose, resetHideTimer, toggleFullscreen]);

  useEffect(() => {
    if (!isTauri()) return;
    const w = getCurrentWindow();
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    const sync = () => { void w.isFullscreen().then(value => { if (!cancelled) setFullscreen(value); }).catch(() => {}); };
    sync();
    void w.onResized(sync).then(unlisten => { if (cancelled) unlisten(); else cleanup = unlisten; }).catch(() => {});
    return () => {
      cancelled = true;
      cleanup?.();
      if (enteredFullscreenRef.current) void w.setFullscreen(false).catch(() => {});
    };
  }, []);

  const isWebtoon = session?.readingMode === "webtoon";

  const scrollWebtoonPage = useCallback((page: number, behavior: ScrollBehavior = "auto") => {
    webtoonViewportRef.current?.scrollToPage(page, behavior);
  }, []);

  useEffect(() => {
    if (!session || !isWebtoon) {
      restoredWebtoonSessionRef.current = null;
      return;
    }

    const restoreKey = `${session.comic.id}:${session.readingMode}`;
    if (restoredWebtoonSessionRef.current === restoreKey) return;
    restoredWebtoonSessionRef.current = restoreKey;

    const frameId = window.requestAnimationFrame(() => {
      scrollWebtoonPage(session.currentPage);
    });

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [isWebtoon, scrollWebtoonPage, session]);

  useEffect(() => {
    if (!session || isWebtoon) return;
    const container = pagedScrollRef.current;
    if (!container) return;
    container.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [isWebtoon, session?.currentPage, session?.readingMode]);

  const handleSeek = useCallback((page: number) => {
    if (session?.readingMode === "webtoon") {
      scrollWebtoonPage(page, "smooth");
    }
    const target = session?.readingMode === "double" ? doubleSpreadStart(page) : page;
    void goToPage(target);
  }, [goToPage, scrollWebtoonPage, session?.readingMode]);

  const navigateNext = useCallback(() => {
    if (!session) return;
    const targetPage = nextReaderPage(session.currentPage,session.pages.length,session.readingMode === "double");
    if (isWebtoon) scrollWebtoonPage(targetPage, "smooth");
    nextPage();
  }, [isWebtoon, nextPage, scrollWebtoonPage, session]);

  const navigatePrevious = useCallback(() => {
    if (!session) return;
    const targetPage = previousReaderPage(session.currentPage,session.readingMode === "double");
    if (isWebtoon) scrollWebtoonPage(targetPage, "smooth");
    prevPage();
  }, [isWebtoon, prevPage, scrollWebtoonPage, session]);

  const shortcuts = useMemo(
    () => ({
      ArrowRight: () => {
        if (session?.direction === "rtl") navigatePrevious();
        else navigateNext();
      },
      ArrowLeft: () => {
        if (session?.direction === "rtl") navigateNext();
        else navigatePrevious();
      },
      " ": navigateNext,
      PageDown: navigateNext,
      PageUp: navigatePrevious,
      Home: () => handleSeek(0),
      End: () => session && handleSeek(session.pages.length - 1),
      f: () => void toggleFullscreen(),
      F: () => void toggleFullscreen(),
      F11: () => void toggleFullscreen(),
      Escape: handleEscape,
      "+": zoomIn,
      "=": zoomIn,
      "-": zoomOut,
      0: () => setFitMode("fitPage"),
      1: () => setFitMode("fitWidth"),
      2: () => setFitMode("fitHeight"),
      d: toggleReadingMode,
      D: toggleReadingMode,
      m: toggleDirection,
      M: toggleDirection,
      b: toggleControls,
      B: toggleControls,
    }),
    [
      navigateNext,
      navigatePrevious,
      handleSeek,
      session,
      toggleFullscreen,
      handleEscape,
      toggleControls,
      zoomIn,
      zoomOut,
      setFitMode,
      toggleReadingMode,
      toggleDirection,
      resetHideTimer,
    ]
  );

  useKeyboardShortcuts(shortcuts, !!session && shortcutsEnabled);

  // Touchpad / mouse wheel handling
  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      if (session?.readingMode === "webtoon") return;

      const scrollContainer = pagedScrollRef.current;
      if (scrollContainer && shouldScrollPagedContent(scrollContainer, e.deltaX, e.deltaY)) {
        return;
      }

      e.preventDefault();
      const dominantDelta = Math.max(Math.abs(e.deltaX), Math.abs(e.deltaY));
      const now = performance.now();
      if (dominantDelta < 8 || now < wheelNavigationLockedUntilRef.current) return;
      wheelNavigationLockedUntilRef.current = now + 350;
      if (e.deltaY > 0 || e.deltaX > 0) {
        nextPage();
      } else {
        prevPage();
      }
    },
    [session, nextPage, prevPage]
  );

  const handlePointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "touch") return;
    if (event.target instanceof Element && event.target.closest("button, input, select")) return;
    touchStartRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    };
  }, []);

  const handlePointerUp = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!session || !start || start.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - start.x;
    const deltaY = event.clientY - start.y;
    if (Math.abs(deltaX) < 60 || Math.abs(deltaX) < Math.abs(deltaY) * 1.25) return;

    const swipeTowardNext = session.direction === "rtl" ? deltaX > 0 : deltaX < 0;
    if (swipeTowardNext) navigateNext();
    else navigatePrevious();
  }, [navigateNext, navigatePrevious, session]);

  const handleWebtoonPageChange = useCallback(
    (page: number) => {
      if (!session || session.pages.length <= 1 || page === session.currentPage) return;
      if (webtoonProgressTimerRef.current) clearTimeout(webtoonProgressTimerRef.current);
      webtoonProgressTimerRef.current = setTimeout(() => {
        void goToPage(page);
      }, 150);
    },
    [goToPage, session]
  );

  if (!session) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-background text-muted-foreground">
        <p>{error ? `Unable to open comic: ${error}` : loading ? "Loading comic..." : "No comic open"}</p>
        {error && (
          <button
            className="rounded-md bg-secondary px-3 py-1.5 text-sm font-medium text-secondary-foreground hover:bg-secondary/80"
            onClick={onClose}
          >
            Back to library
          </button>
        )}
      </div>
    );
  }

  const backgroundClass =
    session.background === "black"
      ? "bg-black"
      : session.background === "dark"
      ? "bg-[#1a1a1a]"
      : "bg-white";

  const visiblePageIndexes = (() => {
    if (isWebtoon) return [];
    if (session.readingMode !== "double") return [session.currentPage];
    const spreadStart = doubleSpreadStart(session.currentPage);
    const pages = [spreadStart];
    if (spreadStart > 0 && spreadStart + 1 < session.pages.length) {
      pages.push(spreadStart + 1);
    }
    return session.direction === "rtl" ? pages.reverse() : pages;
  })();

  return (
    <div
      className={cn("relative flex h-full w-full flex-col", backgroundClass)}
      data-controls={visible ? "shown" : "hidden"}
      data-fullscreen={fullscreen ? "true" : "false"}
      onMouseMove={keepControlsVisible}
      onClick={(event) => {
        if (!(event.target instanceof Element) || event.target.closest("button, input, select, [role=slider], [data-reader-chrome]")) return;
        const box = event.currentTarget.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width;
        if (x >= 0.25 && x <= 0.75) toggleControls();
      }}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        touchStartRef.current = null;
      }}
    >
      {error && (
        <div
          className="pointer-events-none absolute left-1/2 top-14 z-20 max-w-[min(32rem,calc(100%-2rem))] -translate-x-1/2 rounded-md border border-destructive/40 bg-background/95 px-3 py-2 text-center text-sm text-destructive shadow-lg"
          role="alert"
        >
          Reading progress could not be saved: {error}
        </div>
      )}
      {isWebtoon ? (
        <WebtoonViewport
          ref={webtoonViewportRef}
          comicId={session.comic.id}
          pageCount={session.pages.length}
          fitMode={session.fitMode}
          zoom={session.zoom}
          onPageChange={handleWebtoonPageChange}
          onInteraction={() => { /* scrolling should not bring the controls back */ }}
        />
      ) : (
        <div ref={pagedScrollRef} className="flex min-h-0 flex-1 overflow-auto">
          <div
            className={cn(
              "flex h-full min-h-0 w-full items-center justify-center px-3 py-3",
              session.readingMode === "double" ? "gap-2" : ""
            )}
          >
            {visiblePageIndexes.map((pageIndex) => (
              <div
                key={pageIndex}
                className={cn(
                  "flex h-full min-h-0 min-w-0 items-center justify-center",
                  session.readingMode === "double" ? "w-1/2" : "w-full"
                )}
              >
                <PageRenderer
                  comicId={session.comic.id}
                  pageIndex={pageIndex}
                  fitMode={session.fitMode}
                  zoom={session.zoom}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {windowMessage && <div className="absolute top-20 left-1/2 z-30 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2 text-white" role="status">{windowMessage}</div>}
      <NavigationOverlay
        visible={visible}
        currentPage={session.currentPage}
        totalPages={session.pages.length}
        fullscreen={fullscreen}
        onPrev={session.direction === "rtl" ? navigateNext : navigatePrevious}
        onNext={session.direction === "rtl" ? navigatePrevious : navigateNext}
        onClose={() => void handleBack()}
        onToggleFullscreen={() => void toggleFullscreen()}
      />

      {visible ? (
        <div
          className="absolute bottom-5 left-1/2 z-10 w-max max-w-[calc(100%-2rem)] -translate-x-1/2"
          data-reader-chrome=""
          onKeyDown={keepControlsVisible}
          onPointerDown={keepControlsVisible}
        >
          <ProgressBar
            current={session.currentPage}
            total={session.pages.length}
            onSeek={handleSeek} onPrev={navigatePrevious} onNext={navigateNext} onMode={toggleReadingMode} mode={session.readingMode} zoom={session.zoom} onZoomIn={zoomIn} onZoomOut={zoomOut}
            canNext={nextReaderPage(session.currentPage,session.pages.length,session.readingMode==="double")>session.currentPage}
          />
        </div>
      ) : (
        <button
          type="button"
          className="cat-reader-capsule"
          data-reader-chrome=""
          aria-label="展开阅读工具"
          title="展开阅读工具（B）"
          onClick={toggleControls}
        >
          <ChevronUp aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function shouldScrollPagedContent(
  element: HTMLDivElement,
  deltaX: number,
  deltaY: number
) {
  const canScrollVertically = element.scrollHeight > element.clientHeight + 1;
  const canScrollHorizontally = element.scrollWidth > element.clientWidth + 1;

  if (!canScrollVertically && !canScrollHorizontally) {
    return false;
  }

  if (Math.abs(deltaY) >= Math.abs(deltaX) && canScrollVertically) {
    const atTop = element.scrollTop <= 1;
    const atBottom = element.scrollTop + element.clientHeight >= element.scrollHeight - 1;

    if (deltaY < 0 && !atTop) return true;
    if (deltaY > 0 && !atBottom) return true;
  }

  if (canScrollHorizontally) {
    const atLeft = element.scrollLeft <= 1;
    const atRight = element.scrollLeft + element.clientWidth >= element.scrollWidth - 1;

    if (deltaX < 0 && !atLeft) return true;
    if (deltaX > 0 && !atRight) return true;
  }

  return false;
}
