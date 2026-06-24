import { FolderOpen, Plus } from "lucide-react";

interface EmptyStateProps {
  onAddFiles: () => void;
  onAddFolder: () => void;
}

export function EmptyState({ onAddFiles, onAddFolder }: EmptyStateProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-6 text-muted-foreground">
      <div className="flex h-24 w-24 items-center justify-center rounded-full bg-muted">
        <FolderOpen className="h-10 w-10" />
      </div>
      <div className="text-center">
        <p className="text-lg font-medium text-foreground">Your library is empty</p>
        <p className="text-sm">Add CBZ, CBR, EPUB, PDF files or image folders to get started.</p>
      </div>
      <div className="flex gap-3">
        <button
          className="flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          onClick={onAddFiles}
        >
          <Plus className="h-4 w-4" />
          Add Files
        </button>
        <button
          className="flex items-center gap-2 rounded-md bg-secondary px-4 py-2 text-sm font-medium text-secondary-foreground hover:bg-secondary/80"
          onClick={onAddFolder}
        >
          <FolderOpen className="h-4 w-4" />
          Add Folder
        </button>
      </div>
    </div>
  );
}
