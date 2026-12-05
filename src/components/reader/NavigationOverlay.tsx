import { ChevronLeft, ChevronRight, X, Maximize, Minimize, HelpCircle, ArrowLeft } from "lucide-react";
import { cn } from "../../lib/utils";

interface NavigationOverlayProps {
  visible: boolean;
  title: string;
  currentPage: number;
  totalPages: number;
  fullscreen: boolean;
  isWebtoon: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onToggleFullscreen: () => void;
  onOpenShortcuts: () => void;
}

export function NavigationOverlay({
  visible,
  title,
  currentPage,
  totalPages,
  fullscreen,
  isWebtoon,
  onPrev,
  onNext,
  onClose,
  onToggleFullscreen,
  onOpenShortcuts,
}: NavigationOverlayProps) {
  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-0 z-10 flex flex-col justify-between transition-opacity duration-200",
        visible ? "opacity-100" : "opacity-0"
      )}
      data-reader-chrome=""
      aria-hidden={!visible}
      inert={!visible}
    >
      <div className="pointer-events-auto flex items-center justify-between gap-4 bg-gradient-to-b from-black/80 via-black/40 to-transparent px-4 py-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-black/30 text-white/90 backdrop-blur-sm transition hover:bg-white/15 hover:text-white"
            onClick={onClose}
            title="返回书架（Esc）"
            aria-label="返回书架"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold text-white drop-shadow-sm" title={title}>
              {title}
            </h1>
            <p className="text-[11px] font-medium tabular-nums text-white/75">
              第 {currentPage + 1} / {totalPages} 页
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-black/30 text-white/85 backdrop-blur-sm transition hover:bg-white/15 hover:text-white"
            onClick={onOpenShortcuts}
            title="快捷键说明（?）"
            aria-label="快捷键说明"
          >
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-black/30 text-white/85 backdrop-blur-sm transition hover:bg-white/15 hover:text-white"
            onClick={onToggleFullscreen}
            title={fullscreen ? "退出全屏（F / Esc）" : "进入全屏（F）"}
            aria-label={fullscreen ? "退出全屏" : "进入全屏"}
          >
            {fullscreen ? (
              <Minimize className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Maximize className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-black/30 text-white/85 backdrop-blur-sm transition hover:bg-white/15 hover:text-white"
            onClick={onClose}
            title="关闭阅读器"
            aria-label="关闭阅读器"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {!isWebtoon && (
        <div className="flex flex-1 items-stretch">
          <button
            type="button"
            className="cat-edge-nav pointer-events-auto flex w-1/5 max-w-[160px] items-center justify-start pl-4 opacity-0 transition-opacity hover:opacity-100 focus-visible:opacity-100"
            onClick={onPrev}
            aria-label="向左翻页"
          >
            <span className="cat-edge-nav-pill">
              <ChevronLeft className="h-6 w-6" aria-hidden="true" />
            </span>
          </button>
          <div className="flex-1" />
          <button
            type="button"
            className="cat-edge-nav pointer-events-auto flex w-1/5 max-w-[160px] items-center justify-end pr-4 opacity-0 transition-opacity hover:opacity-100 focus-visible:opacity-100"
            onClick={onNext}
            aria-label="向右翻页"
          >
            <span className="cat-edge-nav-pill">
              <ChevronRight className="h-6 w-6" aria-hidden="true" />
            </span>
          </button>
        </div>
      )}

      <div className="h-14" />
    </div>
  );
}
