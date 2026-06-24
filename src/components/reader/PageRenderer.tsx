import { useEffect, useState } from "react";
import { getPageImage } from "../../services/reader";
import { cn } from "../../lib/utils";

interface PageRendererProps {
  comicId: number;
  pageIndex: number;
  fitMode: "fitPage" | "fitWidth" | "fitHeight" | "original";
  zoom: number;
}

export function PageRenderer({ comicId, pageIndex, fitMode, zoom }: PageRendererProps) {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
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
  }, [comicId, pageIndex]);

  if (!src) {
    return (
      <div className="flex h-full w-full items-center justify-center px-4 text-center text-muted-foreground">
        {error ? `Failed to load page ${pageIndex + 1}: ${error}` : "Loading..."}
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
