import { Library, Heart, Clock, BookOpen, CheckCircle } from "lucide-react";
import { cn } from "../../lib/utils";
import type { ComicFilter } from "../../types";

interface CollectionSidebarProps {
  filter: ComicFilter;
  onChange: (filter: ComicFilter) => void;
}

const items: { status: ComicFilter["status"]; label: string; icon: typeof Library }[] = [
  { status: "all", label: "All Comics", icon: Library },
  { status: "reading", label: "Reading", icon: BookOpen },
  { status: "unread", label: "Unread", icon: Clock },
  { status: "finished", label: "Finished", icon: CheckCircle },
  { status: "favorite", label: "Favorites", icon: Heart },
];

export function CollectionSidebar({ filter, onChange }: CollectionSidebarProps) {
  return (
    <aside className="flex w-48 flex-col gap-1 border-r border-border bg-card p-3">
      <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Library
      </p>
      {items.map((item) => {
        const Icon = item.icon;
        const active = filter.status === item.status;
        return (
          <button
            key={item.status}
            className={cn(
              "flex items-center gap-3 rounded-md px-2 py-1.5 text-sm transition-colors",
              active
                ? "bg-secondary text-secondary-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            )}
            onClick={() => onChange({ ...filter, status: item.status })}
          >
            <Icon className="h-4 w-4" />
            {item.label}
          </button>
        );
      })}
    </aside>
  );
}
