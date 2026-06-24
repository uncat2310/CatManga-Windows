import { useAtom } from "jotai";
import { useCallback, useEffect, useState } from "react";
import { listComics, addComic, removeComic, setFavorite } from "../services/library";
import { libraryComicsAtom, libraryFilterAtom, libraryLoadingAtom } from "../state/libraryAtom";
import { confirm, open as openDialog } from "@tauri-apps/plugin-dialog";

export function useLibrary() {
  const [comics, setComics] = useAtom(libraryComicsAtom);
  const [filter, setFilter] = useAtom(libraryFilterAtom);
  const [loading, setLoading] = useAtom(libraryLoadingAtom);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listComics(filter);
      setComics(result);
    } catch (err) {
      setError(formatError(err));
    } finally {
      setLoading(false);
    }
  }, [filter, setComics, setLoading]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const addFiles = useCallback(async () => {
    try {
      const selected = await openDialog({
        multiple: true,
        directory: false,
        filters: [
          { name: "Comics", extensions: ["cbz", "cbr", "epub", "pdf", "zip", "rar"] },
          { name: "All files", extensions: ["*"] },
        ],
      });
      if (selected && Array.isArray(selected)) {
        setLoading(true);
        setError(null);
        for (const path of selected) {
          await addComic({ path });
        }
        await refresh();
      }
    } catch (err) {
      setError(formatError(err));
    } finally {
      setLoading(false);
    }
  }, [refresh, setLoading]);

  const addFolder = useCallback(async () => {
    try {
      const selected = await openDialog({
        multiple: false,
        directory: true,
      });
      if (selected && typeof selected === "string") {
        setLoading(true);
        setError(null);
        await addComic({ path: selected });
        await refresh();
      }
    } catch (err) {
      setError(formatError(err));
    } finally {
      setLoading(false);
    }
  }, [refresh, setLoading]);

  const handleDrop = useCallback(async (paths: string[]) => {
    setLoading(true);
    setError(null);
    try {
      for (const path of paths) {
        await addComic({ path });
      }
      await refresh();
    } catch (err) {
      setError(formatError(err));
    } finally {
      setLoading(false);
    }
  }, [refresh, setLoading]);

  const remove = useCallback(async (id: number) => {
    setError(null);
    try {
      const accepted = await confirm("Remove this comic from the library?", {
        title: "Remove comic",
        kind: "warning",
      });
      if (!accepted) return;

      setLoading(true);
      await removeComic(id);
      await refresh();
    } catch (err) {
      setError(formatError(err));
    } finally {
      setLoading(false);
    }
  }, [refresh]);

  const toggleFavorite = useCallback(async (id: number, favorite: boolean) => {
    setError(null);
    try {
      await setFavorite(id, favorite);
      await refresh();
    } catch (err) {
      setError(formatError(err));
    }
  }, [refresh]);

  return {
    comics,
    loading,
    error,
    filter,
    setFilter,
    refresh,
    addFiles,
    addFolder,
    handleDrop,
    remove,
    toggleFavorite,
  };
}

function formatError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return "Unexpected error";
}
