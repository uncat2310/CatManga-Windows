import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Comic } from "../../types";
import { LibraryGrid } from "./LibraryGrid";

const mocks = vi.hoisted(() => ({
  useLibrary: vi.fn(),
  listCollections: vi.fn(),
  listTags: vi.fn(),
  moveComicsToCollection: vi.fn(),
  addTagToComics: vi.fn(),
  removeTagFromComics: vi.fn(),
  setComicsReadState: vi.fn(),
  removeComics: vi.fn(),
  revealComicInExplorer: vi.fn(),
  updateComicMetadata: vi.fn(),
  getComicCollectionIds: vi.fn(),
  setComicTags: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("../../hooks/useLibrary", () => ({ useLibrary: mocks.useLibrary }));
vi.mock("../../services/library", () => ({
  listCollections: mocks.listCollections,
  listTags: mocks.listTags,
  moveComicsToCollection: mocks.moveComicsToCollection,
  addTagToComics: mocks.addTagToComics,
  removeTagFromComics: mocks.removeTagFromComics,
  setComicsReadState: mocks.setComicsReadState,
  removeComics: mocks.removeComics,
  revealComicInExplorer: mocks.revealComicInExplorer,
  updateComicMetadata: mocks.updateComicMetadata,
  getComicCollectionIds: mocks.getComicCollectionIds,
  setComicTags: mocks.setComicTags,
}));
vi.mock("./CollectionSidebar", () => ({ CollectionSidebar: () => <aside /> }));
vi.mock("./ComicCard", () => ({
  ComicCard: ({ comic }: { comic: Comic }) => <div>{comic.title}</div>,
}));

const comic = (id: number): Comic => ({
  id,
  title: `Comic ${id}`,
  author: null,
  description: null,
  coverPath: null,
  filePath: `/tmp/${id}.cbz`,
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
  tags: ["Existing"],
});

describe("LibraryGrid", () => {
  beforeEach(() => {
    mocks.refresh.mockResolvedValue(undefined);
    mocks.listCollections.mockResolvedValue([{ id: 3, name: "精选", createdAt: "2026-01-01" }]);
    mocks.listTags.mockResolvedValue([{ id: 5, name: "Existing", createdAt: "2026-01-01" }]);
    mocks.removeTagFromComics.mockResolvedValue(undefined);
    mocks.setComicsReadState.mockResolvedValue(undefined);
    mocks.removeComics.mockResolvedValue(undefined);
    mocks.useLibrary.mockReturnValue({
      comics: [comic(1), comic(2)],
      loading: false,
      stats: null,
      isDraggingFiles: false,
      error: null,
      filter: { status: "all", sortBy: "added", sortOrder: "desc" },
      setFilter: vi.fn(),
      addFiles: vi.fn(),
      addFolder: vi.fn(),
      importPaths: vi.fn(),
      refresh: mocks.refresh,
      cancelRefresh: vi.fn(),
      remove: vi.fn(),
      toggleFavorite: vi.fn(),
    });
  });

  it("opens batch action bar and removes a tag from all visible selected comics", async () => {
    render(<LibraryGrid onOpenComic={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "批量选择漫画" }));
    fireEvent.click(screen.getByRole("button", { name: "全选当前列表" }));
    const tagTrigger = await screen.findByRole("combobox", { name: "编辑已选漫画的标签" });
    fireEvent.keyDown(tagTrigger, { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "移除 #Existing" }));

    await waitFor(() => expect(mocks.removeTagFromComics).toHaveBeenCalledWith([1, 2], 5));
    expect(mocks.refresh).toHaveBeenCalledWith(false, false);
  });

  it("marks all visible selected comics as finished via unified Choice menu", async () => {
    render(<LibraryGrid onOpenComic={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "批量选择漫画" }));
    fireEvent.click(screen.getByRole("button", { name: "全选当前列表" }));
    const statusTrigger = screen.getByRole("combobox", { name: "设置已选漫画的阅读状态" });
    fireEvent.keyDown(statusTrigger, { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "标记为已读完" }));

    await waitFor(() => expect(mocks.setComicsReadState).toHaveBeenCalledWith([1, 2], "finished"));
    expect(mocks.refresh).toHaveBeenCalledWith(false, false);
  });

  it("shows the active collection name in the shelf heading", async () => {
    mocks.useLibrary.mockReturnValue({
      comics: [comic(1)],
      loading: false,
      stats: null,
      isDraggingFiles: false,
      error: null,
      filter: { status: "all", collectionId: 3, sortBy: "added", sortOrder: "desc" },
      setFilter: vi.fn(),
      addFiles: vi.fn(),
      addFolder: vi.fn(),
      importPaths: vi.fn(),
      refresh: mocks.refresh,
      cancelRefresh: vi.fn(),
      remove: vi.fn(),
      toggleFavorite: vi.fn(),
    });

    render(<LibraryGrid onOpenComic={vi.fn()} />);
    expect(await screen.findByRole("heading", { name: "精选" })).toBeInTheDocument();
  });
});
