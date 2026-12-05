import { FilterX, FolderOpen, Plus, Search } from "lucide-react";
import { Action } from "../ui/Controls";

interface EmptyStateProps {
  onAddFiles: () => void;
  onAddFolder: () => void;
  onClear?: () => void;
  filterKind?: "search" | "filter" | "empty";
}

export function EmptyState({
  onAddFiles,
  onAddFolder,
  onClear,
  filterKind = onClear ? "search" : "empty",
}: EmptyStateProps) {
  const isFiltered = Boolean(onClear) && filterKind !== "empty";

  return (
    <div className="cm-empty">
      {filterKind === "search" ? (
        <Search aria-hidden="true" />
      ) : filterKind === "filter" ? (
        <FilterX aria-hidden="true" />
      ) : (
        <FolderOpen aria-hidden="true" />
      )}
      <h3>
        {filterKind === "search"
          ? "没有匹配的漫画"
          : filterKind === "filter"
            ? "当前分类下还没有漫画"
            : "书架还没有漫画"}
      </h3>
      <p>
        {filterKind === "search"
          ? "换个关键词试试，或清除当前搜索条件。"
          : filterKind === "filter"
            ? "可以切换回全部漫画，或将漫画添加到此分类。"
            : "添加漫画文件、选择包含多本漫画的目录，或直接把文件拖入窗口。"}
      </p>
      <div className="cm-empty-actions">
        {isFiltered && onClear ? (
          <Action onClick={onClear}>
            {filterKind === "search" ? "清除搜索" : "查看全部漫画"}
          </Action>
        ) : (
          <>
            <Action tone="primary" onClick={onAddFolder}>
              <FolderOpen aria-hidden="true" />
              添加目录
            </Action>
            <Action onClick={onAddFiles}>
              <Plus aria-hidden="true" />
              添加文件
            </Action>
          </>
        )}
      </div>
    </div>
  );
}
