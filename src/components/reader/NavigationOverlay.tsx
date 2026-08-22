import { ChevronLeft, ChevronRight, X, Maximize, Minimize } from "lucide-react";
import { cn } from "../../lib/utils";

interface NavigationOverlayProps {
  visible: boolean;
  currentPage: number;
  totalPages: number;
  fullscreen: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onToggleFullscreen: () => void;
}

export function NavigationOverlay({
  visible,
  currentPage,
  totalPages,
  fullscreen,
  onPrev,
  onNext,
  onClose,
  onToggleFullscreen,
}: NavigationOverlayProps) {
  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-0 flex flex-col justify-between transition-opacity duration-300",
        visible ? "opacity-100" : "opacity-0"
      )}
      aria-hidden={!visible}
      inert={!visible}
    >
      <div className="pointer-events-auto flex items-center justify-between bg-gradient-to-b from-[#090a12]/85 via-[#090a12]/45 to-transparent px-4 py-4">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-white/75">
          <span className="h-1.5 w-1.5 rounded-full bg-[#67d9d0] shadow-[0_0_10px_#67d9d0]" />
          <span>{currentPage + 1} / {totalPages}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            className="rounded-[6px] border border-white/10 bg-black/15 p-2 text-white/80 backdrop-blur-sm transition hover:bg-white/15 hover:text-white"
            onClick={onToggleFullscreen}
            title={fullscreen ? "Exit fullscreen" : "Fullscreen"}
            aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          >
            {fullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
          </button>
          <button
            className="rounded-[6px] border border-white/10 bg-black/15 p-2 text-white/80 backdrop-blur-sm transition hover:bg-white/15 hover:text-white"
            onClick={onClose}
            title="Close reader"
            aria-label="Close reader"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="flex flex-1">
        <button
          className="pointer-events-auto flex w-1/4 items-center justify-start pl-4 opacity-0 hover:opacity-100"
          onClick={onPrev}
          aria-label="Previous page"
        >
          <ChevronLeft className="h-10 w-10 text-white drop-shadow" />
        </button>
        <div className="flex-1" />
        <button
          className="pointer-events-auto flex w-1/4 items-center justify-end pr-4 opacity-0 hover:opacity-100"
          onClick={onNext}
          aria-label="Next page"
        >
          <ChevronRight className="h-10 w-10 text-white drop-shadow" />
        </button>
      </div>

      <div className="pointer-events-auto h-10" />
    </div>
  );
}
