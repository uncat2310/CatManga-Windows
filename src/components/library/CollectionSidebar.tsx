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
  Sparkles,
} from "lucide-react";
import { cn } from "../../lib/utils";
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
  { status: "all", label: "All Comics", icon: Library },
  { status: "reading", label: "Reading", icon: BookOpen },
  { status: "unread", label: "Unread", icon: Clock },
  { status: "finished", label: "Finished", icon: CheckCircle },
  { status: "favorite", label: "Favorites", icon: Heart },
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
    <aside className="flex w-[13.5rem] shrink-0 flex-col gap-1 overflow-y-auto border-r border-border bg-[var(--sidebar)] p-3">
      <div className="mb-5 flex items-center gap-2 px-2 pt-1">
        <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[var(--mint)] text-[#102022]">
          <Sparkles className="h-3.5 w-3.5" strokeWidth={2.5} />
        </div>
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.15em] text-foreground">Manga room</p>
          <p className="text-[10px] font-medium text-muted-foreground">Your quiet corner</p>
        </div>
      </div>
      <p className="mb-2 px-2 text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
        Browse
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
          Collections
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
        <form
          className="mt-1 flex gap-1 px-1"
          onSubmit={(event) => {
            event.preventDefault();
            void addCollection();
          }}
        >
          <input
            autoFocus
            value={newCollectionName}
            onChange={(event) => setNewCollectionName(event.target.value)}
            placeholder="Collection name"
            className="min-w-0 flex-1 rounded border border-input bg-background px-1.5 py-1 text-xs outline-none focus:ring-1 focus:ring-ring"
            maxLength={120}
          />
          <button
            type="submit"
            className="rounded bg-primary px-1.5 text-xs text-primary-foreground disabled:opacity-50"
            disabled={creating || !newCollectionName.trim()}
            aria-label="Save collection"
          >
            Add
          </button>
        </form>
      )}
      {error && <p className="px-2 pt-1 text-xs text-destructive">{error}</p>}
          {collections.map((collection) => {
        const active = filter.collectionId === collection.id;
        if (editingId === collection.id) {
          return (
            <form
              key={collection.id}
              className="flex gap-1 px-1"
              onSubmit={(event) => {
                event.preventDefault();
                void saveCollectionName(collection.id);
              }}
            >
              <input
                autoFocus
                value={editingName}
                onChange={(event) => setEditingName(event.target.value)}
                className="min-w-0 flex-1 rounded border border-input bg-background px-1.5 py-1 text-xs outline-none focus:ring-1 focus:ring-ring"
                maxLength={120}
              />
              <button type="submit" className="rounded bg-primary px-1.5 text-xs text-primary-foreground">
                Save
              </button>
            </form>
          );
        }
        return (
          <div key={collection.id} className="group flex items-center gap-1">
            <button
              type="button"
            className={cn(
                "min-w-0 flex-1 truncate rounded-[7px] px-2.5 py-2 text-left text-sm font-medium transition-colors",
                active
                  ? "bg-secondary text-secondary-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              )}
              onClick={() => onChange({ ...filter, status: "all", collectionId: collection.id, tagId: undefined })}
              title={collection.name}
            >
              {collection.name}
            </button>
            <button
              type="button"
              className="rounded p-1 text-muted-foreground opacity-0 hover:bg-accent hover:text-accent-foreground group-hover:opacity-100 group-focus-within:opacity-100"
              onClick={() => {
                setEditingId(collection.id);
                setEditingName(collection.name);
              }}
              title={`Rename ${collection.name}`}
              aria-label={`Rename ${collection.name}`}
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              className="rounded p-1 text-muted-foreground opacity-0 hover:bg-accent hover:text-destructive group-hover:opacity-100 group-focus-within:opacity-100"
              onClick={() => void removeCollection(collection.id, collection.name)}
              title={`Delete ${collection.name}`}
              aria-label={`Delete ${collection.name}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
      <>
          <div className="mb-1 mt-5 flex items-center justify-between px-2">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Tags</p>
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
            <form
              className="mb-1 flex gap-1 px-1"
              onSubmit={(event) => {
                event.preventDefault();
                void addTag();
              }}
            >
              <input
                autoFocus
                value={newTagName}
                onChange={(event) => setNewTagName(event.target.value)}
                placeholder="Tag name"
                className="min-w-0 flex-1 rounded border border-input bg-background px-1.5 py-1 text-xs outline-none focus:ring-1 focus:ring-ring"
                maxLength={120}
              />
              <button type="submit" className="rounded bg-primary px-1.5 text-xs text-primary-foreground" disabled={creating || !newTagName.trim()}>
                Add
              </button>
            </form>
          )}
          {tags.map((tag) => {
            const active = filter.tagId === tag.id;
            if (editingTagId === tag.id) {
              return (
                <form
                  key={tag.id}
                  className="flex gap-1 px-1"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void saveTagName(tag.id);
                  }}
                >
                  <input
                    autoFocus
                    value={editingTagName}
                    onChange={(event) => setEditingTagName(event.target.value)}
                    className="min-w-0 flex-1 rounded border border-input bg-background px-1.5 py-1 text-xs outline-none focus:ring-1 focus:ring-ring"
                    maxLength={120}
                    aria-label={`Rename ${tag.name}`}
                  />
                  <button type="submit" className="rounded bg-primary px-1.5 text-xs text-primary-foreground">
                    Save
                  </button>
                </form>
              );
            }
            return (
              <div key={tag.id} className="group flex items-center gap-1">
                <button
                  type="button"
                  className={cn(
                    "min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-left text-sm transition-colors",
                    active
                      ? "bg-secondary text-secondary-foreground"
                      : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                  )}
                  onClick={() => onChange({ ...filter, status: "all", collectionId: undefined, tagId: active ? undefined : tag.id })}
                  title={tag.name}
                >
                  #{tag.name}
                </button>
                <button
                  type="button"
                  className="rounded p-1 text-muted-foreground opacity-0 hover:bg-accent hover:text-accent-foreground group-hover:opacity-100 group-focus-within:opacity-100"
                  onClick={() => {
                    setEditingTagId(tag.id);
                    setEditingTagName(tag.name);
                  }}
                  title={`Rename ${tag.name}`}
                  aria-label={`Rename ${tag.name}`}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  className="rounded p-1 text-muted-foreground opacity-0 hover:bg-accent hover:text-destructive group-hover:opacity-100 group-focus-within:opacity-100"
                  onClick={() => void removeTag(tag.id, tag.name)}
                  title={`Delete ${tag.name}`}
                  aria-label={`Delete ${tag.name}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
      </>
    </aside>
  );
}

function formatError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return "Unexpected error";
}
