import { useAtom } from "jotai";
import { CheckSquare, Library, ListChecks, RefreshCw, Search, Settings, Trash2, X, FolderPlus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useLibrary } from "../../hooks/useLibrary";
import { settingsAtom } from "../../state/settingsAtom";
import { CollectionSidebar } from "./CollectionSidebar";
import { ComicCard } from "./ComicCard";
import { EmptyState } from "./EmptyState";
import {
  addTagToComics,
  listCollections,
  listTags,
  moveComicsToCollection,
  removeComics,
  removeTagFromComics,
  setComicsReadState,
} from "../../services/library";
import type { Collection, Tag } from "../../types";
import { confirm } from "@tauri-apps/plugin-dialog";

interface LibraryGridProps {
  onOpenComic: (id: number) => void;
  onOpenSettings?: () => void;
}

export function LibraryGrid({ onOpenComic, onOpenSettings }: LibraryGridProps) {
  const [settings] = useAtom(settingsAtom);
  const {
    comics,
    loading,
    importProgress,
    scanProgress,
    error,
    filter,
    setFilter,
    addFiles,
    addFolder,
    refresh,
    cancelRefresh,
    remove,
    toggleFavorite,
  } = useLibrary();
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const [collections, setCollections] = useState<Collection[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [moving, setMoving] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);

  const loadCollections = useCallback(() => {
    let cancelled = false;
    void Promise.all([listCollections(), listTags()])
      .then(([collectionResult, tagResult]) => {
        if (!cancelled) {
          setCollections(collectionResult);
          setTags(tagResult);
        }
      })
      .catch((reason) => {
        if (!cancelled) setMoveError(formatError(reason));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => loadCollections(), [loadCollections, selectMode]);

  useEffect(() => {
    const visibleIds = new Set(comics.map((comic) => comic.id));
    setSelectedIds((current) => {
      const next = new Set([...current].filter((id) => visibleIds.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [comics]);

  const toggleSelectMode = useCallback(() => {
    setSelectMode((current) => {
      if (current) setSelectedIds(new Set());
      return !current;
    });
  }, []);

  const toggleSelected = useCallback((id: number) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleAllVisible = useCallback(() => {
    setSelectedIds((current) => {
      const allVisibleSelected = comics.length > 0 && comics.every((comic) => current.has(comic.id));
      return allVisibleSelected ? new Set() : new Set(comics.map((comic) => comic.id));
    });
  }, [comics]);

  const moveSelected = useCallback(async (value: string) => {
    if (selectedIds.size === 0 || moving) return;
    setMoving(true);
    setMoveError(null);
    try {
      const collectionId = value === "__none__" ? null : Number(value);
      if (value !== "__none__" && !Number.isSafeInteger(collectionId)) return;
      await moveComicsToCollection([...selectedIds], collectionId);
      setSelectedIds(new Set());
      setSelectMode(false);
      await refresh(false, false);
    } catch (reason) {
      setMoveError(formatError(reason));
    } finally {
      setMoving(false);
    }
  }, [moving, refresh, selectedIds]);

  const changeTagOnSelected = useCallback(async (value: string) => {
    const [action, rawTagId] = value.split(":");
    const tagId = Number(rawTagId);
    if (
      selectedIds.size === 0 ||
      moving ||
      !Number.isSafeInteger(tagId) ||
      (action !== "add" && action !== "remove")
    ) return;
    setMoving(true);
    setMoveError(null);
    try {
      if (action === "add") await addTagToComics([...selectedIds], tagId);
      else await removeTagFromComics([...selectedIds], tagId);
      setSelectedIds(new Set());
      setSelectMode(false);
      await refresh(false, false);
    } catch (reason) {
      setMoveError(formatError(reason));
    } finally {
      setMoving(false);
    }
  }, [moving, refresh, selectedIds]);

  const changeReadStateOnSelected = useCallback(async (value: string) => {
    if (
      selectedIds.size === 0 ||
      moving ||
      (value !== "unread" && value !== "finished")
    ) return;
    setMoving(true);
    setMoveError(null);
    try {
      await setComicsReadState([...selectedIds], value);
      setSelectedIds(new Set());
      setSelectMode(false);
      await refresh(false, false);
    } catch (reason) {
      setMoveError(formatError(reason));
    } finally {
      setMoving(false);
    }
  }, [moving, refresh, selectedIds]);

  const removeSelected = useCallback(async () => {
    if (selectedIds.size === 0 || moving) return;
    const accepted = await confirm(
      `Remove ${selectedIds.size} selected comics from the library? The source files will not be deleted.`,
      { title: "Remove comics", kind: "warning" }
    );
    if (!accepted) return;
    setMoving(true);
    setMoveError(null);
    try {
      await removeComics([...selectedIds]);
      setSelectedIds(new Set());
      setSelectMode(false);
      await refresh(false, false);
    } catch (reason) {
      setMoveError(formatError(reason));
    } finally {
      setMoving(false);
    }
  }, [moving, refresh, selectedIds]);

  return (
    <div className="flex h-full w-full overflow-hidden">
      <CollectionSidebar filter={filter} onChange={setFilter} />
      <div className="app-surface flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-[4.25rem] items-center justify-between gap-4 border-b border-border bg-background/80 px-5 py-3 backdrop-blur-xl lg:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-lg shadow-primary/20">
              <Library className="h-[18px] w-[18px]" strokeWidth={2.5} />
            </div>
            <div className="header-identity-copy min-w-0">
              <h1 className="truncate text-[15px] font-extrabold tracking-tight text-foreground">MangaViewer</h1>
              <p className="truncate text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Your personal shelf</p>
            </div>
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <label className="header-search relative hidden min-w-0 items-center sm:flex">
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground" />
              <input
                type="search"
                value={filter.query ?? ""}
                onChange={(event) =>
                  setFilter({ ...filter, query: event.target.value || undefined })
                }
                placeholder="Search comics"
                aria-label="Search comics"
                className="control w-40 pl-9 pr-3 text-sm placeholder:text-muted-foreground/70 lg:w-56"
              />
            </label>
            <select
              value={`${filter.sortBy ?? "added"}:${filter.sortOrder ?? "desc"}`}
              onChange={(event) => {
                const [sortBy, sortOrder] = event.target.value.split(":");
                setFilter({
                  ...filter,
                  sortBy: sortBy as NonNullable<typeof filter.sortBy>,
                  sortOrder: sortOrder as NonNullable<typeof filter.sortOrder>,
                });
              }}
              aria-label="Sort comics"
              className="control hidden max-w-40 px-2.5 text-xs font-medium md:block"
            >
              <option value="added:desc">Recently added</option>
              <option value="title:asc">Title A-Z</option>
              <option value="title:desc">Title Z-A</option>
              <option value="updated:desc">Recently updated</option>
              <option value="lastRead:desc">Recently read</option>
              <option value="progress:desc">Most progress</option>
              <option value="progress:asc">Least progress</option>
            </select>
            <button
              type="button"
              className="icon-button"
              onClick={() => void refresh()}
              title="Refresh library"
              aria-label="Refresh library"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            {selectMode && selectedIds.size > 0 && (
              <select
                value=""
                onChange={(event) => void moveSelected(event.target.value)}
                disabled={moving}
                aria-label="Move selected comics to collection"
                className="control max-w-48 px-2 text-xs outline-none"
              >
                <option value="" disabled>
                  Move {selectedIds.size} selected...
                </option>
                <option value="__none__">Remove from collections</option>
                {collections.map((collection) => (
                  <option key={collection.id} value={collection.id}>
                    {collection.name}
                  </option>
                ))}
              </select>
            )}
            {selectMode && selectedIds.size > 0 && tags.length > 0 && (
              <select
                value=""
                onChange={(event) => void changeTagOnSelected(event.target.value)}
                disabled={moving}
                aria-label="Edit tags on selected comics"
                className="control max-w-40 px-2 text-xs outline-none"
              >
                <option value="" disabled>
                  Edit tags...
                </option>
                <optgroup label="Add tag">
                  {tags.map((tag) => (
                    <option key={`add-${tag.id}`} value={`add:${tag.id}`}>
                      {tag.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Remove tag">
                  {tags.map((tag) => (
                    <option key={`remove-${tag.id}`} value={`remove:${tag.id}`}>
                      {tag.name}
                    </option>
                  ))}
                </optgroup>
              </select>
            )}
            {selectMode && comics.length > 0 && (
              <button
                type="button"
                className="icon-button"
                onClick={toggleAllVisible}
                title={selectedIds.size === comics.length ? "Clear selection" : "Select all visible comics"}
                aria-label={selectedIds.size === comics.length ? "Clear selection" : "Select all visible comics"}
              >
                <ListChecks className="h-4 w-4" />
              </button>
            )}
            {selectMode && selectedIds.size > 0 && (
              <select
                value=""
                onChange={(event) => void changeReadStateOnSelected(event.target.value)}
                disabled={moving}
                aria-label="Set reading state on selected comics"
                className="control max-w-40 px-2 text-xs outline-none"
              >
                <option value="" disabled>Set status...</option>
                <option value="unread">Mark unread</option>
                <option value="finished">Mark finished</option>
              </select>
            )}
            {selectMode && selectedIds.size > 0 && (
              <button
                type="button"
                className="icon-button hover:text-destructive"
                onClick={() => void removeSelected()}
                disabled={moving}
                title="Remove selected comics"
                aria-label="Remove selected comics"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              className={`icon-button ${selectMode ? "border-border bg-secondary text-secondary-foreground" : ""}`}
              onClick={toggleSelectMode}
              title={selectMode ? "Exit selection mode" : "Select comics"}
              aria-label={selectMode ? "Exit selection mode" : "Select comics"}
              aria-pressed={selectMode}
            >
              {selectMode ? <X className="h-4 w-4" /> : <CheckSquare className="h-4 w-4" />}
            </button>
            <button
              className="button-primary header-add-files"
              onClick={addFiles}
            >
              <FolderPlus className="h-4 w-4" />
              Add Files
            </button>
            <button
              className="button-secondary header-add-folder"
              onClick={addFolder}
            >
              Add Folder
            </button>
            {onOpenSettings && (
              <button
                type="button"
                className="icon-button"
                onClick={onOpenSettings}
                title="Open settings"
                aria-label="Open settings"
              >
                <Settings className="h-4 w-4" />
              </button>
            )}
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-5 pb-8 pt-5 lg:px-7">
          <section className="library-hero mb-6 flex items-end p-5 sm:p-6">
            <div className="relative z-[1] max-w-lg">
              <div className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-[#67d9d0]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#67d9d0] shadow-[0_0_12px_#67d9d0]" />
                Reading room / 01
              </div>
              <h2 className="text-xl font-black tracking-tight text-white sm:text-2xl">Every chapter has a place.</h2>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-white/65 sm:text-sm">A little light for the next chapter.</p>
            </div>
            <div className="relative z-[1] ml-auto hidden items-center gap-2 text-right sm:flex">
              <div>
                <p className="text-2xl font-black text-white">{comics.length.toString().padStart(2, "0")}</p>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/55">in view</p>
              </div>
            </div>
          </section>
          <div className="mb-4 flex items-end justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">Your shelf</p>
              <h2 className="mt-1 text-xl font-extrabold tracking-tight text-foreground">{filterTitle(filter)}</h2>
            </div>
            <p className="pb-0.5 text-xs font-medium text-muted-foreground">{comics.length} {comics.length === 1 ? "title" : "titles"}</p>
          </div>
          {error && (
            <div className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          )}
          {moveError && (
            <div className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {moveError}
            </div>
          )}
          {loading ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-muted-foreground">
              <span>
                {importProgress
                  ? `Importing ${importProgress.completed} of ${importProgress.total}...`
                  : scanProgress
                    ? scanProgress.total > 0
                      ? `Scanning ${scanProgress.completed} of ${scanProgress.total} comics...`
                      : "Scanning library..."
                    : "Loading..."}
              </span>
              {scanProgress && (
                <button
                  type="button"
                  className="flex items-center gap-1 rounded-md bg-secondary px-3 py-1.5 text-sm text-secondary-foreground hover:bg-secondary/80"
                  onClick={() => void cancelRefresh()}
                >
                  <X className="h-4 w-4" />
                  Cancel refresh
                </button>
              )}
            </div>
          ) : comics.length === 0 ? (
            <EmptyState onAddFiles={addFiles} onAddFolder={addFolder} />
          ) : (
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7">
              {comics.map((comic) => (
                <ComicCard
                  key={comic.id}
                  comic={comic}
                  thumbnailSize={settings.thumbnailSize}
                  selectMode={selectMode}
                  selected={selectedIds.has(comic.id)}
                  onToggleSelect={toggleSelected}
                  onClick={() => (selectMode ? toggleSelected(comic.id) : onOpenComic(comic.id))}
                  onToggleFavorite={toggleFavorite}
                  onRemove={remove}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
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

function filterTitle(filter: { status?: string; collectionId?: number; tagId?: number; query?: string }) {
  if (filter.query) return `Search results for ${filter.query}`;
  if (filter.collectionId !== undefined) return "Collection view";
  if (filter.tagId !== undefined) return "Tagged titles";
  switch (filter.status) {
    case "reading":
      return "Continue reading";
    case "unread":
      return "Unread titles";
    case "finished":
      return "Finished titles";
    case "favorite":
      return "Favorites";
    default:
      return "All titles";
  }
}
