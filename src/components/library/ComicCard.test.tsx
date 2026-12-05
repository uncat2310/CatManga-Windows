import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Comic } from "../../types";
import { ComicCard } from "./ComicCard";

vi.mock("../../services/reader", () => ({
  getThumbnail: vi.fn().mockResolvedValue("manga://thumb/1/300"),
}));

const comic: Comic = {
  id: 1,
  title: "Test Comic",
  author: null,
  description: null,
  coverPath: null,
  filePath: "/tmp/test.cbz",
  format: "cbz",
  pageCount: 10,
  currentPage: 0,
  isManga: false,
  isFavorite: false,
  createdAt: "2026-01-01",
  updatedAt: "2026-01-01",
  lastReadAt: null,
  isAvailable: true,
  availabilityError: null,
  tags: [],
};

describe("ComicCard", () => {
  it("keeps open, favorite, and context menu controls independent", () => {
    const onClick = vi.fn();
    const onToggleFavorite = vi.fn();
    const onOpenMenu = vi.fn();
    render(
      <ComicCard
        comic={comic}
        thumbnailSize={300}
        onClick={onClick}
        onToggleFavorite={onToggleFavorite}
        onRemove={vi.fn()}
        onOpenMenu={onOpenMenu}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "喜欢 Test Comic" }));
    expect(onToggleFavorite).toHaveBeenCalledWith(1, true);
    expect(onClick).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Test Comic 的更多操作" }));
    expect(onOpenMenu).toHaveBeenCalledOnce();
    expect(onClick).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "打开 Test Comic" }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("blocks opening an unavailable comic while keeping removal available", () => {
    const onClick = vi.fn();
    const onRemove = vi.fn();
    render(
      <ComicCard
        comic={{ ...comic, isAvailable: false, availabilityError: "File missing" }}
        thumbnailSize={300}
        onClick={onClick}
        onToggleFavorite={vi.fn()}
        onRemove={onRemove}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Test Comic 不可用" }));
    expect(onClick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "从书架移除 Test Comic" }));
    expect(onRemove).toHaveBeenCalledWith(1);
  });
});
