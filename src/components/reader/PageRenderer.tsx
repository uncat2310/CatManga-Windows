import { useEffect, useRef, useState } from "react";
import { getPageImage } from "../../services/reader";
import { getCachedPageUrl } from "../../lib/imageCache";
import { cn, formatError } from "../../lib/utils";
import { RotateCw } from "lucide-react";

interface PageRendererProps {
  comicId: number;
  pageIndex: number;
  fitMode: "fitPage" | "fitWidth" | "fitHeight" | "original";
  zoom: number;
  lazy?: boolean;
  webtoon?: boolean;
}

export function PageRenderer({
  comicId,
  pageIndex,
  fitMode,
  zoom,
  lazy = false,
  webtoon = false,
}: PageRendererProps) {
  const cachedInitial = !lazy ? getCachedPageUrl(comicId, pageIndex) : null;
  const [src, setSrc] = useState<string | null>(cachedInitial);
  const [error, setError] = useState<string | null>(null);
  const [shouldLoad, setShouldLoad] = useState(!lazy || Boolean(cachedInitial));
  const [retryVersion, setRetryVersion] = useState(0);
  const [baseSize, setBaseSize] = useState<{ width: number; height: number } | null>(null);
  const placeholderRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!lazy) {
      setShouldLoad(true);
      return;
    }
    if (shouldLoad) return;
    const element = placeholderRef.current;
    if (!element) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      { rootMargin: "150% 0px" }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [lazy, shouldLoad]);

  useEffect(() => {
    if (!shouldLoad) return;
    let cancelled = false;
    const hit = retryVersion === 0 ? getCachedPageUrl(comicId, pageIndex) : null;
    if (hit) {
      setSrc(hit);
      setError(null);
      return;
    }
    setSrc(null);
    setError(null);
    setBaseSize(null);
    getPageImage(comicId, pageIndex)
      .then((url) => {
        if (!cancelled) setSrc(url);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(formatError(err));
          setSrc(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [comicId, pageIndex, retryVersion, shouldLoad]);

  // Keep measured base size synced with fitMode and viewport resizes while at 100%.
  useEffect(() => {
    if (zoom !== 1) return;
    const img = imgRef.current;
    if (!img) {
      setBaseSize(null);
      return;
    }
    const syncBase = () => {
      if (img.clientWidth > 0 && img.clientHeight > 0) {
        setBaseSize((prev) =>
          prev && prev.width === img.clientWidth && prev.height === img.clientHeight
            ? prev
            : { width: img.clientWidth, height: img.clientHeight }
        );
      }
    };
    syncBase();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(syncBase);
    observer.observe(img);
    return () => observer.disconnect();
  }, [fitMode, src, zoom]);

  if (!src) {
    return (
      <div
        ref={placeholderRef}
        className={cn(
          "flex h-full w-full items-center justify-center px-4 text-center text-muted-foreground",
          lazy ? "min-h-screen" : ""
        )}
      >
        {shouldLoad ? (
          error ? (
            <div className="flex flex-col items-center gap-3">
              <span>{`第 ${pageIndex + 1} 页加载失败：${error}`}</span>
              <button
                type="button"
                className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-sm text-foreground hover:bg-white/20"
                onClick={() => setRetryVersion((current) => current + 1)}
              >
                <RotateCw className="h-4 w-4" aria-hidden="true" />
                重试
              </button>
            </div>
          ) : (
            <span className="text-sm">正在加载第 {pageIndex + 1} 页…</span>
          )
        ) : (
          `第 ${pageIndex + 1} 页`
        )}
      </div>
    );
  }

  const sizeClass =
    fitMode === "fitWidth"
      ? "h-auto w-full"
      : fitMode === "fitHeight"
        ? "h-full w-auto"
        : fitMode === "original"
          ? "h-auto w-auto"
          : "max-h-full max-w-full";

  const isZoomed = Math.abs(zoom - 1) > 0.001;
  const zoomedStyle: React.CSSProperties | undefined = (() => {
    if (!isZoomed) return undefined;
    if (webtoon || fitMode === "fitWidth") {
      return {
        width: `${Math.round(zoom * 100)}%`,
        height: "auto",
        maxWidth: "none",
        maxHeight: "none",
      };
    }
    if (baseSize && baseSize.width > 0 && baseSize.height > 0) {
      return {
        width: `${Math.round(baseSize.width * zoom)}px`,
        height: `${Math.round(baseSize.height * zoom)}px`,
        maxWidth: "none",
        maxHeight: "none",
      };
    }
    return {
      transform: `scale(${zoom})`,
      transformOrigin: "center center",
    };
  })();

  return (
    <img
      ref={imgRef}
      data-glisse-backdrop=""
      crossOrigin="anonymous"
      src={src}
      alt={`第 ${pageIndex + 1} 页`}
      className={cn("select-none object-contain shrink-0", !isZoomed && sizeClass)}
      style={zoomedStyle}
      onLoad={(event) => {
        if (zoom === 1) {
          const img = event.currentTarget;
          if (img.clientWidth > 0 && img.clientHeight > 0) {
            setBaseSize({ width: img.clientWidth, height: img.clientHeight });
          } else if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            setBaseSize({ width: img.naturalWidth, height: img.naturalHeight });
          }
        }
      }}
      draggable={false}
      loading={lazy ? "lazy" : "eager"}
      decoding="async"
      fetchPriority={lazy ? "low" : "high"}
    />
  );
}
