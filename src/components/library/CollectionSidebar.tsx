import { useEffect, useMemo, useState } from "react";
import {
  Library,
  Heart,
  Clock,
  BookOpen,
  CheckCircle,
  Plus,
  Pencil,
  Trash2,
} from "lucide-react";
import catMangaLogo from "../../assets/CatManga-Selected.png";
import { cn, formatError } from "../../lib/utils";
import type { Collection, ComicFilter, LibraryStats, Tag } from "../../types";
import {
  createCollection,
  createTag,
  deleteCollection,
  deleteTag,
  listCollections,
  listTags,
  renameCollection,
  renameTag,
} from "../../services/library";
import { confirm } from "@tauri-apps/plugin-dialog";

interface CollectionSidebarProps {
  filter: ComicFilter;
  onChange: (filter: ComicFilter) => void;
  stats?: LibraryStats | null;
  onTaxonomyChange?: (collections: Collection[], tags: Tag[]) => void;
}

const items: { status: NonNullable<ComicFilter["status"]>; label: string; icon: typeof Library }[] = [
  { status: "all", label: "全部漫画", icon: Library },
  { status: "reading", label: "继续阅读", icon: BookOpen },
  { status: "unread", label: "未读", icon: Clock },
  { status: "finished", label: "已读完", icon: CheckCircle },
  { status: "favorite", label: "喜欢", icon: Heart },
];

export function CollectionSidebar({
  filter,
  onChange,
  stats,
  onTaxonomyChange,
}: CollectionSidebarProps) {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [newCollectionName, setNewCollectionName] = useState("");
  const [newTagName, setNewTagName] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [tagCreateOpen, setTagCreateOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState("");
  const [editingTagId, setEditingTagId] = useState<number | null>(null);
  const [editingTagName, setEditingTagName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const collectionCounts = useMemo(() => {
    const map = new Map<number, number>();
    stats?.collections.forEach((item) => map.set(item.id, item.count));
    return map;
  }, [stats]);

  const tagCounts = useMemo(() => {
    const map = new Map<number, number>();
    stats?.tags.forEach((item) => map.set(item.id, item.count));
    return map;
  }, [stats]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listCollections(), listTags()])
      .then(([collectionResult, tagResult]) => {
        if (!cancelled) {
          setCollections(collectionResult);
          setTags(tagResult);
          onTaxonomyChange?.(collectionResult, tagResult);
        }
      })
      .catch((reason) => {
        if (!cancelled) setError(formatError(reason));
      });
    return () => {
      cancelled = true;
    };
  }, [onTaxonomyChange]);

  const addCollection = async () => {
    const name = newCollectionName.trim();
    if (!name || creating) return;
    setCreating(true);
    setError(null);
    try {
      const collection = await createCollection(name);
      const next = [...collections, collection].sort((a, b) => a.name.localeCompare(b.name));
      setCollections(next);
      onTaxonomyChange?.(next, tags);
      setNewCollectionName("");
      setCreateOpen(false);
    } catch (reason) {
      setError(formatError(reason));
    } finally {
      setCreating(false);
    }
  };

  const removeCollection = async (id: number, name: string) => {
    try {
      if (
        !(await confirm(`删除收藏夹「${name}」？不会移除其中的漫画。`, {
          title: "删除收藏夹",
          kind: "warning",
        }))
      ) {
        return;
      }
      await deleteCollection(id);
      const next = collections.filter((collection) => collection.id !== id);
      setCollections(next);
      onTaxonomyChange?.(next, tags);
      if (filter.collectionId === id) onChange({ ...filter, collectionId: undefined });
    } catch (reason) {
      setError(formatError(reason));
    }
  };

  const saveCollectionName = async (id: number) => {
    const name = editingName.trim();
    if (!name) return;
    try {
      await renameCollection(id, name);
      const next = collections
        .map((collection) => (collection.id === id ? { ...collection, name } : collection))
        .sort((a, b) => a.name.localeCompare(b.name));
      setCollections(next);
      onTaxonomyChange?.(next, tags);
      setEditingId(null);
    } catch (reason) {
      setError(formatError(reason));
    }
  };

  const addTag = async () => {
    const name = newTagName.trim();
    if (!name || creating) return;
    setCreating(true);
    setError(null);
    try {
      const tag = await createTag(name);
      const next = [...tags, tag].sort((a, b) => a.name.localeCompare(b.name));
      setTags(next);
      onTaxonomyChange?.(collections, next);
      setNewTagName("");
      setTagCreateOpen(false);
    } catch (reason) {
      setError(formatError(reason));
    } finally {
      setCreating(false);
    }
  };

  const saveTagName = async (id: number) => {
    const name = editingTagName.trim();
    if (!name) return;
    setError(null);
    try {
      await renameTag(id, name);
      const next = tags
        .map((tag) => (tag.id === id ? { ...tag, name } : tag))
        .sort((a, b) => a.name.localeCompare(b.name));
      setTags(next);
      onTaxonomyChange?.(collections, next);
      setEditingTagId(null);
    } catch (reason) {
      setError(formatError(reason));
    }
  };

  const removeTag = async (id: number, name: string) => {
    try {
      if (
        !(await confirm(`删除标签「#${name}」？将同时从已有漫画上移除此标签。`, {
          title: "删除标签",
          kind: "warning",
        }))
      ) {
        return;
      }
      await deleteTag(id);
      const next = tags.filter((tag) => tag.id !== id);
      setTags(next);
      onTaxonomyChange?.(collections, next);
      if (filter.tagId === id) onChange({ ...filter, tagId: undefined });
    } catch (reason) {
      setError(formatError(reason));
    }
  };

  const activeStatus = filter.status ?? "all";

  return (
    <aside className="cat-sidebar flex shrink-0 flex-col gap-1 overflow-y-auto">
      <div className="mb-4 flex items-center gap-2.5 px-2 pt-0.5">
        <img
          className="cat-brand-mark h-8 w-8 shrink-0 rounded-lg"
          src={catMangaLogo}
          alt=""
          width={32}
          height={32}
        />
        <div className="min-w-0">
          <p className="truncate text-[14px] font-bold tracking-tight text-foreground">CatManga</p>
          <p className="truncate text-[11px] font-medium text-muted-foreground">本地与网络书架</p>
        </div>
      </div>

      <p className="mb-1 px-2 text-[11px] font-semibold tracking-wider text-muted-foreground">
        浏览
      </p>
      {items.map((item) => {
        const Icon = item.icon;
        const active =
          filter.collectionId === undefined &&
          filter.tagId === undefined &&
          activeStatus === item.status;
        const count = stats ? stats[item.status] : undefined;
        return (
          <button
            key={item.status}
            type="button"
            className={cn(
              "group flex items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-[13px] font-medium transition-colors",
              active
                ? "bg-[var(--cm-selected)] text-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            )}
            onClick={() =>
              onChange({ ...filter, status: item.status, collectionId: undefined, tagId: undefined })
            }
          >
            <Icon
              className={cn(
                "h-4 w-4 shrink-0",
                active ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
              )}
              aria-hidden="true"
            />
            <span className="truncate">{item.label}</span>
            {count !== undefined && <span className="cat-sidebar-count">{count}</span>}
          </button>
        );
      })}

      <div className="mt-5 flex items-center justify-between px-2">
        <p className="text-[11px] font-semibold tracking-wider text-muted-foreground">收藏夹</p>
        <button
          type="button"
          className="icon-button h-6 w-6"
          onClick={() => setCreateOpen((current) => !current)}
          title="新建收藏夹"
          aria-label="新建收藏夹"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
      {createOpen && (
        <NameForm
          mode="collection"
          value={newCollectionName}
          onChange={setNewCollectionName}
          onSubmit={() => void addCollection()}
          onCancel={() => setCreateOpen(false)}
          creating={creating}
        />
      )}
      {error && <p className="px-2 pt-1 text-xs text-destructive">{error}</p>}
      {collections.map((collection) =>
        editingId === collection.id ? (
          <NameForm
            key={collection.id}
            mode="rename"
            value={editingName}
            onChange={setEditingName}
            onSubmit={() => void saveCollectionName(collection.id)}
            onCancel={() => setEditingId(null)}
            label={`重命名 ${collection.name}`}
          />
        ) : (
          <NamedFilterRow
            key={collection.id}
            name={collection.name}
            count={stats ? (collectionCounts.get(collection.id) ?? 0) : undefined}
            active={filter.collectionId === collection.id}
            onSelect={() =>
              onChange({ ...filter, status: "all", collectionId: collection.id, tagId: undefined })
            }
            onRename={() => {
              setEditingId(collection.id);
              setEditingName(collection.name);
            }}
            onDelete={() => void removeCollection(collection.id, collection.name)}
          />
        )
      )}

      <div className="mb-1 mt-5 flex items-center justify-between px-2">
        <p className="text-[11px] font-semibold tracking-wider text-muted-foreground">标签</p>
        <button
          type="button"
          className="icon-button h-6 w-6"
          onClick={() => setTagCreateOpen((current) => !current)}
          title="新建标签"
          aria-label="新建标签"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
      {tagCreateOpen && (
        <NameForm
          mode="tag"
          value={newTagName}
          onChange={setNewTagName}
          onSubmit={() => void addTag()}
          onCancel={() => setTagCreateOpen(false)}
          creating={creating}
        />
      )}
      {tags.map((tag) =>
        editingTagId === tag.id ? (
          <NameForm
            key={tag.id}
            mode="rename"
            value={editingTagName}
            onChange={setEditingTagName}
            onSubmit={() => void saveTagName(tag.id)}
            onCancel={() => setEditingTagId(null)}
            label={`重命名 ${tag.name}`}
          />
        ) : (
          <NamedFilterRow
            key={tag.id}
            name={tag.name}
            tag
            count={stats ? (tagCounts.get(tag.id) ?? 0) : undefined}
            active={filter.tagId === tag.id}
            onSelect={() =>
              onChange({
                ...filter,
                status: "all",
                collectionId: undefined,
                tagId: filter.tagId === tag.id ? undefined : tag.id,
              })
            }
            onRename={() => {
              setEditingTagId(tag.id);
              setEditingTagName(tag.name);
            }}
            onDelete={() => void removeTag(tag.id, tag.name)}
          />
        )
      )}
    </aside>
  );
}

interface NameFormProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
  mode: "collection" | "tag" | "rename";
  creating?: boolean;
  label?: string;
}

function NameForm({
  value,
  onChange,
  onSubmit,
  onCancel,
  mode,
  creating,
  label,
}: NameFormProps) {
  const renaming = mode === "rename";
  return (
    <form
      className={cn(mode === "collection" && "mt-1", mode === "tag" && "mb-1", "flex gap-1 px-1")}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <input
        autoFocus
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
        }}
        placeholder={mode === "collection" ? "收藏夹名称" : mode === "tag" ? "标签名称" : undefined}
        className="min-w-0 flex-1 rounded-md border border-input bg-background px-2 py-1 text-xs outline-none focus:ring-1 focus:ring-ring"
        maxLength={120}
        aria-label={label}
      />
      <button
        type="submit"
        className={cn(
          "rounded-md bg-primary px-2 text-xs font-medium text-primary-foreground",
          mode === "collection" && "disabled:opacity-50"
        )}
        disabled={renaming ? undefined : creating || !value.trim()}
        aria-label={mode === "collection" ? "保存收藏夹" : undefined}
      >
        {renaming ? "保存" : "添加"}
      </button>
    </form>
  );
}

interface NamedFilterRowProps {
  name: string;
  tag?: boolean;
  count?: number;
  active: boolean;
  onSelect: () => void;
  onRename: () => void;
  onDelete: () => void;
}

function NamedFilterRow({
  name,
  tag,
  count,
  active,
  onSelect,
  onRename,
  onDelete,
}: NamedFilterRowProps) {
  const toolsClass =
    "rounded p-1 text-muted-foreground opacity-0 hover:bg-accent group-hover:opacity-100 group-focus-within:opacity-100";
  return (
    <div className="group flex items-center gap-0.5">
      <button
        type="button"
        className={cn(
          "flex min-w-0 flex-1 items-center gap-1.5 text-left text-[13px] transition-colors",
          tag ? "rounded-lg px-2.5 py-1.5" : "rounded-[9px] px-2.5 py-2 font-medium",
          active
            ? "bg-[var(--cm-selected)] text-foreground"
            : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        )}
        onClick={onSelect}
        title={name}
      >
        <span className="truncate">{tag ? "#" + name : name}</span>
        {count !== undefined && <span className="cat-sidebar-count">{count}</span>}
      </button>
      <button
        type="button"
        className={cn(toolsClass, "hover:text-accent-foreground")}
        onClick={onRename}
        title={"重命名 " + name}
        aria-label={"重命名 " + name}
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        className={cn(toolsClass, "hover:text-destructive")}
        onClick={onDelete}
        title={"删除 " + name}
        aria-label={"删除 " + name}
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
