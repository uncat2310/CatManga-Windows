import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  GalleryHorizontalEnd,
  Maximize2,
  Minus,
  Palette,
  Plus,
  ArrowLeftRight,
} from "lucide-react";

interface ProgressBarProps {
  current: number;
  total: number;
  onSeek: (page: number) => void;
  disabled?: boolean;
  onPrev: () => void;
  onNext: () => void;
  onMode: () => void;
  onDirection: () => void;
  onSpreadOffset: () => void;
  onFitMode: () => void;
  onBackground: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onToggleThumbnails: () => void;
  mode: "single" | "double" | "webtoon";
  direction: "ltr" | "rtl";
  spreadOffset: boolean;
  fitMode: "fitPage" | "fitWidth" | "fitHeight" | "original";
  background: "black" | "dark" | "white";
  zoom: number;
  canNext: boolean;
  thumbnailsOpen: boolean;
}

const FIT_LABELS: Record<ProgressBarProps["fitMode"], string> = {
  fitPage: "整页",
  fitWidth: "适宽",
  fitHeight: "适高",
  original: "原图",
};

const BG_LABELS: Record<ProgressBarProps["background"], string> = {
  black: "纯黑",
  dark: "深灰",
  white: "纯白",
};

export function ProgressBar({
  current,
  total,
  onSeek,
  disabled,
  onPrev,
  onNext,
  onMode,
  onDirection,
  onSpreadOffset,
  onFitMode,
  onBackground,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onToggleThumbnails,
  mode,
  direction,
  spreadOffset,
  fitMode,
  background,
  zoom,
  canNext,
  thumbnailsOpen,
}: ProgressBarProps) {
  const [editingPage, setEditingPage] = useState(false);
  const [pageDraft, setPageDraft] = useState(String(current + 1));
  const pageInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!editingPage) {
      setPageDraft(String(current + 1));
    }
  }, [current, editingPage]);

  useEffect(() => {
    if (editingPage) {
      pageInputRef.current?.focus();
      pageInputRef.current?.select();
    }
  }, [editingPage]);

  const commitPageJump = () => {
    setEditingPage(false);
    const parsed = Number.parseInt(pageDraft, 10);
    if (!Number.isFinite(parsed) || total <= 0) {
      setPageDraft(String(current + 1));
      return;
    }
    const clamped = Math.max(1, Math.min(total, parsed));
    onSeek(clamped - 1);
  };

  return (
    <div role="toolbar" aria-label="阅读工具" className="cat-reader-glass">
      <div className="cat-reader-actions">
        <div role="group" aria-label="翻页与进度" className="cat-reader-seek">
          <button
            type="button"
            aria-label="上一页"
            title="上一页"
            onClick={onPrev}
            disabled={disabled || current === 0}
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <input
            type="range"
            aria-label="阅读进度"
            min={1}
            max={Math.max(2, total)}
            step={1}
            value={current + 1}
            disabled={disabled || total < 2}
            onChange={(event) =>
              onSeek(Math.min(total - 1, Number(event.target.value) - 1))
            }
          />
          {editingPage ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                commitPageJump();
              }}
            >
              <input
                ref={pageInputRef}
                type="number"
                min={1}
                max={Math.max(1, total)}
                value={pageDraft}
                onChange={(event) => setPageDraft(event.target.value)}
                onBlur={commitPageJump}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.stopPropagation();
                    setEditingPage(false);
                    setPageDraft(String(current + 1));
                  }
                }}
                aria-label="跳转到指定页码"
                className="cat-page-jump-input"
              />
            </form>
          ) : (
            <button
              type="button"
              className="cat-page-jump-btn cat-page-count"
              onClick={() => setEditingPage(true)}
              disabled={disabled || total < 2}
              title="点击输入页码快速跳转"
              aria-label={`当前第 ${current + 1} 页，共 ${total} 页，点击输入页码跳转`}
            >
              {current + 1} / {total}
            </button>
          )}
          <button
            type="button"
            aria-label="下一页"
            title="下一页"
            onClick={onNext}
            disabled={disabled || !canNext}
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </div>

        <span className="cat-reader-sep" role="separator" aria-orientation="vertical" />

        <div role="group" aria-label="排版与显示" className="cat-reader-group">
          <button
            type="button"
            onClick={onMode}
            title="切换阅读模式（D）"
            aria-label="切换阅读模式"
          >
            {mode === "webtoon" ? "条漫" : mode === "double" ? "双页" : "单页"}
          </button>
          {mode === "double" && (
            <button
              type="button"
              onClick={onSpreadOffset}
              aria-pressed={spreadOffset}
              title={spreadOffset ? "跨页已偏移（0-1 配对，点击恢复封面单页，Shift+D）" : "双页跨页偏移（修正跨页错位，Shift+D）"}
              aria-label="双页跨页偏移"
            >
              <Columns2 aria-hidden="true" />
              <span>错位</span>
            </button>
          )}
          {mode !== "webtoon" && (
            <button
              type="button"
              onClick={onDirection}
              title={`切换翻页方向（当前：${direction === "rtl" ? "从右到左" : "从左到右"}，M）`}
              aria-label="切换翻页方向"
            >
              <ArrowLeftRight aria-hidden="true" />
              <span>{direction === "rtl" ? "日漫" : "左→右"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onFitMode}
            title="切换适应方式（0 整页 / 1 适宽 / 2 适高）"
            aria-label="切换适应方式"
          >
            <Maximize2 aria-hidden="true" />
            <span>{FIT_LABELS[fitMode]}</span>
          </button>
          <button
            type="button"
            onClick={onBackground}
            title={`切换阅读背景（当前：${BG_LABELS[background]}）`}
            aria-label="切换阅读背景"
          >
            <Palette aria-hidden="true" />
            <span>{BG_LABELS[background]}</span>
          </button>
        </div>

        <span className="cat-reader-sep" role="separator" aria-orientation="vertical" />

        <div role="group" aria-label="缩放控制" className="cat-reader-group">
          <button type="button" onClick={onZoomOut} title="缩小（-）" aria-label="缩小">
            <Minus aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onResetZoom}
            className="cat-zoom-count"
            title="重置为 100%"
            aria-label={`当前缩放 ${Math.round(zoom * 100)}%，点击重置`}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" onClick={onZoomIn} title="放大（+）" aria-label="放大">
            <Plus aria-hidden="true" />
          </button>
        </div>

        <span className="cat-reader-sep" role="separator" aria-orientation="vertical" />

        <div role="group" aria-label="页面导航" className="cat-reader-group">
          <button
            type="button"
            onClick={onToggleThumbnails}
            aria-pressed={thumbnailsOpen}
            title="页面缩略图浏览（T）"
            aria-label="页面缩略图"
          >
            <GalleryHorizontalEnd aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
