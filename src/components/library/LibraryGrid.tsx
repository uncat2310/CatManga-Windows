import { useCallback } from "react";
import { Library } from "lucide-react";
import { useLibrary } from "../../hooks/useLibrary";
import { CollectionSidebar } from "./CollectionSidebar";
import { ComicCard } from "./ComicCard";
import { EmptyState } from "./EmptyState";

interface LibraryGridProps {
  onOpenComic: (id: number) => void;
}

export function LibraryGrid({ onOpenComic }: LibraryGridProps) {
  const {
    comics,
    loading,
    error,
    filter,
    setFilter,
    addFiles,
    addFolder,
    handleDrop,
    remove,
    toggleFavorite,
  } = useLibrary();

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const items = Array.from(e.dataTransfer.files);
      const paths = items.map((f) => (f as unknown as { path: string }).path).filter(Boolean);
      if (paths.length) handleDrop(paths);
    },
    [handleDrop]
  );

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
  }, []);

  return (
    <div className="flex h-full w-full overflow-hidden">
      <CollectionSidebar filter={filter} onChange={setFilter} />
      <div
        className="flex flex-1 flex-col bg-background"
        onDrop={onDrop}
        onDragOver={onDragOver}
      >
        <header className="flex items-center justify-between border-b border-border px-6 py-3">
          <div className="flex items-center gap-2">
            <Library className="h-5 w-5 text-primary" />
            <h1 className="text-lg font-semibold">MangaViewer</h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
              onClick={addFiles}
            >
              Add Files
            </button>
            <button
              className="rounded-md bg-secondary px-3 py-1.5 text-sm font-medium text-secondary-foreground hover:bg-secondary/80"
              onClick={addFolder}
            >
              Add Folder
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-6">
          {error && (
            <div className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          )}
          {loading ? (
            <div className="flex h-full items-center justify-center text-muted-foreground">
              Loading...
            </div>
          ) : comics.length === 0 ? (
            <EmptyState onAddFiles={addFiles} onAddFolder={addFolder} />
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {comics.map((comic) => (
                <ComicCard
                  key={comic.id}
                  comic={comic}
                  onClick={() => onOpenComic(comic.id)}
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
