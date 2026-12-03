import { ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";

interface ProgressBarProps {
  current: number; total: number; onSeek: (page: number) => void; disabled?: boolean;
  onPrev: () => void; onNext: () => void; onMode: () => void;
  onZoomIn: () => void; onZoomOut: () => void; mode: string; zoom: number; canNext:boolean;
}
export function ProgressBar({current,total,onSeek,disabled,onPrev,onNext,onMode,onZoomIn,onZoomOut,mode,zoom,canNext}:ProgressBarProps) {
  return (
    <div role="toolbar" aria-label="阅读工具" className="cat-reader-glass">
      <div className="cat-reader-actions">
        <button aria-label="上一页" onClick={onPrev} disabled={disabled || current === 0}><ChevronLeft /></button>
        <div className="cat-reader-seek">
          <input type="range" aria-label="阅读进度" min={1} max={Math.max(2,total)} step={1}
            value={current + 1} disabled={disabled || total < 2}
            onChange={event => onSeek(Math.min(total - 1, Number(event.target.value) - 1))} />
          <span className="cat-page-count">{current+1} / {total}</span>
        </div>
        <button aria-label="下一页" onClick={onNext} disabled={disabled || !canNext}><ChevronRight /></button>
        <button onClick={onMode} aria-label="切换阅读模式">{mode==="webtoon" ? "条漫" : mode==="double" ? "双页" : "单页"}</button>
        <button onClick={onZoomOut} aria-label="缩小"><Minus /></button>
        <span className="cat-zoom-count">{Math.round(zoom*100)}%</span>
        <button onClick={onZoomIn} aria-label="放大"><Plus /></button>
      </div>
    </div>
  );
}
