import { nextReaderPage, previousReaderPage } from "../../lib/readerMath";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { doubleSpreadStart, useReader } from "../../hooks/useReader";
import { useKeyboardShortcuts } from "../../hooks/useKeyboardShortcuts";
import { PageRenderer } from "./PageRenderer";
import { NavigationOverlay } from "./NavigationOverlay";
import { ProgressBar } from "./ProgressBar";
import { ThumbnailStrip } from "./ThumbnailStrip";
import { ShortcutsModal } from "./ShortcutsModal";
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
    resetZoom,
    setZoom,
    setFitMode,
    cycleFitMode,
    cycleBackground,
    toggleReadingMode,
    toggleDirection,
    toggleSpreadOffset,
    resetHideTimer,
  } = useReader();
  const webtoonViewportRef = useRef<WebtoonViewportHandle | null>(null);
  const pagedScrollRef = useRef<HTMLDivElement | null>(null);
  const restoredWebtoonSessionRef = useRef<string | null>(null);
  const wheelNavigationLockedUntilRef = useRef(0);
  const touchStartRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const panStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const clickToggleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement);
  const [immersive, setImmersive] = useState(false);
  const [thumbnailsOpen, setThumbnailsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [windowMessage, setWindowMessage] = useState<string | null>(null);
  const fullscreenBusyRef = useRef(false);
  const enteredFullscreenRef = useRef(false);
  const toolbarRef = useRef<HTMLDivElement>(null);

  const visible = uiVisible && !immersive;

  const toggleControls = useCallback(() => {
    if (immersive || !uiVisible) {
      setImmersive(false);
      resetHideTimer();
    } else {
      setImmersive(true);
      setThumbnailsOpen(false);
    }
  }, [immersive, uiVisible, resetHideTimer]);

  const keepControlsVisible = useCallback(() => {
    if (visible) resetHideTimer();
  }, [visible, resetHideTimer]);

  const toggleThumbnails = useCallback(() => {
    setThumbnailsOpen((current) => {
      const next = !current;
      if (next) {
        setImmersive(false);
        resetHideTimer();
      }
      return next;
    });
  }, [resetHideTimer]);

  useEffect(() => {
    openComic(comicId);
    return () => {
      if (clickToggleTimerRef.current) clearTimeout(clickToggleTimerRef.current);
      closeComic();
    };
  }, [comicId, openComic, closeComic]);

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
    if (shortcutsOpen) {
      setShortcutsOpen(false);
    } else if (thumbnailsOpen) {
      setThumbnailsOpen(false);
    } else if (fullscreen) {
      void toggleFullscreen(false);
    } else if (immersive) {
      setImmersive(false);
      resetHideTimer();
    } else {
      onClose();
    }
  }, [fullscreen, immersive, onClose, resetHideTimer, shortcutsOpen, thumbnailsOpen, toggleFullscreen]);

  useEffect(() => {
    if (!isTauri()) return;
    const w = getCurrentWindow();
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    const sync = () => {
      void w.isFullscreen().then((value) => {
        if (!cancelled) setFullscreen(value);
      }).catch(() => {});
    };
    sync();
    void w.onResized(sync).then((unlisten) => {
      if (cancelled) unlisten();
      else cleanup = unlisten;
    }).catch(() => {});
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
    const target =
      session?.readingMode === "double"
        ? doubleSpreadStart(page, session.spreadOffset)
        : page;
    void goToPage(target);
  }, [goToPage, scrollWebtoonPage, session?.readingMode, session?.spreadOffset]);

  const navigateNext = useCallback(() => {
    if (!session) return;
    const targetPage = nextReaderPage(
      session.currentPage,
      session.comic.pageCount,
      session.readingMode === "double",
      session.spreadOffset
    );
    if (isWebtoon) scrollWebtoonPage(targetPage, "smooth");
    nextPage();
  }, [isWebtoon, nextPage, scrollWebtoonPage, session]);

  const navigatePrevious = useCallback(() => {
    if (!session) return;
    const targetPage = previousReaderPage(
      session.currentPage,
      session.readingMode === "double",
      session.spreadOffset
    );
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
      End: () => session && handleSeek(session.comic.pageCount - 1),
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
      "shift+D": toggleSpreadOffset,
      "shift+d": toggleSpreadOffset,
      m: toggleDirection,
      M: toggleDirection,
      b: toggleControls,
      B: toggleControls,
      t: toggleThumbnails,
      T: toggleThumbnails,
      "?": () => setShortcutsOpen((open) => !open),
      "shift+?": () => setShortcutsOpen((open) => !open),
    }),
    [
      navigateNext,
      navigatePrevious,
      handleSeek,
      session,
      toggleFullscreen,
      handleEscape,
      toggleControls,
      toggleThumbnails,
      zoomIn,
      zoomOut,
      setFitMode,
      toggleReadingMode,
      toggleSpreadOffset,
      toggleDirection,
    ]
  );

  useKeyboardShortcuts(shortcuts, !!session && shortcutsEnabled && !shortcutsOpen);

  // Touchpad / mouse wheel handling (Ctrl+Wheel zooms, regular wheel scrolls or flips pages)
  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        if (e.deltaY < 0) zoomIn();
        else if (e.deltaY > 0) zoomOut();
        return;
      }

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
    [session, nextPage, prevPage, zoomIn, zoomOut]
  );

  const handlePointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (event.target instanceof Element && event.target.closest("button, input, select, [data-reader-chrome]")) {
      return;
    }

    if (event.pointerType === "touch") {
      touchStartRef.current = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
      };
      return;
    }

    // Left-button drag-to-pan when zoomed content overflows the paged scroll container
    if (event.button === 0 && !isWebtoon) {
      const container = pagedScrollRef.current;
      if (
        container &&
        (container.scrollWidth > container.clientWidth + 2 ||
          container.scrollHeight > container.clientHeight + 2)
      ) {
        panStateRef.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          scrollLeft: container.scrollLeft,
          scrollTop: container.scrollTop,
          moved: false,
        };
        setIsPanning(true);
      }
    }
  }, [isWebtoon]);

  const handlePointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const pan = panStateRef.current;
    if (!pan || pan.pointerId !== event.pointerId) return;
    const container = pagedScrollRef.current;
    if (!container) return;

    const dx = event.clientX - pan.startX;
    const dy = event.clientY - pan.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      pan.moved = true;
    }
    container.scrollLeft = pan.scrollLeft - dx;
    container.scrollTop = pan.scrollTop - dy;
  }, []);

  const handlePointerUp = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const pan = panStateRef.current;
    if (pan && pan.pointerId === event.pointerId) {
      if (pan.moved) {
        suppressClickRef.current = true;
      }
      panStateRef.current = null;
      setIsPanning(false);
    }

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

  const handleDoubleClick = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    if (!session) return;
    if (event.target instanceof Element && event.target.closest("button, input, select, [data-reader-chrome]")) {
      return;
    }
    if (clickToggleTimerRef.current) {
      clearTimeout(clickToggleTimerRef.current);
      clickToggleTimerRef.current = null;
    }
    if (Math.abs(session.zoom - 1) > 0.05) {
      resetZoom();
    } else {
      setZoom(1.75);
    }
  }, [resetZoom, session, setZoom]);

  if (!session) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-background text-muted-foreground">
        <p>{error ? `无法打开漫画：${error}` : loading ? "正在打开漫画…" : "未打开漫画"}</p>
        {error && (
          <button
            type="button"
            className="cm-control cm-action"
            onClick={onClose}
          >
            返回书架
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
    const spreadStart = doubleSpreadStart(session.currentPage, session.spreadOffset);
    const pages = [spreadStart];
    const canPair = session.spreadOffset || spreadStart > 0;
    if (canPair && spreadStart + 1 < session.comic.pageCount) {
      pages.push(spreadStart + 1);
    }
    return session.direction === "rtl" ? pages.reverse() : pages;
  })();

  const isZoomed = Math.abs(session.zoom - 1) > 0.001;

  return (
    <div
      className={cn("relative flex h-full w-full flex-col", backgroundClass)}
      data-controls={visible ? "shown" : "hidden"}
      data-fullscreen={fullscreen ? "true" : "false"}
      data-reader-bg={session.background}
      onMouseMove={keepControlsVisible}
      onClick={(event) => {
        if (suppressClickRef.current) {
          suppressClickRef.current = false;
          return;
        }
        if (event.detail > 1) return;
        if (
          !(event.target instanceof Element) ||
          event.target.closest("button, input, select, [role=slider], [data-reader-chrome]")
        ) {
          return;
        }
        const box = event.currentTarget.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width;
        if (x >= 0.25 && x <= 0.75) {
          if (clickToggleTimerRef.current) clearTimeout(clickToggleTimerRef.current);
          clickToggleTimerRef.current = setTimeout(() => {
            clickToggleTimerRef.current = null;
            toggleControls();
          }, 180);
        }
      }}
      onDoubleClick={handleDoubleClick}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        touchStartRef.current = null;
        panStateRef.current = null;
        setIsPanning(false);
      }}
    >
      {error && (
        <div
          className="pointer-events-none absolute left-1/2 top-16 z-20 max-w-[min(32rem,calc(100%-2rem))] -translate-x-1/2 rounded-lg border border-destructive/40 bg-background/95 px-3 py-2 text-center text-sm text-destructive shadow-lg"
          role="alert"
        >
          阅读进度保存失败：{error}
        </div>
      )}
      {isWebtoon ? (
        <WebtoonViewport
          ref={webtoonViewportRef}
          comicId={session.comic.id}
          pageCount={session.comic.pageCount}
          fitMode={session.fitMode}
          zoom={session.zoom}
          onPageChange={goToPage}
          onInteraction={() => {
            /* scrolling should not bring the controls back */
          }}
        />
      ) : (
        <div
          ref={pagedScrollRef}
          className={cn(
            "flex min-h-0 flex-1 overflow-auto",
            isZoomed && (isPanning ? "cursor-grabbing" : "cursor-grab")
          )}
        >
          <div
            className={cn(
              "m-auto flex items-center justify-center px-3 py-3",
              !isZoomed && "h-full w-full",
              session.readingMode === "double" ? "gap-2" : ""
            )}
          >
            {visiblePageIndexes.map((pageIndex) => (
              <div
                key={pageIndex}
                className={cn(
                  "flex items-center justify-center",
                  !isZoomed && "h-full min-h-0 min-w-0",
                  !isZoomed && (session.readingMode === "double" ? "w-1/2" : "w-full")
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

      {windowMessage && (
        <div
          className="absolute left-1/2 top-20 z-30 -translate-x-1/2 rounded-xl border border-white/15 bg-neutral-900 px-4 py-2 text-sm text-white shadow-lg"
          role="status"
        >
          {windowMessage}
        </div>
      )}

      <NavigationOverlay
        visible={visible}
        title={session.comic.title}
        currentPage={session.currentPage}
        totalPages={session.comic.pageCount}
        fullscreen={fullscreen}
        isWebtoon={isWebtoon}
        onPrev={session.direction === "rtl" ? navigateNext : navigatePrevious}
        onNext={session.direction === "rtl" ? navigatePrevious : navigateNext}
        onClose={() => void handleBack()}
        onToggleFullscreen={() => void toggleFullscreen()}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      <div
        ref={toolbarRef}
        className="cat-reader-tray absolute bottom-4 left-1/2 z-10 flex w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-col items-center"
        data-reader-chrome=""
        onKeyDown={keepControlsVisible}
        onPointerDown={keepControlsVisible}
      >
        <div inert={!visible} aria-hidden={!visible} className="flex flex-col items-center">
          {visible && thumbnailsOpen && (
            <ThumbnailStrip
              comicId={session.comic.id}
              totalPages={session.comic.pageCount}
              currentPage={session.currentPage}
              onSelect={handleSeek}
            />
          )}
          <ProgressBar
            current={session.currentPage}
            total={session.comic.pageCount}
            onSeek={handleSeek}
            onPrev={navigatePrevious}
            onNext={navigateNext}
            onMode={toggleReadingMode}
            onDirection={toggleDirection}
            onSpreadOffset={toggleSpreadOffset}
            onFitMode={cycleFitMode}
            onBackground={cycleBackground}
            onZoomIn={zoomIn}
            onZoomOut={zoomOut}
            onResetZoom={resetZoom}
            onToggleThumbnails={toggleThumbnails}
            mode={session.readingMode}
            direction={session.direction}
            spreadOffset={session.spreadOffset}
            fitMode={session.fitMode}
            background={session.background}
            zoom={session.zoom}
            canNext={
              nextReaderPage(
                session.currentPage,
                session.comic.pageCount,
                session.readingMode === "double",
                session.spreadOffset
              ) > session.currentPage
            }
            thumbnailsOpen={thumbnailsOpen}
          />
        </div>
      </div>

      <button
        type="button"
        className="cat-reader-capsule"
        inert={visible}
        aria-hidden={visible}
        data-reader-chrome=""
        aria-label="展开阅读工具"
        title="展开阅读工具（B）"
        onClick={(event) => {
          toggleControls();
          if (event.detail === 0) {
            requestAnimationFrame(() => {
              toolbarRef.current?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
            });
          }
        }}
      >
        <ChevronUp aria-hidden="true" />
      </button>

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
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
