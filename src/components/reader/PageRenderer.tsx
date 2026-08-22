import { useEffect, useRef, useState } from "react";
import { getPageImage } from "../../services/reader";
import { cn } from "../../lib/utils";
import { RotateCw } from "lucide-react";

interface PageRendererProps {
  comicId: number;
  pageIndex: number;
  fitMode: "fitPage" | "fitWidth" | "fitHeight" | "original";
  zoom: number;
  lazy?: boolean;
}

export function PageRenderer({ comicId, pageIndex, fitMode, zoom, lazy = false }: PageRendererProps) {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shouldLoad, setShouldLoad] = useState(!lazy);
  const [retryVersion, setRetryVersion] = useState(0);
  const placeholderRef = useRef<HTMLDivElement | null>(null);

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
    setSrc(null);
    setError(null);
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
              <span>{`Failed to load page ${pageIndex + 1}: ${error}`}</span>
              <button
                type="button"
                className="flex items-center gap-1 rounded-md bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20"
                onClick={() => setRetryVersion((current) => current + 1)}
              >
                <RotateCw className="h-4 w-4" />
                Retry
              </button>
            </div>
          ) : "Loading..."
        ) : `Page ${pageIndex + 1}`}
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

  return (
    <img
      src={src}
      alt={`Page ${pageIndex + 1}`}
      className={cn("select-none object-contain", sizeClass)}
      style={{
        transform: `scale(${zoom})`,
        transformOrigin: "center center",
      }}
      draggable={false}
      loading={lazy ? "lazy" : "eager"}
      decoding="async"
    />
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
