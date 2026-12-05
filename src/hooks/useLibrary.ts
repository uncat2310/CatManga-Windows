import { formatError } from "../lib/utils";
import { invalidateComicImageCache } from "../lib/imageCache";
import { useAtom } from "jotai";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  addComic,
  addLibraryFolder,
  cancelLibraryRefresh,
  getLibraryStats,
  listComics,
  refreshLibrary,
  removeComic,
  setFavorite,
  syncLibraryFolders,
} from "../services/library";
import { libraryComicsAtom, libraryFilterAtom, libraryLoadingAtom } from "../state/libraryAtom";
import { settingsAtom } from "../state/settingsAtom";
import { confirm, open as openDialog } from "@tauri-apps/plugin-dialog";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { LibraryScanProgress, LibraryStats } from "../types";

const IMPORT_CONCURRENCY = 4;
const FOCUS_SYNC_COOLDOWN_MS = 30_000;

export function useLibrary() {
  const [comics, setComics] = useAtom(libraryComicsAtom);
  const [filter, setFilter] = useAtom(libraryFilterAtom);
  const [loading, setLoading] = useAtom(libraryLoadingAtom);
  const [settings] = useAtom(settingsAtom);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [importProgress, setImportProgress] = useState<{ completed: number; total: number } | null>(null);
  const [scanProgress, setScanProgress] = useState<LibraryScanProgress | null>(null);
  const [stats, setStats] = useState<LibraryStats | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);

  const refreshRequestRef = useRef(0);
  const initialRefreshRef = useRef(false);
  const lastSyncAtRef = useRef(0);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const filterRef = useRef(filter);
  filterRef.current = filter;

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => {
      setNotice(null);
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const refreshStats = useCallback(async () => {
    try {
      const next = await getLibraryStats();
      setStats(next);
    } catch {
      // ignore stats errors in mock/non-tauri tests
    }
  }, []);

  const fetchShelf = useCallback(async (requestId: number) => {
    const [result, nextStats] = await Promise.all([
      listComics(filterRef.current),
      getLibraryStats().catch(() => null),
    ]);
    if (refreshRequestRef.current !== requestId) return;
    setComics(result);
    if (nextStats) setStats(nextStats);
  }, [setComics]);

  const refresh = useCallback(
    async (foreground = false, checkAvailability = true, announce = false) => {
      const requestId = ++refreshRequestRef.current;
      if (foreground) setLoading(true);
      if (checkAvailability) setSyncing(true);
      setError(null);
      try {
        // Show current database contents right away before running filesystem scans.
        if (checkAvailability) {
          await fetchShelf(requestId);
          setScanProgress({ completed: 0, total: 0 });
          const scanResult = await refreshLibrary();
          lastSyncAtRef.current = Date.now();
          const added = scanResult.added ?? 0;
          if (added > 0) {
            showNotice(`已发现并导入 ${added} 本新漫画`);
          } else if (announce && !scanResult.cancelled) {
            showNotice("书库刷新完成，已是最新");
          }
        }
        await fetchShelf(requestId);
      } catch (err) {
        if (refreshRequestRef.current === requestId) setError(formatError(err));
      } finally {
        if (checkAvailability) {
          setScanProgress(null);
          setSyncing(false);
        }
        if (foreground && refreshRequestRef.current === requestId) setLoading(false);
      }
    },
    [fetchShelf, setLoading, showNotice]
  );

  const syncWatchedFolders = useCallback(async () => {
    if (!isTauri()) return;
    lastSyncAtRef.current = Date.now();
    setSyncing(true);
    try {
      const result = await syncLibraryFolders();
      const added = result.added ?? 0;
      if (added > 0) {
        const requestId = ++refreshRequestRef.current;
        await fetchShelf(requestId);
        showNotice(`已自动发现并导入 ${added} 本新漫画`);
      }
    } catch {
      // keep background sync silent on transient FS errors
    } finally {
      setSyncing(false);
    }
  }, [fetchShelf, showNotice]);

  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    void listen<LibraryScanProgress>("library-scan-progress", (event) => {
      if (!cancelled) setScanProgress(event.payload);
    }).then((stopListening) => {
      if (cancelled) stopListening();
      else unlisten = stopListening;
    }).catch((reason) => {
      if (!cancelled) setError(formatError(reason));
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  const cancelRefresh = useCallback(async () => {
    try {
      await cancelLibraryRefresh();
    } catch (reason) {
      setError(formatError(reason));
    }
  }, []);

  // Initial startup load + non-blocking startup scan; subsequent filter changes only query SQLite.
  useEffect(() => {
    const isInitial = !initialRefreshRef.current;
    initialRefreshRef.current = true;
    const timer = window.setTimeout(
      () => void refresh(false, isInitial, false),
      isInitial ? 0 : 200
    );
    return () => window.clearTimeout(timer);
  }, [filter, refresh]);

  // Periodic background auto-scan of watched folders.
  useEffect(() => {
    if (!isTauri()) return;
    const minutes = settings.autoScanInterval;
    if (!minutes || minutes <= 0) return;
    const intervalId = window.setInterval(() => {
      void syncWatchedFolders();
    }, minutes * 60_000);
    return () => window.clearInterval(intervalId);
  }, [settings.autoScanInterval, syncWatchedFolders]);

  // Gentle auto-scan when returning to the window after adding files externally.
  useEffect(() => {
    const onChanged = () => {
      void refresh(false, false);
    };
    window.addEventListener("catmanga:library-changed", onChanged);
    if (!isTauri()) {
      return () => window.removeEventListener("catmanga:library-changed", onChanged);
    }
    const onFocus = () => {
      if (Date.now() - lastSyncAtRef.current < FOCUS_SYNC_COOLDOWN_MS) return;
      void syncWatchedFolders();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("catmanga:library-changed", onChanged);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh, syncWatchedFolders]);

  const importPaths = useCallback(async (paths: string[]) => {
    const failures: string[] = [];
    let completed = 0;

    setLoading(true);
    setError(null);
    setImportProgress({ completed: 0, total: paths.length });
    try {
      for (let offset = 0; offset < paths.length; offset += IMPORT_CONCURRENCY) {
        await Promise.all(paths.slice(offset, offset + IMPORT_CONCURRENCY).map(async (path) => {
          try {
            await addComic({ path, collectionId: filterRef.current.collectionId });
          } catch (err) {
            failures.push(`${path}: ${formatError(err)}`);
          } finally {
            completed += 1;
            setImportProgress({ completed, total: paths.length });
          }
        }));
      }

      await refresh(false, false);

      if (failures.length > 0) {
        const summary = failures.slice(0, 3).join(" | ");
        const remaining = failures.length > 3 ? ` 等共 ${failures.length} 项失败` : "";
        setError(`已导入 ${paths.length - failures.length}/${paths.length} 本。失败：${summary}${remaining}`);
      } else if (paths.length > 0) {
        showNotice(`已导入 ${paths.length} 本漫画`);
      }
    } finally {
      setImportProgress(null);
      setLoading(false);
    }
  }, [refresh, setLoading, showNotice]);

  const addFiles = useCallback(async () => {
    try {
      const selected = await openDialog({
        multiple: true,
        directory: false,
        filters: [
          { name: "漫画文件", extensions: ["cbz", "cbr", "epub", "pdf", "zip", "rar", "7z", "cb7"] },
          { name: "所有文件", extensions: ["*"] },
        ],
      });
      if (selected && Array.isArray(selected)) {
        await importPaths(selected);
      }
    } catch (err) {
      setError(formatError(err));
    }
  }, [importPaths]);

  const addFolder = useCallback(async () => {
    try {
      const selected = await openDialog({
        multiple: false,
        directory: true,
      });
      if (selected && typeof selected === "string") {
        // Remember this folder so startup, periodic auto-scan, and Refresh automatically pick up new comics.
        await addLibraryFolder(selected, filterRef.current.collectionId).catch(() => undefined);
        const books = await invoke<string[]>("scan_source", { path: selected });
        if (!books.length) {
          showNotice("已记住此书库目录，后续放入新漫画将自动导入");
          return;
        }
        await importPaths(books);
      }
    } catch (err) {
      setError(formatError(err));
    }
  }, [importPaths, showNotice]);

  const handleDrop = useCallback(async (paths: string[]) => {
    try {
      const groups = await Promise.all(paths.map((path) => invoke<string[]>("scan_source", { path })));
      const books = groups.flat();
      if (books.length) await importPaths(books);
      else setError("拖入的内容中未识别到可读漫画。");
    } catch (err) {
      setError(formatError(err));
    }
  }, [importPaths]);

  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    void getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type === "enter" || event.payload.type === "over") {
          setIsDraggingFiles(true);
        } else if (event.payload.type === "leave") {
          setIsDraggingFiles(false);
        } else if (event.payload.type === "drop") {
          setIsDraggingFiles(false);
          if (event.payload.paths.length > 0) {
            void handleDrop(event.payload.paths);
          }
        }
      })
      .then((stopListening) => {
        if (cancelled) stopListening();
        else unlisten = stopListening;
      })
      .catch((err) => {
        if (!cancelled) setError(formatError(err));
      });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [handleDrop]);

  const remove = useCallback(async (id: number) => {
    setError(null);
    try {
      const accepted = await confirm("从书架移除这本漫画？不会删除本地原文件。", {
        title: "移除漫画",
        kind: "warning",
      });
      if (!accepted) return;

      await removeComic(id);
      invalidateComicImageCache(id);
      setComics((current) => current.filter((comic) => comic.id !== id));
      void refreshStats();
    } catch (err) {
      setError(formatError(err));
    }
  }, [refreshStats, setComics]);

  const toggleFavorite = useCallback(async (id: number, favorite: boolean) => {
    setError(null);
    try {
      await setFavorite(id, favorite);
      setComics((current) =>
        current
          .map((comic) => (comic.id === id ? { ...comic, isFavorite: favorite } : comic))
          .filter((comic) => filter.status !== "favorite" || comic.isFavorite)
      );
      void refreshStats();
    } catch (err) {
      setError(formatError(err));
    }
  }, [filter.status, refreshStats, setComics]);

  return {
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
    refresh,
    syncWatchedFolders,
    refreshStats,
    cancelRefresh,
    importPaths,
    addFiles,
    addFolder,
    handleDrop,
    remove,
    toggleFavorite,
  };
}
