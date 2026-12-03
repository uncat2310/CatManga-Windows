import { useEffect, useState } from "react";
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
import type { ComicFilter, Tag } from "../../types";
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
}

const items: { status: ComicFilter["status"]; label: string; icon: typeof Library }[] = [
  { status: "all", label: "全部漫画", icon: Library },
  { status: "reading", label: "继续阅读", icon: BookOpen },
  { status: "unread", label: "未读", icon: Clock },
  { status: "finished", label: "已读完", icon: CheckCircle },
  { status: "favorite", label: "喜欢", icon: Heart },
];

export function CollectionSidebar({ filter, onChange }: CollectionSidebarProps) {
  const [collections, setCollections] = useState<{ id: number; name: string }[]>([]);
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

  useEffect(() => {
    let cancelled = false;
    Promise.all([listCollections(), listTags()])
      .then(([collectionResult, tagResult]) => {
        if (!cancelled) {
          setCollections(collectionResult);
          setTags(tagResult);
        }
      })
      .catch((reason) => {
        if (!cancelled) setError(formatError(reason));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const addCollection = async () => {
    const name = newCollectionName.trim();
    if (!name || creating) return;
    setCreating(true);
    setError(null);
    try {
      const collection = await createCollection(name);
      setCollections((current) => [...current, collection].sort((a, b) => a.name.localeCompare(b.name)));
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
      if (!(await confirm(`Delete collection "${name}"? Comics will not be removed.`, {
        title: "Delete collection",
        kind: "warning",
      }))) return;
      await deleteCollection(id);
      setCollections((current) => current.filter((collection) => collection.id !== id));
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
      setCollections((current) =>
        current
          .map((collection) => (collection.id === id ? { ...collection, name } : collection))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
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
      setTags((current) => [...current, tag].sort((a, b) => a.name.localeCompare(b.name)));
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
      setTags((current) =>
        current
          .map((tag) => (tag.id === id ? { ...tag, name } : tag))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
      setEditingTagId(null);
    } catch (reason) {
      setError(formatError(reason));
    }
  };

  const removeTag = async (id: number, name: string) => {
    try {
      if (!(await confirm(`Delete tag "${name}"? Existing comic assignments will be removed.`, {
        title: "Delete tag",
        kind: "warning",
      }))) return;
      await deleteTag(id);
      setTags((current) => current.filter((tag) => tag.id !== id));
      if (filter.tagId === id) onChange({ ...filter, tagId: undefined });
    } catch (reason) {
      setError(formatError(reason));
    }
  };

  return (
    <aside className="cat-sidebar flex w-[13.5rem] shrink-0 flex-col gap-1 overflow-y-auto border-r border-border bg-[var(--sidebar)] p-3">
      <div className="mb-5 flex items-center gap-2 px-2 pt-1">
        <img className="cat-brand-mark h-7 w-7 shrink-0" src={catMangaLogo} alt="" width={28} height={28} />
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.15em] text-foreground">书架</p>
          <p className="text-[10px] font-medium text-muted-foreground">本地与网络</p>
        </div>
      </div>
      <p className="mb-2 px-2 text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
        浏览
      </p>
      {items.map((item) => {
        const Icon = item.icon;
        const active = filter.collectionId === undefined && filter.status === item.status;
        return (
          <button
            key={item.status}
            className={cn(
              "group flex items-center gap-3 rounded-[7px] border border-transparent px-2.5 py-2 text-sm font-medium transition-colors",
              active
                ? "border-primary/20 bg-primary/10 text-foreground shadow-sm"
                : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            )}
            onClick={() => onChange({ ...filter, status: item.status, collectionId: undefined, tagId: undefined })}
          >
            <Icon className={cn("h-4 w-4", active ? "text-primary" : "text-muted-foreground group-hover:text-foreground")} />
            {item.label}
          </button>
        );
      })}
      <div className="mt-7 flex items-center justify-between px-2">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
          收藏夹
        </p>
        <button
          type="button"
          className="icon-button h-6 w-6"
          onClick={() => setCreateOpen((current) => !current)}
          title="Create collection"
          aria-label="Create collection"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
      {createOpen && (
        <NameForm
          mode="collection"
          value={newCollectionName}
          onChange={setNewCollectionName}
          onSubmit={() => void addCollection()}
          creating={creating}
        />
      )}
      {error && <p className="px-2 pt-1 text-xs text-destructive">{error}</p>}
      {collections.map((collection) => editingId === collection.id ? (
        <NameForm
          key={collection.id}
          mode="rename"
          value={editingName}
          onChange={setEditingName}
          onSubmit={() => void saveCollectionName(collection.id)}
        />
      ) : (
        <NamedFilterRow
          key={collection.id}
          name={collection.name}
          active={filter.collectionId === collection.id}
          onSelect={() => onChange({ ...filter, status: "all", collectionId: collection.id, tagId: undefined })}
          onRename={() => {
            setEditingId(collection.id);
            setEditingName(collection.name);
          }}
          onDelete={() => void removeCollection(collection.id, collection.name)}
        />
      ))}
      <>
          <div className="mb-1 mt-5 flex items-center justify-between px-2">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">标签</p>
            <button
              type="button"
              className="icon-button h-6 w-6"
              onClick={() => setTagCreateOpen((current) => !current)}
              title="Create tag"
              aria-label="Create tag"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          {tagCreateOpen && (
            <NameForm
              mode="tag"
              value={newTagName}
              onChange={setNewTagName}
              onSubmit={() => void addTag()}
              creating={creating}
            />
          )}
          {tags.map((tag) => editingTagId === tag.id ? (
            <NameForm
              key={tag.id}
              mode="rename"
              value={editingTagName}
              onChange={setEditingTagName}
              onSubmit={() => void saveTagName(tag.id)}
              label={"Rename " + tag.name}
            />
          ) : (
            <NamedFilterRow
              key={tag.id}
              name={tag.name}
              tag
              active={filter.tagId === tag.id}
              onSelect={() => onChange({ ...filter, status: "all", collectionId: undefined, tagId: filter.tagId === tag.id ? undefined : tag.id })}
              onRename={() => {
                setEditingTagId(tag.id);
                setEditingTagName(tag.name);
              }}
              onDelete={() => void removeTag(tag.id, tag.name)}
            />
          ))}
      </>
    </aside>
  );
}

interface NameFormProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  mode: "collection" | "tag" | "rename";
  creating?: boolean;
  label?: string;
}

function NameForm({ value, onChange, onSubmit, mode, creating, label }: NameFormProps) {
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
        placeholder={mode === "collection" ? "Collection name" : mode === "tag" ? "Tag name" : undefined}
        className="min-w-0 flex-1 rounded border border-input bg-background px-1.5 py-1 text-xs outline-none focus:ring-1 focus:ring-ring"
        maxLength={120}
        aria-label={label}
      />
      <button
        type="submit"
        className={cn("rounded bg-primary px-1.5 text-xs text-primary-foreground", mode === "collection" && "disabled:opacity-50")}
        disabled={renaming ? undefined : creating || !value.trim()}
        aria-label={mode === "collection" ? "Save collection" : undefined}
      >
        {renaming ? "Save" : "Add"}
      </button>
    </form>
  );
}

interface NamedFilterRowProps {
  name: string;
  tag?: boolean;
  active: boolean;
  onSelect: () => void;
  onRename: () => void;
  onDelete: () => void;
}

function NamedFilterRow({ name, tag, active, onSelect, onRename, onDelete }: NamedFilterRowProps) {
  const toolsClass = "rounded p-1 text-muted-foreground opacity-0 hover:bg-accent group-hover:opacity-100 group-focus-within:opacity-100";
  return (
    <div className="group flex items-center gap-1">
      <button
        type="button"
        className={cn(
          "min-w-0 flex-1 truncate text-left text-sm transition-colors",
          tag ? "rounded-md px-2 py-1.5" : "rounded-[7px] px-2.5 py-2 font-medium",
          active ? "bg-secondary text-secondary-foreground" : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        )}
        onClick={onSelect}
        title={name}
      >
        {tag ? "#" + name : name}
      </button>
      <button
        type="button"
        className={cn(toolsClass, "hover:text-accent-foreground")}
        onClick={onRename}
        title={"Rename " + name}
        aria-label={"Rename " + name}
      >
        <Pencil className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        className={cn(toolsClass, "hover:text-destructive")}
        onClick={onDelete}
        title={"Delete " + name}
        aria-label={"Delete " + name}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
