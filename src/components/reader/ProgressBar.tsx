import { Glass, Slider, Button } from "glisse";
import { ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";

interface ProgressBarProps {
  current: number; total: number; onSeek: (page: number) => void; disabled?: boolean;
  onPrev: () => void; onNext: () => void; onMode: () => void;
  onZoomIn: () => void; onZoomOut: () => void; mode: string; zoom: number; canNext:boolean;
}
export function ProgressBar({current,total,onSeek,disabled,onPrev,onNext,onMode,onZoomIn,onZoomOut,mode,zoom,canNext}:ProgressBarProps) {
  return <Glass data-testid="glisse-reader-toolbar" variant="clear" className="cat-reader-glass">
    <div className="cat-reader-actions">
      <Button icon={<ChevronLeft/>} aria-label="上一页" onClick={onPrev} disabled={disabled||current===0}/>
      <div className="cat-reader-seek">
        <Slider aria-label="阅读进度" min={1} max={Math.max(2,total)} step={1} value={current+1} disabled={disabled||total<2} onValueChange={(v)=>onSeek(Math.min(total-1,v-1))}/>
        <span className="cat-page-count">{current+1} / {total}</span>
      </div>
      <Button icon={<ChevronRight/>} aria-label="下一页" onClick={onNext} disabled={disabled||!canNext}/>
      <Button onClick={onMode} aria-label="切换阅读模式">{mode==="webtoon"?"条漫":mode==="double"?"双页":"单页"}</Button>
      <Button icon={<Minus/>} onClick={onZoomOut} aria-label="缩小"/>
      <span className="cat-zoom-count">{Math.round(zoom*100)}%</span>
      <Button icon={<Plus/>} onClick={onZoomIn} aria-label="放大"/>
    </div>
  </Glass>;
}
