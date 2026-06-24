import { Heart, Trash2 } from "lucide-react";
import type { Comic } from "../../types";
import { getThumbnail } from "../../services/reader";
import { useEffect, useState } from "react";

interface ComicCardProps {
  comic: Comic;
  onClick: () => void;
  onToggleFavorite: (id: number, favorite: boolean) => void;
  onRemove: (id: number) => void;
}

export function ComicCard({ comic, onClick, onToggleFavorite, onRemove }: ComicCardProps) {
  const [coverUrl, setCoverUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setCoverUrl(null);
    getThumbnail(comic.id)
      .then((url) => {
        if (!cancelled) setCoverUrl(url);
      })
      .catch(() => {
        if (!cancelled) setCoverUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [comic.id]);

  const hasStarted = Boolean(comic.lastReadAt);
  const progress = hasStarted && comic.pageCount > 0
    ? Math.min(100, ((comic.currentPage + 1) / comic.pageCount) * 100)
    : 0;
  const isDone = hasStarted && comic.pageCount > 0 && comic.currentPage >= comic.pageCount - 1;

  return (
    <div
      className="group relative flex flex-col gap-2 rounded-lg bg-card p-2 transition-colors hover:bg-accent cursor-pointer"
      onClick={onClick}
    >
      <div className="relative aspect-[2/3] overflow-hidden rounded-md bg-muted">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={comic.title}
            className="h-full w-full object-cover"
            draggable={false}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground text-sm">
            No Cover
          </div>
        )}
        {progress > 0 && progress < 100 && (
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/50">
            <div
              className="h-full bg-primary"
              style={{ width: `${progress}%` }}
            />
          </div>
        )}
        {isDone && (
          <div className="absolute right-2 top-2 rounded bg-primary px-1.5 py-0.5 text-xs font-medium text-primary-foreground">
            Done
          </div>
        )}
      </div>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-card-foreground" title={comic.title}>
            {comic.title}
          </p>
          <p className="text-xs text-muted-foreground">
            {comic.pageCount} pages
          </p>
        </div>
        <div className="flex opacity-0 transition-opacity group-hover:opacity-100" onClick={(e) => e.stopPropagation()}>
          <button
            className="rounded p-1 hover:bg-secondary"
            onClick={() => onToggleFavorite(comic.id, !comic.isFavorite)}
            title={comic.isFavorite ? "Remove favorite" : "Add favorite"}
          >
            <Heart className={`h-4 w-4 ${comic.isFavorite ? "fill-red-500 text-red-500" : ""}`} />
          </button>
          <button
            className="rounded p-1 hover:bg-secondary"
            onClick={() => onRemove(comic.id)}
            title="Remove"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
