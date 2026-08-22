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
    mocks.listCollections.mockResolvedValue([]);
    mocks.listTags.mockResolvedValue([{ id: 5, name: "Existing", createdAt: "2026-01-01" }]);
    mocks.removeTagFromComics.mockResolvedValue(undefined);
    mocks.setComicsReadState.mockResolvedValue(undefined);
    mocks.removeComics.mockResolvedValue(undefined);
    mocks.useLibrary.mockReturnValue({
      comics: [comic(1), comic(2)],
      loading: false,
      error: null,
      filter: { status: "all", sortBy: "added", sortOrder: "desc" },
      setFilter: vi.fn(),
      addFiles: vi.fn(),
      addFolder: vi.fn(),
      refresh: mocks.refresh,
      remove: vi.fn(),
      toggleFavorite: vi.fn(),
    });
  });

  it("removes a tag from all visible selected comics", async () => {
    render(<LibraryGrid onOpenComic={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Select comics" }));
    fireEvent.click(screen.getByRole("button", { name: "Select all visible comics" }));
    const tagMenu = await screen.findByRole("combobox", { name: "Edit tags on selected comics" });
    fireEvent.change(tagMenu, { target: { value: "remove:5" } });

    await waitFor(() => expect(mocks.removeTagFromComics).toHaveBeenCalledWith([1, 2], 5));
    expect(mocks.refresh).toHaveBeenCalledWith(false, false);
  });

  it("marks all visible selected comics as finished", async () => {
    render(<LibraryGrid onOpenComic={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Select comics" }));
    fireEvent.click(screen.getByRole("button", { name: "Select all visible comics" }));
    fireEvent.change(
      screen.getByRole("combobox", { name: "Set reading state on selected comics" }),
      { target: { value: "finished" } }
    );

    await waitFor(() => expect(mocks.setComicsReadState).toHaveBeenCalledWith([1, 2], "finished"));
    expect(mocks.refresh).toHaveBeenCalledWith(false, false);
  });
});
