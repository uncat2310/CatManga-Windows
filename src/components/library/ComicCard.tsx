import { AlertTriangle, BookOpen, Heart, MoreHorizontal, Trash2 } from "lucide-react";
import type { Comic } from "../../types";
import { getThumbnail } from "../../services/reader";
import { getCachedThumbUrl } from "../../lib/imageCache";
import { memo, useEffect, useRef, useState } from "react";

interface ComicCardProps {
  comic: Comic;
  thumbnailSize: number;
  selectMode?: boolean;
  selected?: boolean;
  onClick: (id: number) => void;
  onToggleSelect?: (id: number) => void;
  onToggleFavorite: (id: number, favorite: boolean) => void;
  onRemove: (id: number) => void;
  onOpenMenu?: (comic: Comic, x: number, y: number) => void;
}

export const ComicCard = memo(function ComicCard({
  comic,
  thumbnailSize,
  selectMode = false,
  selected = false,
  onClick,
  onToggleSelect,
  onToggleFavorite,
  onRemove,
  onOpenMenu,
}: ComicCardProps) {
  const initialCover = getCachedThumbUrl(comic.id, thumbnailSize);
  const [coverUrl, setCoverUrl] = useState<string | null>(initialCover);
  const [coverStatus, setCoverStatus] = useState<"loading" | "ready" | "empty">(
    initialCover ? "ready" : "loading"
  );
  const [shouldLoadCover, setShouldLoadCover] = useState(Boolean(initialCover));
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
    const cached = getCachedThumbUrl(comic.id, thumbnailSize);
    if (cached) {
      setCoverUrl(cached);
      setCoverStatus("ready");
      return;
    }
    let cancelled = false;
    setCoverStatus("loading");
    getThumbnail(comic.id, thumbnailSize)
      .then((url) => {
        if (!cancelled) {
          setCoverUrl(url);
          setCoverStatus(url ? "ready" : "empty");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCoverUrl(null);
          setCoverStatus("empty");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [comic.id, shouldLoadCover, thumbnailSize]);

  const hasStarted = Boolean(comic.lastReadAt);
  const progress =
    hasStarted && comic.pageCount > 0
      ? Math.min(100, ((comic.currentPage + 1) / comic.pageCount) * 100)
      : 0;
  const isDone =
    hasStarted && comic.pageCount > 0 && comic.currentPage >= comic.pageCount - 1;

  const formatLabel = comic.format === "folder" ? "目录" : comic.format.toUpperCase();
  const pageSubtitle =
    hasStarted && !isDone && comic.pageCount > 0
      ? `${Math.min(comic.pageCount, comic.currentPage + 1)} / ${comic.pageCount} 页`
      : `${comic.pageCount} 页`;

  return (
    <div
      className={`cat-cover-card group relative flex flex-col gap-2 ${
        selected ? "rounded-xl ring-2 ring-primary ring-offset-2 ring-offset-background" : ""
      }`}
      style={{ contentVisibility: "auto", containIntrinsicSize: "300px" }}
      onContextMenu={(event) => {
        if (!onOpenMenu || selectMode) return;
        event.preventDefault();
        onOpenMenu(comic, event.clientX, event.clientY);
      }}
    >
      {selectMode && (
        <label className="absolute left-2.5 top-2.5 z-10 flex h-5 w-5 cursor-pointer items-center justify-center rounded bg-background/90 shadow">
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggleSelect?.(comic.id)}
            aria-label={`选择 ${comic.title}`}
            className="h-4 w-4 accent-primary"
          />
        </label>
      )}

      <button
        type="button"
        className={`flex min-w-0 flex-col gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl ${
          comic.isAvailable ? "" : "opacity-70"
        }`}
        onClick={comic.isAvailable || selectMode ? () => onClick(comic.id) : undefined}
        aria-label={comic.isAvailable ? `打开 ${comic.title}` : `${comic.title} 不可用`}
        aria-disabled={!comic.isAvailable}
      >
        <div
          ref={coverRef}
          className="cat-cover-frame relative aspect-[2/3] overflow-hidden rounded-xl bg-muted"
        >
          {coverStatus === "ready" && coverUrl ? (
            <img
              src={coverUrl}
              alt={comic.title}
              className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
              draggable={false}
              loading="lazy"
              decoding="async"
            />
          ) : coverStatus === "loading" ? (
            <div className="cm-skeleton h-full w-full" aria-hidden="true" />
          ) : (
            <div className="relative flex h-full w-full flex-col items-center justify-center gap-2 overflow-hidden bg-muted text-muted-foreground">
              <BookOpen className="h-7 w-7 opacity-65" aria-hidden="true" />
              <span className="text-[11px] font-medium">暂无封面</span>
            </div>
          )}

          {!selectMode && comic.isAvailable && (
            <span className="absolute left-2 top-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-white/90 backdrop-blur-sm">
              {formatLabel}
            </span>
          )}

          {comic.isFavorite && comic.isAvailable && (
            <span
              className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 backdrop-blur-sm"
              aria-hidden="true"
            >
              <Heart className="cm-heart-filled h-3.5 w-3.5" />
            </span>
          )}

          {isDone && comic.isAvailable && (
            <div className="absolute bottom-2 left-2 rounded-md border border-white/15 bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
              已读完
            </div>
          )}

          {progress > 0 && progress < 100 && (
            <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/45">
              <div
                className="h-full bg-white/90"
                style={{ width: `${progress}%` }}
              />
            </div>
          )}

          {!comic.isAvailable && (
            <div className="absolute inset-x-2 top-2 flex items-center justify-center gap-1 rounded-md bg-destructive/90 px-1.5 py-1 text-[10px] font-bold text-destructive-foreground shadow">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              不可用
            </div>
          )}
        </div>

        <div className="min-w-0 pr-1">
          <p className="cat-cover-title text-card-foreground" title={comic.title}>
            {comic.title}
          </p>
          <p className="mt-0.5 truncate text-[11px] font-medium tabular-nums text-muted-foreground">
            {pageSubtitle}
            {comic.author ? ` · ${comic.author}` : ""}
          </p>
          {comic.tags.length > 0 && (
            <p
              className="mt-0.5 truncate text-[11px] font-medium text-muted-foreground"
              title={comic.tags.join(" / ")}
            >
              {comic.tags.map((t) => `#${t}`).join(" ")}
            </p>
          )}
        </div>

        {!comic.isAvailable && comic.availabilityError && (
          <p className="truncate text-[11px] text-destructive" title={comic.availabilityError}>
            {comic.availabilityError}
          </p>
        )}
      </button>

      {!selectMode && (
        <div className="cat-card-actions absolute bottom-0 right-0 flex items-center gap-0.5 rounded-lg border border-border bg-background/95 p-0.5 shadow-sm backdrop-blur-sm">
          <button
            type="button"
            className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
            onClick={() => onToggleFavorite(comic.id, !comic.isFavorite)}
            title={comic.isFavorite ? "取消喜欢" : "加入喜欢"}
            aria-label={comic.isFavorite ? `取消喜欢 ${comic.title}` : `喜欢 ${comic.title}`}
          >
            <Heart className={`h-3.5 w-3.5 ${comic.isFavorite ? "cm-heart-filled" : ""}`} />
          </button>
          {onOpenMenu && (
            <button
              type="button"
              className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect();
                onOpenMenu(comic, rect.left, rect.bottom + 4);
              }}
              title="更多操作"
              aria-label={`${comic.title} 的更多操作`}
              aria-haspopup="menu"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-destructive"
            onClick={() => onRemove(comic.id)}
            title="从书架移除"
            aria-label={`从书架移除 ${comic.title}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
});
