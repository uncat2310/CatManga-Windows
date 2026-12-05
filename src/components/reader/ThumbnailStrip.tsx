import { useEffect, useRef, useState } from "react";
import { getPageThumbnail } from "../../services/reader";

interface ThumbnailStripProps {
  comicId: number;
  totalPages: number;
  currentPage: number;
  onSelect: (page: number) => void;
}

export function ThumbnailStrip({
  comicId,
  totalPages,
  currentPage,
  onSelect,
}: ThumbnailStripProps) {
  const stripRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const active = stripRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    active?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [currentPage]);

  return (
    <div
      ref={stripRef}
      className="cm-thumb-strip"
      role="region"
      aria-label="页面缩略图"
    >
      {Array.from({ length: totalPages }, (_, index) => (
        <ThumbnailItem
          key={index}
          comicId={comicId}
          pageIndex={index}
          active={index === currentPage}
          onSelect={() => onSelect(index)}
        />
      ))}
    </div>
  );
}

function ThumbnailItem({
  comicId,
  pageIndex,
  active,
  onSelect,
}: {
  comicId: number;
  pageIndex: number;
  active: boolean;
  onSelect: () => void;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [shouldLoad, setShouldLoad] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const element = buttonRef.current;
    if (!element || shouldLoad) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      { rootMargin: "240px" }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [shouldLoad]);

  useEffect(() => {
    if (!shouldLoad) return;
    let cancelled = false;
    getPageThumbnail(comicId, pageIndex, 160)
      .then((url) => {
        if (!cancelled) setSrc(url);
      })
      .catch(() => {
        if (!cancelled) setSrc(null);
      });
    return () => {
      cancelled = true;
    };
  }, [comicId, pageIndex, shouldLoad]);

  return (
    <button
      ref={buttonRef}
      type="button"
      className="cm-thumb-item"
      aria-current={active ? "page" : undefined}
      onClick={onSelect}
      title={`跳转到第 ${pageIndex + 1} 页`}
    >
      <div className="cm-thumb-box">
        {src ? (
          <img src={src} alt={`第 ${pageIndex + 1} 页缩略图`} loading="lazy" decoding="async" draggable={false} />
        ) : (
          <span>{pageIndex + 1}</span>
        )}
      </div>
      <span className="text-[11px] tabular-nums">{pageIndex + 1}</span>
    </button>
  );
}
