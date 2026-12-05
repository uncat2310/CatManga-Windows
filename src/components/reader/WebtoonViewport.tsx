import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type UIEvent,
} from "react";
import { PageRenderer } from "./PageRenderer";
import { estimate, findOffsetIndex, pageOffsets, visibleSpan } from "../../lib/readerMath";

export interface WebtoonViewportHandle {
  scrollToPage: (page: number, behavior?: ScrollBehavior) => void;
}

interface WebtoonViewportProps {
  comicId: number;
  pageCount: number;
  fitMode: "fitPage" | "fitWidth" | "fitHeight" | "original";
  zoom: number;
  onPageChange: (page: number) => void;
  onInteraction: () => void;
}


export const WebtoonViewport = forwardRef<WebtoonViewportHandle, WebtoonViewportProps>(
  function WebtoonViewport(
    { comicId, pageCount, fitMode, zoom, onPageChange, onInteraction },
    forwardedRef
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const [viewport, setViewport] = useState({ height: 0, scrollTop: 0 });
    const [measuredHeights, setMeasuredHeights] = useState<Map<number, number>>(() => new Map());

    const offsets = useMemo(() => pageOffsets(pageCount, measuredHeights), [measuredHeights, pageCount]);
    const {first,last,totalHeight} = visibleSpan(offsets,viewport.scrollTop,viewport.height);

    useImperativeHandle(
      forwardedRef,
      () => ({
        scrollToPage(page, behavior = "auto") {
          const container = containerRef.current;
          if (!container || pageCount === 0) return;
          const clamped = Math.max(0, Math.min(page, pageCount - 1));
          container.scrollTo({ top: offsets[clamped], behavior });
        },
      }),
      [offsets, pageCount]
    );

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const updateViewport = () => {
        setViewport({ height: container.clientHeight, scrollTop: container.scrollTop });
      };
      updateViewport();

      if (typeof ResizeObserver === "undefined") return;
      const resizeObserver = new ResizeObserver(updateViewport);
      resizeObserver.observe(container);
      return () => resizeObserver.disconnect();
    }, []);

    useEffect(() => {
      const container = containerRef.current;
      if (!container || typeof ResizeObserver === "undefined") return;

      const resizeObserver = new ResizeObserver((entries) => {
        const updates = entries
          .map((entry) => {
            const page = Number((entry.target as HTMLElement).dataset.pageIndex);
            // Measure the wrapper's border box so the vertical padding used for page separation
            // is included in the offset table.
            const height = (entry.target as HTMLElement).getBoundingClientRect().height;
            return Number.isFinite(page) ? ([page, height] as const) : null;
          })
          .filter((entry): entry is readonly [number, number] => entry !== null);
        if (updates.length === 0) return;

        setMeasuredHeights((previous) => {
          const next = new Map(previous);
          let changed = false;
          for (const [page, height] of updates) {
            if (Math.abs((next.get(page) ?? 0) - height) > 1) {
              next.set(page, height);
              changed = true;
            }
          }
          return changed ? next : previous;
        });
      });

      container
        .querySelectorAll<HTMLElement>("[data-page-index]")
        .forEach((element) => resizeObserver.observe(element));
      return () => resizeObserver.disconnect();
    }, [first, last]);

    const handleScroll = (event: UIEvent<HTMLDivElement>) => {
      const container = event.currentTarget;
      setViewport({ height: container.clientHeight, scrollTop: container.scrollTop });
      onInteraction();
      if (pageCount > 1) {
        const anchor = container.scrollTop + container.clientHeight * 0.35;
        onPageChange(findOffsetIndex(offsets, anchor));
      }
    };

    return (
      <div
        ref={containerRef}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto"
        onScroll={handleScroll}
      >
        <div style={{ height: offsets[first], flexShrink: 0 }} aria-hidden="true" />
        {Array.from({ length: Math.max(0, last - first) }, (_, offset) => {
          const pageIndex = first + offset;
          const measuredHeight = measuredHeights.get(pageIndex);
          return (
            <div
              key={pageIndex}
              className="flex w-full shrink-0 justify-center py-1"
              data-page-index={pageIndex}
              style={{ minHeight: measuredHeight ?? estimate }}
            >
              <PageRenderer
                comicId={comicId}
                pageIndex={pageIndex}
                fitMode={fitMode}
                zoom={zoom}
                webtoon
              />
            </div>
          );
        })}
        <div
          style={{ height: Math.max(0, totalHeight - offsets[last]), flexShrink: 0 }}
          aria-hidden="true"
        />
      </div>
    );
  }
);

