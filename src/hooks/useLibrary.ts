import { formatError } from "../lib/utils";
import { useAtom } from "jotai";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  addComic,
  cancelLibraryRefresh,
  listComics,
  refreshLibrary,
  removeComic,
  setFavorite,
} from "../services/library";
import { libraryComicsAtom, libraryFilterAtom, libraryLoadingAtom } from "../state/libraryAtom";
import { confirm, open as openDialog } from "@tauri-apps/plugin-dialog";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { LibraryScanProgress } from "../types";

const IMPORT_CONCURRENCY = 2;

export function useLibrary() {
  const [comics, setComics] = useAtom(libraryComicsAtom);
  const [filter, setFilter] = useAtom(libraryFilterAtom);
  const [loading, setLoading] = useAtom(libraryLoadingAtom);
  const [error, setError] = useState<string | null>(null);
  const [importProgress, setImportProgress] = useState<{ completed: number; total: number } | null>(null);
  const [scanProgress, setScanProgress] = useState<LibraryScanProgress | null>(null);
  const refreshRequestRef = useRef(0);
  const initialRefreshRef = useRef(false);
  const filterRef = useRef(filter);
  filterRef.current = filter;

  const refresh = useCallback(async (foreground = true, checkAvailability = true) => {
    const requestId = ++refreshRequestRef.current;
    if (foreground) setLoading(true);
    setError(null);
    try {
      if (checkAvailability) {
        setScanProgress({ completed: 0, total: 0 });
        await refreshLibrary();
      }
      const result = await listComics(filterRef.current);
      if (refreshRequestRef.current !== requestId) return;
      setComics(result);
    } catch (err) {
      if (refreshRequestRef.current === requestId) setError(formatError(err));
    } finally {
      if (checkAvailability && refreshRequestRef.current === requestId) setScanProgress(null);
      if (foreground && refreshRequestRef.current === requestId) setLoading(false);
    }
  }, [setComics, setLoading]);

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

  useEffect(() => {
    const checkAvailability = !initialRefreshRef.current;
    initialRefreshRef.current = true;
    const timer = window.setTimeout(
      () => void refresh(checkAvailability, checkAvailability),
      checkAvailability ? 0 : 250
    );
    return () => window.clearTimeout(timer);
  }, [filter, refresh]);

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
        const remaining = failures.length > 3 ? ` | +${failures.length - 3} more` : "";
        setError(`Imported ${paths.length - failures.length}/${paths.length}. Failed: ${summary}${remaining}`);
      }
    } finally {
      setImportProgress(null);
      setLoading(false);
    }
  }, [refresh, setLoading]);

  const addFiles = useCallback(async () => {
    try {
      const selected = await openDialog({
        multiple: true,
        directory: false,
        filters: [
          { name: "Comics", extensions: ["cbz", "cbr", "epub", "pdf", "zip", "rar", "7z", "cb7"] },
          { name: "All files", extensions: ["*"] },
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
        const books=await invoke<string[]>("scan_source",{path:selected}); if (!books.length) {setError("没有找到图片目录、漫画压缩包或 PDF。"); return;} await importPaths(books);
      }
    } catch (err) {
      setError(formatError(err));
    }
  }, [importPaths]);

  const handleDrop = useCallback(async (paths: string[]) => {
    try {
      const groups=await Promise.all(paths.map(path=>invoke<string[]>("scan_source",{path}))); const books=groups.flat(); if(books.length) await importPaths(books); else setError("没有识别到漫画。");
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
        if (event.payload.type === "drop" && event.payload.paths.length > 0) {
          void handleDrop(event.payload.paths);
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
      const accepted = await confirm("Remove this comic from the library?", {
        title: "Remove comic",
        kind: "warning",
      });
      if (!accepted) return;

      await removeComic(id);
      setComics((current) => current.filter((comic) => comic.id !== id));
    } catch (err) {
      setError(formatError(err));
    }
  }, [setComics]);

  const toggleFavorite = useCallback(async (id: number, favorite: boolean) => {
    setError(null);
    try {
      await setFavorite(id, favorite);
      setComics((current) =>
        current
          .map((comic) => (comic.id === id ? { ...comic, isFavorite: favorite } : comic))
          .filter((comic) => filter.status !== "favorite" || comic.isFavorite)
      );
    } catch (err) {
      setError(formatError(err));
    }
  }, [filter.status, setComics]);

  return {
    comics,
    loading,
    importProgress,
    scanProgress,
    error,
    filter,
    setFilter,
    refresh,
    cancelRefresh,
    importPaths,
    addFiles,
    addFolder,
    handleDrop,
    remove,
    toggleFavorite,
  };
}

