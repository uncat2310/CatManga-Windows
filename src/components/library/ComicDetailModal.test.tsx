import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Comic } from "../../types";
import { ComicDetailModal } from "./ComicDetailModal";

const mocks = vi.hoisted(() => ({
  getComicCollectionIds: vi.fn(),
  updateComicMetadata: vi.fn(),
  moveComicsToCollection: vi.fn(),
  setComicTags: vi.fn(),
  revealComicInExplorer: vi.fn(),
}));

vi.mock("../../services/library", () => mocks);

const comic: Comic = {
  id: 9,
  title: "Original Title",
  author: "Old Author",
  description: "Old desc",
  coverPath: null,
  filePath: "D:\\Manga\\Book9.cbz",
  format: "cbz",
  pageCount: 40,
  currentPage: 5,
  isManga: false,
  isFavorite: false,
  createdAt: "2026-01-01",
  updatedAt: "2026-01-01",
  lastReadAt: "2026-01-02",
  isAvailable: true,
  availabilityError: null,
  tags: ["Action"],
};

describe("ComicDetailModal", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getComicCollectionIds.mockResolvedValue([2]);
    mocks.updateComicMetadata.mockResolvedValue({ ...comic, title: "Updated Title" });
    mocks.moveComicsToCollection.mockResolvedValue(undefined);
    mocks.setComicTags.mockResolvedValue(undefined);
    mocks.revealComicInExplorer.mockResolvedValue(undefined);
  });

  it("edits metadata, tags, and manga direction and reveals file in explorer", async () => {
    const onClose = vi.fn();
    const onSaved = vi.fn().mockResolvedValue(undefined);

    render(
      <ComicDetailModal
        comic={comic}
        collections={[{ id: 2, name: "Shelf A", createdAt: "2026-01-01" }]}
        tags={[
          { id: 10, name: "Action", createdAt: "2026-01-01" },
          { id: 11, name: "Slice", createdAt: "2026-01-01" },
        ]}
        onClose={onClose}
        onSaved={onSaved}
      />
    );

    await waitFor(() => expect(mocks.getComicCollectionIds).toHaveBeenCalledWith(9));

    fireEvent.click(screen.getByRole("button", { name: "定位文件" }));
    expect(mocks.revealComicInExplorer).toHaveBeenCalledWith(9);

    fireEvent.change(screen.getByDisplayValue("Original Title"), { target: { value: "Updated Title" } });
    fireEvent.click(screen.getByRole("button", { name: "#Slice" }));
    fireEvent.click(screen.getByLabelText(/日漫阅读方向/));
    fireEvent.click(screen.getByRole("button", { name: "保存修改" }));

    await waitFor(() =>
      expect(mocks.updateComicMetadata).toHaveBeenCalledWith({
        id: 9,
        title: "Updated Title",
        author: "Old Author",
        description: "Old desc",
        isManga: true,
      })
    );
    expect(mocks.moveComicsToCollection).toHaveBeenCalledWith([9], 2);
    expect(mocks.setComicTags).toHaveBeenCalledWith(9, [10, 11]);
    expect(onSaved).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });
});
