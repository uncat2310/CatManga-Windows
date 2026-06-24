import { cn } from "../../lib/utils";

interface ProgressBarProps {
  current: number;
  total: number;
  onSeek: (page: number) => void;
}

export function ProgressBar({ current, total, onSeek }: ProgressBarProps) {
  const progress = total > 0 ? ((current + 1) / total) * 100 : 0;

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    const page = Math.min(total - 1, Math.max(0, Math.floor(ratio * total)));
    onSeek(page);
  };

  return (
    <div
      className="group flex h-3 w-full cursor-pointer items-end bg-transparent"
      onClick={handleClick}
    >
      <div
        className="h-1.5 w-full bg-white/10 transition-[height] group-hover:h-2"
      >
        <div
          className={cn("h-full bg-primary transition-all")}
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
}
