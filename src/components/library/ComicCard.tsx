import { AlertTriangle, BookOpen, Heart, Trash2 } from "lucide-react";
import type { Comic } from "../../types";
import { getThumbnail } from "../../services/reader";
import { useEffect, useRef, useState } from "react";

interface ComicCardProps {
  comic: Comic;
  thumbnailSize: number;
  selectMode?: boolean;
  selected?: boolean;
  onClick: () => void;
  onToggleSelect?: (id: number) => void;
  onToggleFavorite: (id: number, favorite: boolean) => void;
  onRemove: (id: number) => void;
}

export function ComicCard({
  comic,
  thumbnailSize,
  selectMode = false,
  selected = false,
  onClick,
  onToggleSelect,
  onToggleFavorite,
  onRemove,
}: ComicCardProps) {
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [shouldLoadCover, setShouldLoadCover] = useState(false);
  const coverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const element = coverRef.current;
    if (!element || shouldLoadCover) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShouldLoadCover(true);
          observer.disconnect();
        }
      },
      { rootMargin: "400px" }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [shouldLoadCover]);

  useEffect(() => {
    if (!shouldLoadCover) return;
    let cancelled = false;
    setCoverUrl(null);
    getThumbnail(comic.id, thumbnailSize)
      .then((url) => {
        if (!cancelled) setCoverUrl(url);
      })
      .catch(() => {
        if (!cancelled) setCoverUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [comic.id, shouldLoadCover, thumbnailSize]);

  const hasStarted = Boolean(comic.lastReadAt);
  const progress = hasStarted && comic.pageCount > 0
    ? Math.min(100, ((comic.currentPage + 1) / comic.pageCount) * 100)
    : 0;
  const isDone = hasStarted && comic.pageCount > 0 && comic.currentPage >= comic.pageCount - 1;

  return (
    <div
      className={`cat-cover-card group relative flex flex-col gap-2 rounded-[8px] border border-border/70 bg-card/90 p-2 shadow-[0_10px_26px_rgba(5,6,15,0.12)] transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:bg-[var(--elevated)] hover:shadow-[0_16px_32px_rgba(5,6,15,0.22)] ${
        selected ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : ""
      }`}
      style={{ contentVisibility: "auto", containIntrinsicSize: "320px" }}
    >
      {selectMode && (
        <label className="absolute left-3 top-3 z-10 flex h-5 w-5 cursor-pointer items-center justify-center rounded bg-background/90 shadow">
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggleSelect?.(comic.id)}
            aria-label={`Select ${comic.title}`}
            className="h-4 w-4 accent-primary"
          />
        </label>
      )}
      <button
        type="button"
        className={`flex min-w-0 flex-col gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          comic.isAvailable ? "" : "opacity-70"
        }`}
        onClick={comic.isAvailable || selectMode ? onClick : undefined}
        aria-label={comic.isAvailable ? `Open ${comic.title}` : `${comic.title} is unavailable`}
        aria-disabled={!comic.isAvailable}
      >
        <div ref={coverRef} className="relative aspect-[2/3] overflow-hidden rounded-xl bg-muted">
          {coverUrl ? (
            <img
              src={coverUrl}
              alt={comic.title}
              className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
              draggable={false}
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div className="relative flex h-full w-full flex-col items-center justify-center gap-2 overflow-hidden bg-[linear-gradient(145deg,#272a3a,#151621)] text-muted-foreground">
              <div className="absolute -right-8 -top-8 h-24 w-24 rounded-full border-[14px] border-primary/10" />
              <BookOpen className="h-7 w-7 text-primary/70" />
              <span className="text-[10px] font-bold uppercase tracking-[0.16em]">暂无封面</span>
            </div>
          )}
          {progress > 0 && progress < 100 && (
            <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/50">
              <div className="h-full bg-[var(--mint)] shadow-[0_0_10px_var(--mint)]" style={{ width: `${progress}%` }} />
            </div>
          )}
          {isDone && (
            <div className="absolute right-2 top-2 rounded-[4px] border border-white/20 bg-black/55 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white backdrop-blur-sm">
              Complete
            </div>
          )}
          {!comic.isAvailable && (
            <div className="absolute inset-x-2 top-2 flex items-center justify-center gap-1 rounded-[4px] bg-destructive/90 px-1.5 py-1 text-[10px] font-bold uppercase tracking-wide text-destructive-foreground shadow-lg">
              <AlertTriangle className="h-3.5 w-3.5" />
              Unavailable
            </div>
          )}
        </div>
        <div className="min-w-0 pr-12">
          <p className="truncate text-[13px] font-bold leading-tight text-card-foreground" title={comic.title}>
            {comic.title}
          </p>
          <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{comic.pageCount} 页</p>
          {comic.tags.length > 0 && (
            <p className="mt-1 truncate text-[10px] font-semibold text-[var(--mint)]" title={comic.tags.join(", ")}>
              {comic.tags.join(" | ")}
            </p>
          )}
        </div>
        {!comic.isAvailable && comic.availabilityError && (
          <p className="truncate text-[10px] text-destructive" title={comic.availabilityError}>
            {comic.availabilityError}
          </p>
        )}
      </button>
      {!selectMode && (
        <div className="absolute bottom-2 right-2 flex opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
        <button
          type="button"
          className="rounded-[5px] p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
          onClick={() => onToggleFavorite(comic.id, !comic.isFavorite)}
          title={comic.isFavorite ? "Remove favorite" : "Add favorite"}
          aria-label={comic.isFavorite ? `Remove ${comic.title} from favorites` : `Add ${comic.title} to favorites`}
        >
          <Heart className={`h-4 w-4 ${comic.isFavorite ? "fill-primary text-primary" : ""}`} />
        </button>
        <button
          type="button"
          className="rounded-[5px] p-1.5 text-muted-foreground hover:bg-secondary hover:text-destructive"
          onClick={() => onRemove(comic.id)}
          title="Remove"
          aria-label={`Remove ${comic.title} from library`}
        >
          <Trash2 className="h-4 w-4" />
        </button>
        </div>
      )}
    </div>
  );
}
