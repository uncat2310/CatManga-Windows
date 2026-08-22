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

const ESTIMATED_PAGE_HEIGHT = 720;
const OVERSCAN_PX = ESTIMATED_PAGE_HEIGHT * 2;

export const WebtoonViewport = forwardRef<WebtoonViewportHandle, WebtoonViewportProps>(
  function WebtoonViewport(
    { comicId, pageCount, fitMode, zoom, onPageChange, onInteraction },
    forwardedRef
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const [viewport, setViewport] = useState({ height: 0, scrollTop: 0 });
    const [measuredHeights, setMeasuredHeights] = useState<Map<number, number>>(() => new Map());

    const layout = useMemo(() => {
      const offsets = new Array<number>(pageCount + 1);
      offsets[0] = 0;
      for (let index = 0; index < pageCount; index += 1) {
        offsets[index + 1] = offsets[index] + (measuredHeights.get(index) ?? ESTIMATED_PAGE_HEIGHT);
      }

      const first = findOffsetIndex(
        offsets,
        Math.max(0, viewport.scrollTop - OVERSCAN_PX)
      );
      const last = Math.min(
        pageCount,
        findOffsetIndex(offsets, viewport.scrollTop + viewport.height + OVERSCAN_PX) + 1
      );

      return { offsets, first, last, totalHeight: offsets[pageCount] };
    }, [measuredHeights, pageCount, viewport.height, viewport.scrollTop]);

    useImperativeHandle(
      forwardedRef,
      () => ({
        scrollToPage(page, behavior = "auto") {
          const container = containerRef.current;
          if (!container || pageCount === 0) return;
          const clamped = Math.max(0, Math.min(page, pageCount - 1));
          container.scrollTo({ top: layout.offsets[clamped], behavior });
        },
      }),
      [layout.offsets, pageCount]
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
    }, [layout.first, layout.last]);

    const handleScroll = (event: UIEvent<HTMLDivElement>) => {
      const container = event.currentTarget;
      setViewport({ height: container.clientHeight, scrollTop: container.scrollTop });
      onInteraction();
      if (pageCount > 1) {
        const anchor = container.scrollTop + container.clientHeight * 0.35;
        onPageChange(findOffsetIndex(layout.offsets, anchor));
      }
    };

    return (
      <div
        ref={containerRef}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto"
        onScroll={handleScroll}
      >
        <div style={{ height: layout.offsets[layout.first], flexShrink: 0 }} aria-hidden="true" />
        {Array.from({ length: Math.max(0, layout.last - layout.first) }, (_, offset) => {
          const pageIndex = layout.first + offset;
          const measuredHeight = measuredHeights.get(pageIndex);
          return (
            <div
              key={pageIndex}
              className="flex w-full shrink-0 justify-center py-1"
              data-page-index={pageIndex}
              style={{ minHeight: measuredHeight ?? ESTIMATED_PAGE_HEIGHT }}
            >
              <PageRenderer
                comicId={comicId}
                pageIndex={pageIndex}
                fitMode={fitMode}
                zoom={zoom}
              />
            </div>
          );
        })}
        <div
          style={{ height: Math.max(0, layout.totalHeight - layout.offsets[layout.last]), flexShrink: 0 }}
          aria-hidden="true"
        />
      </div>
    );
  }
);

function findOffsetIndex(offsets: number[], target: number) {
  let low = 0;
  let high = offsets.length - 1;
  let result = 0;

  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    if (offsets[middle] <= target) {
      result = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }

  return Math.min(result, Math.max(0, offsets.length - 2));
}
