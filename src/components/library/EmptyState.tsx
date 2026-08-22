import { FolderOpen, Plus, Sparkles } from "lucide-react";

interface EmptyStateProps {
  onAddFiles: () => void;
  onAddFolder: () => void;
}

export function EmptyState({ onAddFiles, onAddFolder }: EmptyStateProps) {
  return (
    <div className="flex min-h-[360px] flex-col items-center justify-center gap-5 text-muted-foreground">
      <div className="relative flex h-24 w-24 items-center justify-center rounded-[22px] border border-primary/25 bg-primary/10 shadow-[0_18px_34px_rgba(255,105,125,0.15)]">
        <div className="absolute inset-2 rounded-[16px] border border-dashed border-primary/35" />
        <FolderOpen className="relative h-9 w-9 text-primary" />
        <Sparkles className="absolute right-3 top-3 h-4 w-4 text-[var(--sun)]" />
      </div>
      <div className="text-center">
        <p className="text-xl font-extrabold tracking-tight text-foreground">Your shelf is waiting</p>
        <p className="mt-1 max-w-sm text-sm leading-relaxed">Add CBZ, CBR, EPUB, PDF files or an image folder to make this reading room yours.</p>
      </div>
      <div className="flex gap-3">
        <button
          className="button-primary"
          onClick={onAddFiles}
        >
          <Plus className="h-4 w-4" />
          Add Files
        </button>
        <button
          className="button-secondary"
          onClick={onAddFolder}
        >
          <FolderOpen className="h-4 w-4" />
          Add Folder
        </button>
      </div>
    </div>
  );
}
