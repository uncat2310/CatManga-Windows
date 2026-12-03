import { formatError } from "../../lib/utils";
import { Action, Choice } from "../ui/Controls";
import { useAtom } from "jotai";
import { NetworkSources } from "./NetworkSources";
import { CheckSquare, ListChecks, RefreshCw, Search, Settings, Trash2, X, FolderPlus } from "lucide-react";
import catMangaLogo from "../../assets/CatManga-Selected.png";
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
    importPaths,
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

  const runSelectedAction = useCallback(async (action: () => Promise<unknown> | undefined) => {
    setMoving(true);
    setMoveError(null);
    try {
      const pending = action();
      if (!pending) return;
      await pending;
      setSelectedIds(new Set());
      setSelectMode(false);
      await refresh(false, false);
    } catch (reason) {
      setMoveError(formatError(reason));
    } finally {
      setMoving(false);
    }
  }, [refresh]);

  const moveSelected = useCallback(async (value: string) => {
    if (selectedIds.size === 0 || moving) return;
    await runSelectedAction(() => {
      const collectionId = value === "__none__" ? null : Number(value);
      if (value !== "__none__" && !Number.isSafeInteger(collectionId)) return;
      return moveComicsToCollection([...selectedIds], collectionId);
    });
  }, [moving, runSelectedAction, selectedIds]);

  const changeTagOnSelected = useCallback(async (value: string) => {
    const [action, rawTagId] = value.split(":");
    const tagId = Number(rawTagId);
    if (
      selectedIds.size === 0 ||
      moving ||
      !Number.isSafeInteger(tagId) ||
      (action !== "add" && action !== "remove")
    ) return;
    await runSelectedAction(() =>
      (action === "add" ? addTagToComics : removeTagFromComics)([...selectedIds], tagId)
    );
  }, [moving, runSelectedAction, selectedIds]);

  const changeReadStateOnSelected = useCallback(async (value: string) => {
    if (selectedIds.size === 0 || moving || (value !== "unread" && value !== "finished")) return;
    await runSelectedAction(() => setComicsReadState([...selectedIds], value));
  }, [moving, runSelectedAction, selectedIds]);

  const removeSelected = useCallback(async () => {
    if (selectedIds.size === 0 || moving) return;
    const accepted = await confirm(
      `Remove ${selectedIds.size} selected comics from the library? The source files will not be deleted.`,
      { title: "Remove comics", kind: "warning" }
    );
    if (!accepted) return;
    await runSelectedAction(() => removeComics([...selectedIds]));
  }, [moving, runSelectedAction, selectedIds]);

  return (
    <div className="flex h-full w-full overflow-hidden">
      <CollectionSidebar filter={filter} onChange={setFilter} />
      <div className="cat-shelf app-surface flex min-w-0 flex-1 flex-col">
        <header className="cat-shelf-header flex min-h-[4.25rem] items-center justify-between gap-4 border-b border-border bg-background/80 px-5 py-3 backdrop-blur-xl lg:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <img className="cat-brand-mark h-9 w-9 shrink-0" src={catMangaLogo} alt="" width={36} height={36} />
            <div className="header-identity-copy min-w-0">
              <h1 className="truncate text-[15px] font-extrabold tracking-tight text-foreground">CatManga</h1>
              <p className="truncate text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">漫画阅读器</p>
            </div>
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <label className="header-search relative flex min-w-0 items-center">
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground" />
              <input
                type="search"
                value={filter.query ?? ""}
                onChange={(event) =>
                  setFilter({ ...filter, query: event.target.value || undefined })
                }
                placeholder="搜索漫画"
                aria-label="搜索漫画"
                className="cm-control cm-search"
              />
            </label>
            <Choice label="排序" className="cm-sort" value={`${filter.sortBy ?? "added"}:${filter.sortOrder ?? "desc"}`}
              items={[
                {value:"added:desc",label:"最近添加"}, {value:"title:asc",label:"书名升序"},
                {value:"title:desc",label:"书名降序"}, {value:"updated:desc",label:"最近更新"},
                {value:"lastRead:desc",label:"最近阅读"}, {value:"progress:desc",label:"进度从高到低"},
                {value:"progress:asc",label:"进度从低到高"},
              ]}
              onChange={(v) => {
                const [sortBy, sortOrder] = v.split(":");
                setFilter({...filter, sortBy:sortBy as NonNullable<typeof filter.sortBy>,sortOrder:sortOrder as NonNullable<typeof filter.sortOrder>});
              }}
            />

            <Action
              type="button"
              tone="icon"
              onClick={() => void refresh()}
              title="刷新书架"
              aria-label="刷新书架"
            >
              <RefreshCw className="h-4 w-4" />
            </Action>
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
              <Action
                type="button"
                tone="icon"
                onClick={toggleAllVisible}
                title={selectedIds.size === comics.length ? "Clear selection" : "Select all visible comics"}
                aria-label={selectedIds.size === comics.length ? "Clear selection" : "Select all visible comics"}
              >
                <ListChecks className="h-4 w-4" />
              </Action>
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
              <Action
                type="button"
                className="icon-button hover:text-destructive"
                onClick={() => void removeSelected()}
                disabled={moving}
                title="Remove selected comics"
                aria-label="Remove selected comics"
              >
                <Trash2 className="h-4 w-4" />
              </Action>
            )}
            <Action
              type="button"
              tone="icon" className={` ${selectMode ? "border-border bg-secondary text-secondary-foreground" : ""}`}
              onClick={toggleSelectMode}
              title={selectMode ? "Exit selection mode" : "Select comics"}
              aria-label={selectMode ? "Exit selection mode" : "Select comics"}
              aria-pressed={selectMode}
            >
              {selectMode ? <X className="h-4 w-4" /> : <CheckSquare className="h-4 w-4" />}
            </Action>
            <Action
              className="header-add-files"
              onClick={addFiles}
            >
              <FolderPlus className="h-4 w-4" />
              添加文件
            </Action>
            <Action
              tone="primary" className="header-add-folder"
              onClick={addFolder}
            >
              添加目录
            </Action>
            <NetworkSources importPaths={importPaths} collectionId={filter.collectionId} onImported={() => refresh(false, false)} />
{onOpenSettings && (
              <Action
                type="button"
                tone="icon"
                onClick={onOpenSettings}
                title="打开设置"
                aria-label="打开设置"
              >
                <Settings className="h-4 w-4" />
              </Action>
            )}
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-5 pb-8 pt-5 lg:px-7">

          <div className="cat-shelf-heading mb-4 flex items-end justify-between gap-3">
            <div>
              
              <h2 className="mt-1 text-xl font-extrabold tracking-tight text-foreground">{filterTitle(filter)}</h2>
            </div>
            <p className="pb-0.5 text-xs font-medium text-muted-foreground">{comics.length} 本</p>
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
            <EmptyState onAddFiles={addFiles} onAddFolder={addFolder} onClear={filter.query ? () => setFilter({...filter,query:undefined}) : undefined} />
          ) : (
            <div className="cat-books">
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

function filterTitle(filter: { status?: string; collectionId?: number; tagId?: number; query?: string }) {
  if (filter.query) return `搜索：${filter.query}`;
  if (filter.collectionId !== undefined) return "收藏夹";
  if (filter.tagId !== undefined) return "标签书目";
  switch (filter.status) {
    case "reading":
      return "继续阅读";
    case "unread":
      return "未读";
    case "finished":
      return "已读完";
    case "favorite":
      return "喜欢";
    default:
      return "全部漫画";
  }
}
