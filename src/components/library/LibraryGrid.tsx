import { formatError } from "../../lib/utils";
import { Action, Choice } from "../ui/Controls";
import { useAtom } from "jotai";
import { NetworkSources } from "./NetworkSources";
import {
  CheckSquare,
  FilePlus,
  FolderOpen,
  FolderPlus,
  LayoutGrid,
  ListChecks,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLibrary } from "../../hooks/useLibrary";
import { useKeyboardShortcuts } from "../../hooks/useKeyboardShortcuts";
import { settingsAtom } from "../../state/settingsAtom";
import { CollectionSidebar } from "./CollectionSidebar";
import { ComicCard } from "./ComicCard";
import { EmptyState } from "./EmptyState";
import { ComicContextMenu } from "./ComicContextMenu";
import { ComicDetailModal } from "./ComicDetailModal";
import {
  addTagToComics,
  listCollections,
  listTags,
  moveComicsToCollection,
  removeComics,
  removeTagFromComics,
  revealComicInExplorer,
  setComicsReadState,
} from "../../services/library";
import type { Collection, Comic, ShelfDensity, Tag } from "../../types";
import { confirm } from "@tauri-apps/plugin-dialog";

const DENSITY_STORAGE_KEY = "catmanga.shelf.density.v1";

function loadDensity(): ShelfDensity {
  try {
    const stored = window.localStorage.getItem(DENSITY_STORAGE_KEY);
    if (stored === "compact" || stored === "comfortable" || stored === "large") return stored;
  } catch {
    // ignore storage errors
  }
  return "comfortable";
}

interface LibraryGridProps {
  onOpenComic: (id: number) => void;
  onOpenSettings?: () => void;
}

export function LibraryGrid({ onOpenComic, onOpenSettings }: LibraryGridProps) {
  const [settings] = useAtom(settingsAtom);
  const {
    comics,
    loading,
    syncing,
    notice,
    importProgress,
    scanProgress,
    stats,
    isDraggingFiles,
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
  const [density, setDensity] = useState<ShelfDensity>(() => loadDensity());
  const [contextMenu, setContextMenu] = useState<{ comic: Comic; x: number; y: number } | null>(null);
  const [editingComic, setEditingComic] = useState<Comic | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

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

  const handleTaxonomyChange = useCallback((nextCollections: Collection[], nextTags: Tag[]) => {
    setCollections(nextCollections);
    setTags(nextTags);
  }, []);

  const changeDensity = useCallback((next: ShelfDensity) => {
    setDensity(next);
    try {
      window.localStorage.setItem(DENSITY_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleSelectMode = useCallback(() => {
    setSelectMode((current) => {
      if (current) setSelectedIds(new Set());
      return !current;
    });
  }, []);

  const focusSearch = useCallback(() => {
    searchInputRef.current?.focus();
    searchInputRef.current?.select();
  }, []);

  const libraryShortcuts = useMemo(
    () => ({
      "ctrl+f": focusSearch,
      "meta+f": focusSearch,
      "/": focusSearch,
      Escape: () => {
        if (contextMenu) {
          setContextMenu(null);
        } else if (selectMode) {
          setSelectMode(false);
          setSelectedIds(new Set());
        } else if (filter.query) {
          setFilter({ ...filter, query: undefined });
        }
      },
    }),
    [contextMenu, filter, focusSearch, selectMode, setFilter]
  );

  useKeyboardShortcuts(libraryShortcuts, !editingComic);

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
      const allVisibleSelected =
        comics.length > 0 && comics.every((comic) => current.has(comic.id));
      return allVisibleSelected ? new Set() : new Set(comics.map((comic) => comic.id));
    });
  }, [comics]);

  const runSelectedAction = useCallback(
    async (action: () => Promise<unknown> | undefined) => {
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
    },
    [refresh]
  );

  const moveSelected = useCallback(
    async (value: string) => {
      if (selectedIds.size === 0 || moving) return;
      await runSelectedAction(() => {
        const collectionId = value === "__none__" ? null : Number(value);
        if (value !== "__none__" && !Number.isSafeInteger(collectionId)) return;
        return moveComicsToCollection([...selectedIds], collectionId);
      });
    },
    [moving, runSelectedAction, selectedIds]
  );

  const changeTagOnSelected = useCallback(
    async (value: string) => {
      const [action, rawTagId] = value.split(":");
      const tagId = Number(rawTagId);
      if (
        selectedIds.size === 0 ||
        moving ||
        !Number.isSafeInteger(tagId) ||
        (action !== "add" && action !== "remove")
      ) {
        return;
      }
      await runSelectedAction(() =>
        (action === "add" ? addTagToComics : removeTagFromComics)([...selectedIds], tagId)
      );
    },
    [moving, runSelectedAction, selectedIds]
  );

  const changeReadStateOnSelected = useCallback(
    async (value: string) => {
      if (selectedIds.size === 0 || moving || (value !== "unread" && value !== "finished")) return;
      await runSelectedAction(() => setComicsReadState([...selectedIds], value));
    },
    [moving, runSelectedAction, selectedIds]
  );

  const removeSelected = useCallback(async () => {
    if (selectedIds.size === 0 || moving) return;
    const accepted = await confirm(
      `从书架移除已选的 ${selectedIds.size} 本漫画？不会删除本地原文件。`,
      { title: "移除漫画", kind: "warning" }
    );
    if (!accepted) return;
    await runSelectedAction(() => removeComics([...selectedIds]));
  }, [moving, runSelectedAction, selectedIds]);

  const handleCardActivate = useCallback(
    (id: number) => {
      if (selectMode) toggleSelected(id);
      else onOpenComic(id);
    },
    [onOpenComic, selectMode, toggleSelected]
  );

  const handleOpenContextMenu = useCallback((comic: Comic, x: number, y: number) => {
    setContextMenu({ comic, x, y });
  }, []);

  const handleSingleReadState = useCallback(
    async (comic: Comic, state: "unread" | "finished") => {
      setMoveError(null);
      try {
        await setComicsReadState([comic.id], state);
        await refresh(false, false);
      } catch (reason) {
        setMoveError(formatError(reason));
      }
    },
    [refresh]
  );

  const handleRevealComic = useCallback(async (comic: Comic) => {
    setMoveError(null);
    try {
      await revealComicInExplorer(comic.id);
    } catch (reason) {
      setMoveError(formatError(reason));
    }
  }, []);

  const headingTitle = useMemo(
    () => filterTitle(filter, collections, tags),
    [collections, filter, tags]
  );

  const hasNonDefaultFilter = Boolean(
    filter.query ||
      filter.collectionId !== undefined ||
      filter.tagId !== undefined ||
      (filter.status && filter.status !== "all")
  );

  const emptyKind: "search" | "filter" | "empty" = filter.query
    ? "search"
    : hasNonDefaultFilter
      ? "filter"
      : "empty";

  const clearCurrentFilter = useCallback(() => {
    if (filter.query) {
      setFilter({ ...filter, query: undefined });
    } else {
      setFilter({
        ...filter,
        status: "all",
        collectionId: undefined,
        tagId: undefined,
        query: undefined,
      });
    }
  }, [filter, setFilter]);

  const allSelected = comics.length > 0 && comics.every((comic) => selectedIds.has(comic.id));

  return (
    <div className="flex h-full w-full overflow-hidden">
      <CollectionSidebar
        filter={filter}
        onChange={setFilter}
        stats={stats}
        onTaxonomyChange={handleTaxonomyChange}
      />

      <div className="cat-shelf app-surface flex min-w-0 flex-1 flex-col">
        <header className="cat-shelf-header">
          <label className="header-search">
            <Search className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="search"
              value={filter.query ?? ""}
              onChange={(event) =>
                setFilter({ ...filter, query: event.target.value || undefined })
              }
              placeholder="搜索漫画、作者或标签（Ctrl+F）"
              aria-label="搜索漫画"
              className="cm-control cm-search"
            />
            {filter.query && (
              <button
                type="button"
                className="absolute right-2 flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:text-foreground"
                onClick={() => setFilter({ ...filter, query: undefined })}
                aria-label="清除搜索"
                title="清除搜索"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </label>

          <div className="cat-shelf-header-tools">
            <Choice
              label="排序"
              className="cm-sort"
              value={`${filter.sortBy ?? "added"}:${filter.sortOrder ?? "desc"}`}
              items={[
                { value: "added:desc", label: "最近添加" },
                { value: "lastRead:desc", label: "最近阅读" },
                { value: "title:asc", label: "书名升序" },
                { value: "title:desc", label: "书名降序" },
                { value: "updated:desc", label: "最近更新" },
                { value: "progress:desc", label: "进度从高到低" },
                { value: "progress:asc", label: "进度从低到高" },
              ]}
              onChange={(v) => {
                const [sortBy, sortOrder] = v.split(":");
                setFilter({
                  ...filter,
                  sortBy: sortBy as NonNullable<typeof filter.sortBy>,
                  sortOrder: sortOrder as NonNullable<typeof filter.sortOrder>,
                });
              }}
            />

            <Action
              tone="icon"
              onClick={() => void refresh(false, true, true)}
              disabled={syncing}
              title={syncing ? "正在扫描书库…" : "刷新书架并扫描新漫画"}
              aria-label="刷新书架"
            >
              <RefreshCw className={syncing ? "animate-spin" : ""} aria-hidden="true" />
            </Action>

            <Action
              tone="icon"
              onClick={toggleSelectMode}
              title={selectMode ? "退出批量选择" : "批量选择漫画"}
              aria-label={selectMode ? "退出批量选择" : "批量选择漫画"}
              aria-pressed={selectMode}
            >
              {selectMode ? <X aria-hidden="true" /> : <CheckSquare aria-hidden="true" />}
            </Action>

            <Action onClick={addFiles} title="添加单个或多个漫画文件" aria-label="添加文件">
              <FilePlus aria-hidden="true" />
              <span className="header-action-label">添加文件</span>
            </Action>

            <Action tone="primary" onClick={addFolder} title="扫描并添加整个目录" aria-label="添加目录">
              <FolderPlus aria-hidden="true" />
              <span className="header-action-label">添加目录</span>
            </Action>

            <NetworkSources
              importPaths={importPaths}
              collectionId={filter.collectionId}
              onImported={() => refresh(false, false)}
            />

            {onOpenSettings && (
              <Action
                tone="icon"
                onClick={onOpenSettings}
                title="打开设置（Ctrl+,）"
                aria-label="打开设置"
              >
                <Settings aria-hidden="true" />
              </Action>
            )}
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-5 pb-8 pt-5 lg:px-7">
          <div className="cat-shelf-heading flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-3">
              <h2 className="text-foreground">{headingTitle}</h2>
              <span className="text-xs font-medium tabular-nums text-muted-foreground">
                {comics.length} 本
              </span>
            </div>
            <div className="flex items-center gap-1.5" role="group" aria-label="封面显示密度">
              <LayoutGrid className="mr-0.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              {(
                [
                  { id: "compact", label: "紧凑" },
                  { id: "comfortable", label: "标准" },
                  { id: "large", label: "大图" },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={density === option.id}
                  onClick={() => changeDensity(option.id)}
                  className={`rounded-md px-2 py-1 text-xs font-medium transition ${
                    density === option.id
                      ? "bg-[var(--cm-selected)] text-foreground"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          {selectMode && (
            <div className="cm-batch-bar" role="region" aria-label="批量操作栏">
              <span className="text-[13px] font-semibold tabular-nums text-foreground">
                已选 {selectedIds.size} 本
              </span>

              {comics.length > 0 && (
                <Action
                  onClick={toggleAllVisible}
                  title={allSelected ? "取消全选" : "全选当前列表"}
                  aria-label={allSelected ? "取消全选" : "全选当前列表"}
                >
                  <ListChecks aria-hidden="true" />
                  {allSelected ? "取消全选" : "全选"}
                </Action>
              )}

              {selectedIds.size > 0 && (
                <>
                  <Choice
                    label="移动已选漫画到收藏夹"
                    className="cm-batch-choice"
                    value=""
                    placeholder="移动到收藏夹…"
                    disabled={moving}
                    items={[
                      { value: "__none__", label: "移出收藏夹" },
                      ...collections.map((collection) => ({
                        value: String(collection.id),
                        label: collection.name,
                      })),
                    ]}
                    onChange={(value) => void moveSelected(value)}
                  />

                  {tags.length > 0 && (
                    <Choice
                      label="编辑已选漫画的标签"
                      className="cm-batch-choice"
                      value=""
                      placeholder="编辑标签…"
                      disabled={moving}
                      items={[
                        ...tags.map((tag) => ({
                          value: `add:${tag.id}`,
                          label: `添加 #${tag.name}`,
                        })),
                        ...tags.map((tag) => ({
                          value: `remove:${tag.id}`,
                          label: `移除 #${tag.name}`,
                        })),
                      ]}
                      onChange={(value) => void changeTagOnSelected(value)}
                    />
                  )}

                  <Choice
                    label="设置已选漫画的阅读状态"
                    className="cm-batch-choice"
                    value=""
                    placeholder="设置阅读状态…"
                    disabled={moving}
                    items={[
                      { value: "unread", label: "标记为未读" },
                      { value: "finished", label: "标记为已读完" },
                    ]}
                    onChange={(value) => void changeReadStateOnSelected(value)}
                  />

                  <Action
                    tone="danger"
                    onClick={() => void removeSelected()}
                    disabled={moving}
                    aria-label="移除已选漫画"
                  >
                    <Trash2 aria-hidden="true" />
                    移除
                  </Action>
                </>
              )}

              <Action
                tone="quiet"
                className="ml-auto"
                onClick={toggleSelectMode}
                aria-label="完成选择"
              >
                <X aria-hidden="true" />
                完成
              </Action>
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="cm-notice-banner mb-4 flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs font-medium"
            >
              <span>{notice}</span>
            </div>
          )}
          {!loading && scanProgress && (
            <div
              role="status"
              className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground"
            >
              <span className="tabular-nums">
                {scanProgress.total > 0
                  ? `正在后台扫描书库（${scanProgress.completed} / ${scanProgress.total}）…`
                  : "正在后台检查书库目录与新漫画…"}
              </span>
              <Action tone="quiet" onClick={() => void cancelRefresh()}>
                <X aria-hidden="true" />
                取消
              </Action>
            </div>
          )}
          {error && (
            <div className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          )}
          {moveError && (
            <div className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {moveError}
            </div>
          )}

          {loading ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-muted-foreground">
              <span className="text-sm tabular-nums">
                {importProgress
                  ? `正在导入 ${importProgress.completed} / ${importProgress.total}…`
                  : scanProgress
                    ? scanProgress.total > 0
                      ? `正在扫描书库 ${scanProgress.completed} / ${scanProgress.total} 本…`
                      : "正在扫描书库…"
                    : "正在加载书架…"}
              </span>
              {scanProgress && (
                <Action onClick={() => void cancelRefresh()}>
                  <X aria-hidden="true" />
                  取消扫描
                </Action>
              )}
            </div>
          ) : comics.length === 0 ? (
            <EmptyState
              onAddFiles={addFiles}
              onAddFolder={addFolder}
              filterKind={emptyKind}
              onClear={hasNonDefaultFilter ? clearCurrentFilter : undefined}
            />
          ) : (
            <div className="cat-books" data-density={density}>
              {comics.map((comic) => (
                <ComicCard
                  key={comic.id}
                  comic={comic}
                  thumbnailSize={settings.thumbnailSize}
                  selectMode={selectMode}
                  selected={selectedIds.has(comic.id)}
                  onToggleSelect={toggleSelected}
                  onClick={handleCardActivate}
                  onToggleFavorite={toggleFavorite}
                  onRemove={remove}
                  onOpenMenu={handleOpenContextMenu}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {isDraggingFiles && (
        <div className="cm-drop-overlay" aria-live="polite">
          <div className="cm-drop-card">
            <FolderOpen className="h-10 w-10 text-primary" aria-hidden="true" />
            <p className="text-base font-bold">松开鼠标导入漫画</p>
            <p className="text-xs text-muted-foreground">
              支持图片文件夹、CBZ / CBR / CB7 / ZIP / RAR / 7Z / EPUB / PDF
            </p>
          </div>
        </div>
      )}

      <ComicContextMenu
        state={contextMenu}
        onClose={() => setContextMenu(null)}
        onOpen={(comic) => onOpenComic(comic.id)}
        onEdit={(comic) => setEditingComic(comic)}
        onToggleFavorite={(comic) => void toggleFavorite(comic.id, !comic.isFavorite)}
        onSetReadState={(comic, state) => void handleSingleReadState(comic, state)}
        onReveal={(comic) => void handleRevealComic(comic)}
        onRemove={(comic) => void remove(comic.id)}
      />

      <ComicDetailModal
        comic={editingComic}
        collections={collections}
        tags={tags}
        onClose={() => setEditingComic(null)}
        onSaved={() => refresh(false, false)}
      />
    </div>
  );
}

function filterTitle(
  filter: { status?: string; collectionId?: number; tagId?: number; query?: string },
  collections: Collection[],
  tags: Tag[]
) {
  if (filter.query) return `搜索：${filter.query}`;
  if (filter.collectionId !== undefined) {
    const found = collections.find((c) => c.id === filter.collectionId);
    return found ? found.name : "收藏夹";
  }
  if (filter.tagId !== undefined) {
    const found = tags.find((t) => t.id === filter.tagId);
    return found ? `#${found.name}` : "标签书目";
  }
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
