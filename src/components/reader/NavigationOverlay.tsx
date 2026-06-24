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
    >
      <div className="pointer-events-auto flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent px-4 py-3">
        <div className="text-sm font-medium text-white">
          {currentPage + 1} / {totalPages}
        </div>
        <div className="flex items-center gap-2">
          <button
            className="rounded p-1.5 text-white hover:bg-white/20"
            onClick={onToggleFullscreen}
            title={fullscreen ? "Exit fullscreen" : "Fullscreen"}
          >
            {fullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
          </button>
          <button
            className="rounded p-1.5 text-white hover:bg-white/20"
            onClick={onClose}
            title="Close reader"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="flex flex-1">
        <button
          className="pointer-events-auto flex w-1/4 items-center justify-start pl-4 opacity-0 hover:opacity-100"
          onClick={onPrev}
        >
          <ChevronLeft className="h-10 w-10 text-white drop-shadow" />
        </button>
        <div className="flex-1" />
        <button
          className="pointer-events-auto flex w-1/4 items-center justify-end pr-4 opacity-0 hover:opacity-100"
          onClick={onNext}
        >
          <ChevronRight className="h-10 w-10 text-white drop-shadow" />
        </button>
      </div>

      <div className="pointer-events-auto h-10" />
    </div>
  );
}
