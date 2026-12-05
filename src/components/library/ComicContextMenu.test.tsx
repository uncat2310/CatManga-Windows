import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Comic } from "../../types";
import { ComicContextMenu } from "./ComicContextMenu";

const sampleComic: Comic = {
  id: 7,
  title: "Sample Manga",
  author: "Author",
  description: null,
  coverPath: null,
  filePath: "D:\\Manga\\Sample.cbz",
  format: "cbz",
  pageCount: 24,
  currentPage: 3,
  isManga: true,
  isFavorite: false,
  createdAt: "2026-01-01",
  updatedAt: "2026-01-01",
  lastReadAt: "2026-01-02",
  isAvailable: true,
  availabilityError: null,
  tags: [],
};

describe("ComicContextMenu", () => {
  it("supports keyboard navigation, Escape close, and triggers menu actions", () => {
    const onClose = vi.fn();
    const onOpen = vi.fn();
    const onEdit = vi.fn();
    const onToggleFavorite = vi.fn();
    const onSetReadState = vi.fn();
    const onReveal = vi.fn();
    const onRemove = vi.fn();

    render(
      <ComicContextMenu
        state={{ comic: sampleComic, x: 100, y: 120 }}
        onClose={onClose}
        onOpen={onOpen}
        onEdit={onEdit}
        onToggleFavorite={onToggleFavorite}
        onSetReadState={onSetReadState}
        onReveal={onReveal}
        onRemove={onRemove}
      />
    );

    const openItem = screen.getByRole("menuitem", { name: "继续阅读" });
    const editItem = screen.getByRole("menuitem", { name: "详情与编辑" });
    const removeItem = screen.getByRole("menuitem", { name: "从书架移除" });

    expect(openItem).toHaveFocus();
    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(editItem).toHaveFocus();
    fireEvent.keyDown(window, { key: "End" });
    expect(removeItem).toHaveFocus();
    fireEvent.keyDown(window, { key: "Home" });
    expect(openItem).toHaveFocus();

    fireEvent.click(screen.getByRole("menuitem", { name: "在资源管理器中显示" }));
    expect(onReveal).toHaveBeenCalledWith(sampleComic);
    expect(onClose).toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
