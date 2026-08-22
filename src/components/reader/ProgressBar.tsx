import { cn } from "../../lib/utils";

interface ProgressBarProps {
  current: number;
  total: number;
  onSeek: (page: number) => void;
  disabled?: boolean;
}

export function ProgressBar({ current, total, onSeek, disabled = false }: ProgressBarProps) {
  const progress = total > 0 ? ((current + 1) / total) * 100 : 0;

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (disabled) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    const page = Math.min(total - 1, Math.max(0, Math.floor(ratio * total)));
    onSeek(page);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      onSeek(Math.max(0, current - 1));
    } else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      onSeek(Math.min(total - 1, current + 1));
    } else if (event.key === "Home") {
      event.preventDefault();
      onSeek(0);
    } else if (event.key === "End") {
      event.preventDefault();
      onSeek(Math.max(0, total - 1));
    }
  };

  return (
    <div
      className="group flex h-3 w-full cursor-pointer items-end bg-transparent"
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      aria-label="Reading progress"
      aria-valuemin={1}
      aria-valuemax={Math.max(1, total)}
      aria-valuenow={Math.min(Math.max(1, current + 1), Math.max(1, total))}
      aria-valuetext={`Page ${current + 1} of ${total}`}
    >
      <div
        className="h-1.5 w-full bg-white/15 shadow-[0_0_12px_rgba(0,0,0,0.25)] transition-[height] group-hover:h-2"
      >
        <div
          className={cn("h-full bg-[var(--mint)] shadow-[0_0_12px_var(--mint)] transition-all")}
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
}
