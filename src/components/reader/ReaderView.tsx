import { useCallback, useEffect, useMemo, useRef } from "react";
import { useReader } from "../../hooks/useReader";
import { useKeyboardShortcuts } from "../../hooks/useKeyboardShortcuts";
import { PageRenderer } from "./PageRenderer";
import { NavigationOverlay } from "./NavigationOverlay";
import { ProgressBar } from "./ProgressBar";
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
  const webtoonScrollRef = useRef<HTMLDivElement | null>(null);
  const webtoonProgressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    openComic(comicId);
    return () => closeComic();
  }, [comicId, openComic, closeComic]);

  useEffect(() => {
    return () => {
      if (webtoonProgressTimerRef.current) clearTimeout(webtoonProgressTimerRef.current);
    };
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  const isWebtoon = session?.readingMode === "webtoon";

  const handleSeek = useCallback((page: number) => {
    if (session?.readingMode === "webtoon") {
      const target = webtoonScrollRef.current?.children.item(page);
      if (target instanceof HTMLElement) {
        target.scrollIntoView({ block: "start" });
      }
    }
    void goToPage(page);
  }, [goToPage, session?.readingMode]);

  const shortcuts = useMemo(
    () => ({
      ArrowRight: () => {
        if (session?.direction === "rtl") prevPage();
        else nextPage();
      },
      ArrowLeft: () => {
        if (session?.direction === "rtl") nextPage();
        else prevPage();
      },
      " ": nextPage,
      PageDown: nextPage,
      PageUp: prevPage,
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
      nextPage,
      prevPage,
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
      e.preventDefault();
      if (e.deltaY > 0 || e.deltaX > 0) {
        nextPage();
      } else {
        prevPage();
      }
    },
    [session, nextPage, prevPage, resetHideTimer]
  );

  const handleWebtoonScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      if (!session || session.pages.length <= 1) return;
      resetHideTimer();
      const element = e.currentTarget;
      const anchor = element.scrollTop + element.clientHeight * 0.35;
      const page = Array.from(element.children).reduce((currentPage, child) => {
        if (!(child instanceof HTMLElement)) return currentPage;
        if (child.offsetTop > anchor) return currentPage;
        const pageIndex = Number(child.dataset.pageIndex);
        return Number.isFinite(pageIndex) ? pageIndex : currentPage;
      }, 0);
      if (page === session.currentPage) return;
      if (webtoonProgressTimerRef.current) clearTimeout(webtoonProgressTimerRef.current);
      webtoonProgressTimerRef.current = setTimeout(() => {
        void goToPage(page);
      }, 150);
    },
    [goToPage, resetHideTimer, session]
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
    const pages = [session.currentPage];
    if (session.currentPage + 1 < session.pages.length) {
      pages.push(session.currentPage + 1);
    }
    return session.direction === "rtl" ? pages.reverse() : pages;
  })();

  return (
    <div
      className={cn("relative flex h-full w-full flex-col", backgroundClass)}
      onMouseMove={resetHideTimer}
      onClick={resetHideTimer}
      onWheel={handleWheel}
    >
      <div
        ref={isWebtoon ? webtoonScrollRef : undefined}
        className={cn(
          "flex flex-1 overflow-hidden",
          isWebtoon ? "flex-col overflow-y-auto" : "items-center justify-center"
        )}
        onScroll={isWebtoon ? handleWebtoonScroll : undefined}
      >
        {isWebtoon ? (
          session.pages.map((_, idx) => (
            <div key={idx} className="flex w-full justify-center py-1" data-page-index={idx}>
              <PageRenderer
                comicId={session.comic.id}
                pageIndex={idx}
                fitMode={session.fitMode}
                zoom={session.zoom}
              />
            </div>
          ))
        ) : (
          <div
            className={cn(
              "flex h-full w-full items-center justify-center",
              session.readingMode === "double" ? "gap-2 px-2" : ""
            )}
          >
            {visiblePageIndexes.map((pageIndex) => (
              <div
                key={pageIndex}
                className={cn(
                  "flex h-full min-w-0 items-center justify-center",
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
        )}
      </div>

      <NavigationOverlay
        visible={uiVisible}
        currentPage={session.currentPage}
        totalPages={session.pages.length}
        fullscreen={!!document.fullscreenElement}
        onPrev={session.direction === "rtl" ? nextPage : prevPage}
        onNext={session.direction === "rtl" ? prevPage : nextPage}
        onClose={onClose}
        onToggleFullscreen={toggleFullscreen}
      />

      <div
        className={cn(
          "pointer-events-auto absolute bottom-0 left-0 right-0 transition-opacity duration-300",
          uiVisible ? "opacity-100" : "opacity-0"
        )}
      >
        <ProgressBar
          current={session.currentPage}
          total={session.pages.length}
          onSeek={handleSeek}
        />
      </div>
    </div>
  );
}
