import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { doubleSpreadStart, useReader } from "../../hooks/useReader";
import { useKeyboardShortcuts } from "../../hooks/useKeyboardShortcuts";
import { PageRenderer } from "./PageRenderer";
import { NavigationOverlay } from "./NavigationOverlay";
import { ProgressBar } from "./ProgressBar";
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

  useEffect(() => {
    openComic(comicId);
    return () => closeComic();
  }, [comicId, openComic, closeComic]);

  useEffect(() => {
    if (!isTauri()) return;
    const appWindow = getCurrentWindow();
    let cancelled = false;
    let enteredFullscreen = false;

    void appWindow
      .isFullscreen()
      .then(async (alreadyFullscreen) => {
        if (cancelled || alreadyFullscreen) return;
        await appWindow.setFullscreen(true);
        if (cancelled) {
          await appWindow.setFullscreen(false);
          return;
        }
        enteredFullscreen = true;
        setFullscreen(true);
      })
      .catch(() => {
        // Reading remains available when the window manager rejects fullscreen.
      });

    return () => {
      cancelled = true;
      if (enteredFullscreen) {
        void appWindow.setFullscreen(false).catch(() => {});
      }
    };
  }, [comicId]);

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

  const toggleFullscreen = useCallback(() => {
    if (isTauri()) {
      const appWindow = getCurrentWindow();
      void appWindow
        .isFullscreen()
        .then(async (isFullscreen) => {
          await appWindow.setFullscreen(!isFullscreen);
          setFullscreen(!isFullscreen);
        })
        .catch(() => {});
      return;
    }

    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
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
    const targetPage = session.readingMode === "double"
      ? (doubleSpreadStart(session.currentPage) === 0 ? 1 : doubleSpreadStart(session.currentPage) + 2)
      : Math.min(session.pages.length - 1, session.currentPage + 1);
    if (isWebtoon) scrollWebtoonPage(targetPage, "smooth");
    nextPage();
  }, [isWebtoon, nextPage, scrollWebtoonPage, session]);

  const navigatePrevious = useCallback(() => {
    if (!session) return;
    const spreadStart = doubleSpreadStart(session.currentPage);
    const targetPage = session.readingMode === "double"
      ? (spreadStart <= 1 ? 0 : spreadStart - 2)
      : Math.max(0, session.currentPage - 1);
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
      f: toggleFullscreen,
      F: toggleFullscreen,
      Escape: onClose,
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
      b: resetHideTimer,
      B: resetHideTimer,
    }),
    [
      navigateNext,
      navigatePrevious,
      handleSeek,
      session,
      toggleFullscreen,
      onClose,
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
      if (session?.readingMode === "webtoon") {
        resetHideTimer();
        return;
      }

      const scrollContainer = pagedScrollRef.current;
      if (scrollContainer && shouldScrollPagedContent(scrollContainer, e.deltaX, e.deltaY)) {
        resetHideTimer();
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
    [session, nextPage, prevPage, resetHideTimer]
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
      onMouseMove={resetHideTimer}
      onClick={resetHideTimer}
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
          onInteraction={resetHideTimer}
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

      <NavigationOverlay
        visible={uiVisible}
        currentPage={session.currentPage}
        totalPages={session.pages.length}
        fullscreen={fullscreen}
        onPrev={session.direction === "rtl" ? navigateNext : navigatePrevious}
        onNext={session.direction === "rtl" ? navigatePrevious : navigateNext}
        onClose={onClose}
        onToggleFullscreen={toggleFullscreen}
      />

      <div
        className={cn(
          "absolute bottom-0 left-0 right-0 transition-opacity duration-300",
          uiVisible ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        )}
        inert={!uiVisible}
      >
        <ProgressBar
          current={session.currentPage}
          total={session.pages.length}
          onSeek={handleSeek}
          disabled={!uiVisible}
        />
      </div>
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
