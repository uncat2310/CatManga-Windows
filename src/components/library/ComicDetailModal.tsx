import { useEffect, useState } from "react";
import { FolderOpen } from "lucide-react";
import type { Collection, Comic, Tag } from "../../types";
import { Action, Choice, NativeDialog } from "../ui/Controls";
import {
  getComicCollectionIds,
  moveComicsToCollection,
  revealComicInExplorer,
  setComicTags,
  updateComicMetadata,
} from "../../services/library";
import { formatError } from "../../lib/utils";

interface ComicDetailModalProps {
  comic: Comic | null;
  collections: Collection[];
  tags: Tag[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function ComicDetailModal({
  comic,
  collections,
  tags,
  onClose,
  onSaved,
}: ComicDetailModalProps) {
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [description, setDescription] = useState("");
  const [isManga, setIsManga] = useState(false);
  const [collectionValue, setCollectionValue] = useState("__none__");
  const [selectedTagIds, setSelectedTagIds] = useState<Set<number>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!comic) return;
    setTitle(comic.title);
    setAuthor(comic.author ?? "");
    setDescription(comic.description ?? "");
    setIsManga(comic.isManga);
    setError(null);

    const tagNameSet = new Set(comic.tags.map((name) => name.toLowerCase()));
    setSelectedTagIds(
      new Set(tags.filter((tag) => tagNameSet.has(tag.name.toLowerCase())).map((tag) => tag.id))
    );

    let cancelled = false;
    void getComicCollectionIds(comic.id)
      .then((ids) => {
        if (!cancelled) {
          setCollectionValue(ids.length > 0 ? String(ids[0]) : "__none__");
        }
      })
      .catch(() => {
        if (!cancelled) setCollectionValue("__none__");
      });

    return () => {
      cancelled = true;
    };
  }, [comic, tags]);

  if (!comic) return null;

  const toggleTag = (id: number) => {
    setSelectedTagIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle || saving) return;
    setSaving(true);
    setError(null);
    try {
      await updateComicMetadata({
        id: comic.id,
        title: trimmedTitle,
        author: author.trim() || null,
        description: description.trim() || null,
        isManga,
      });
      const collectionId = collectionValue === "__none__" ? null : Number(collectionValue);
      await moveComicsToCollection([comic.id], collectionId);
      await setComicTags(comic.id, [...selectedTagIds]);
      await onSaved();
      onClose();
    } catch (err) {
      setError(formatError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleReveal = async () => {
    setError(null);
    try {
      await revealComicInExplorer(comic.id);
    } catch (err) {
      setError(formatError(err));
    }
  };

  const progressText = comic.lastReadAt
    ? `第 ${Math.min(comic.pageCount, comic.currentPage + 1)} / ${comic.pageCount} 页`
    : `未读 · 共 ${comic.pageCount} 页`;

  return (
    <NativeDialog
      open={Boolean(comic)}
      onClose={onClose}
      title="漫画详情与编辑"
      titleId="comic-detail-title"
      footer={
        <>
          <Action onClick={onClose} disabled={saving}>
            取消
          </Action>
          <Action type="submit" form="comic-detail-form" tone="primary" disabled={saving || !title.trim()}>
            {saving ? "保存中…" : "保存修改"}
          </Action>
        </>
      }
    >
      <form id="comic-detail-form" className="grid gap-3.5" onSubmit={(e) => void handleSave(e)}>
        {error && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background/60 px-3 py-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-foreground">
              {comic.format === "folder" ? "图片目录" : comic.format}
            </span>
            <span>{progressText}</span>
          </div>
          <Action tone="quiet" onClick={() => void handleReveal()} title="在文件资源管理器中定位">
            <FolderOpen aria-hidden="true" />
            定位文件
          </Action>
        </div>

        <p className="truncate text-[11px] text-muted-foreground" title={comic.filePath}>
          路径：{comic.filePath}
        </p>

        <label className="cm-field">
          <span>书名</span>
          <input
            className="cm-input"
            required
            maxLength={240}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>

        <label className="cm-field">
          <span>作者</span>
          <input
            className="cm-input"
            maxLength={240}
            placeholder="可选"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
          />
        </label>

        <label className="cm-field">
          <span>简介 / 备注</span>
          <textarea
            className="cm-textarea"
            maxLength={4000}
            placeholder="可选，支持搜索"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>

        <div className="cm-field">
          <span>收藏夹</span>
          <Choice
            inline
            label="所属收藏夹"
            value={collectionValue}
            items={[
              { value: "__none__", label: "不加入任何收藏夹" },
              ...collections.map((col) => ({ value: String(col.id), label: col.name })),
            ]}
            onChange={setCollectionValue}
          />
        </div>

        {tags.length > 0 && (
          <div className="cm-field">
            <span>标签</span>
            <div className="flex flex-wrap gap-1.5">
              {tags.map((tag) => {
                const active = selectedTagIds.has(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleTag(tag.id)}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                      active
                        ? "border-primary bg-primary/15 text-foreground"
                        : "border-border bg-background/50 text-muted-foreground hover:bg-accent hover:text-foreground"
                    }`}
                  >
                    #{tag.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <label className="flex cursor-pointer items-center gap-2.5 pt-1 text-[13px]">
          <input
            type="checkbox"
            checked={isManga}
            onChange={(e) => setIsManga(e.target.checked)}
            className="h-4 w-4 rounded"
          />
          <span>日漫阅读方向（打开本书时默认从右到左翻页）</span>
        </label>
      </form>
    </NativeDialog>
  );
}
