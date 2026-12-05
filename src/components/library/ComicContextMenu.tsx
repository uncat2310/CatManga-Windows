import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  FolderOpen,
  Heart,
  Info,
  RotateCcw,
  Trash2,
} from "lucide-react";
import type { Comic } from "../../types";

interface ComicContextMenuProps {
  state: { comic: Comic; x: number; y: number } | null;
  onClose: () => void;
  onOpen: (comic: Comic) => void;
  onEdit: (comic: Comic) => void;
  onToggleFavorite: (comic: Comic) => void;
  onSetReadState: (comic: Comic, state: "unread" | "finished") => void;
  onReveal: (comic: Comic) => void;
  onRemove: (comic: Comic) => void;
}

export function ComicContextMenu({
  state,
  onClose,
  onOpen,
  onEdit,
  onToggleFavorite,
  onSetReadState,
  onReveal,
  onRemove,
}: ComicContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!state) {
      setPos(null);
      return;
    }
    const menu = menuRef.current;
    const width = menu?.offsetWidth || 210;
    const height = menu?.offsetHeight || 260;
    const margin = 10;
    const left = Math.max(margin, Math.min(state.x, window.innerWidth - width - margin));
    const top = Math.max(margin, Math.min(state.y, window.innerHeight - height - margin));
    setPos({ left, top });
  }, [state]);

  useEffect(() => {
    if (!state) return;
    menuRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();

    const handlePointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      const items = Array.from(
        menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []
      );
      if (items.length === 0) return;
      const activeIdx = items.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === "ArrowDown") {
        event.preventDefault();
        items[(activeIdx + 1) % items.length]?.focus();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        items[(activeIdx - 1 + items.length) % items.length]?.focus();
      } else if (event.key === "Home") {
        event.preventDefault();
        items[0]?.focus();
      } else if (event.key === "End") {
        event.preventDefault();
        items[items.length - 1]?.focus();
      }
    };
    const handleDismiss = () => onClose();

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleDismiss);
    window.addEventListener("scroll", handleDismiss, true);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleDismiss);
      window.removeEventListener("scroll", handleDismiss, true);
    };
  }, [onClose, state]);

  if (!state) return null;

  const { comic } = state;
  const isFinished =
    Boolean(comic.lastReadAt) && comic.pageCount > 0 && comic.currentPage >= comic.pageCount - 1;

  const run = (fn: () => void) => {
    onClose();
    fn();
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`${comic.title} 的操作菜单`}
      className="cm-context-menu"
      style={{
        left: pos ? `${pos.left}px` : `${state.x}px`,
        top: pos ? `${pos.top}px` : `${state.y}px`,
      }}
    >
      <button
        type="button"
        role="menuitem"
        className="cm-context-item"
        disabled={!comic.isAvailable}
        onClick={() => run(() => onOpen(comic))}
      >
        <BookOpen className="h-4 w-4" aria-hidden="true" />
        <span>{comic.lastReadAt ? "继续阅读" : "开始阅读"}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="cm-context-item"
        onClick={() => run(() => onEdit(comic))}
      >
        <Info className="h-4 w-4" aria-hidden="true" />
        <span>详情与编辑</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="cm-context-item"
        onClick={() => run(() => onToggleFavorite(comic))}
      >
        <Heart
          className={`h-4 w-4 ${comic.isFavorite ? "cm-heart-filled" : ""}`}
          aria-hidden="true"
        />
        <span>{comic.isFavorite ? "取消喜欢" : "加入喜欢"}</span>
      </button>
      <div className="cm-context-sep" role="separator" />
      {isFinished ? (
        <button
          type="button"
          role="menuitem"
          className="cm-context-item"
          onClick={() => run(() => onSetReadState(comic, "unread"))}
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          <span>标记为未读</span>
        </button>
      ) : (
        <button
          type="button"
          role="menuitem"
          className="cm-context-item"
          onClick={() => run(() => onSetReadState(comic, "finished"))}
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          <span>标记为已读完</span>
        </button>
      )}
      <button
        type="button"
        role="menuitem"
        className="cm-context-item"
        onClick={() => run(() => onReveal(comic))}
      >
        <FolderOpen className="h-4 w-4" aria-hidden="true" />
        <span>在资源管理器中显示</span>
      </button>
      <div className="cm-context-sep" role="separator" />
      <button
        type="button"
        role="menuitem"
        className="cm-context-item"
        data-danger="true"
        onClick={() => run(() => onRemove(comic))}
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
        <span>从书架移除</span>
      </button>
    </div>
  );
}
