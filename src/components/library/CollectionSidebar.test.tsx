import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CollectionSidebar } from "./CollectionSidebar";

const mocks = vi.hoisted(() => ({
  createCollection: vi.fn(),
  createTag: vi.fn(),
  deleteCollection: vi.fn(),
  deleteTag: vi.fn(),
  listCollections: vi.fn(),
  listTags: vi.fn(),
  renameCollection: vi.fn(),
  renameTag: vi.fn(),
  confirm: vi.fn(),
}));

vi.mock("../../services/library", () => mocks);
vi.mock("@tauri-apps/plugin-dialog", () => ({ confirm: mocks.confirm }));

describe("CollectionSidebar", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.listCollections.mockResolvedValue([{ id: 5, name: "Shelf", createdAt: "2026-01-01" }]);
    mocks.listTags.mockResolvedValue([{ id: 5, name: "Label", createdAt: "2026-01-01" }]);
    mocks.createCollection.mockResolvedValue({ id: 6, name: "New shelf", createdAt: "2026-01-01" });
    mocks.createTag.mockResolvedValue({ id: 6, name: "New label", createdAt: "2026-01-01" });
    mocks.renameTag.mockResolvedValue(undefined);
  });

  it("routes each shared create form to its own collection or tag action", async () => {
    render(<CollectionSidebar filter={{ status: "all" }} onChange={vi.fn()} />);
    await screen.findByRole("button", { name: "Shelf" });

    fireEvent.click(screen.getByRole("button", { name: "新建收藏夹" }));
    const collectionName = screen.getByPlaceholderText("收藏夹名称");
    expect(collectionName).toHaveFocus();
    expect(screen.getByRole("button", { name: "保存收藏夹" })).toBeDisabled();
    fireEvent.change(collectionName, { target: { value: "  New shelf  " } });
    fireEvent.click(screen.getByRole("button", { name: "保存收藏夹" }));
    await screen.findByRole("button", { name: "New shelf" });
    expect(mocks.createCollection).toHaveBeenCalledWith("New shelf");

    fireEvent.click(screen.getByRole("button", { name: "新建标签" }));
    const tagName = screen.getByPlaceholderText("标签名称");
    expect(tagName).toHaveFocus();
    fireEvent.change(tagName, { target: { value: " New label " } });
    fireEvent.click(screen.getByRole("button", { name: "添加" }));
    await screen.findByRole("button", { name: "#New label" });
    expect(mocks.createTag).toHaveBeenCalledWith("New label");
  });

  it("preserves tag toggle, collection selection, tag rename, and displays counts", async () => {
    const onChange = vi.fn();
    render(
      <CollectionSidebar
        filter={{ status: "all", tagId: 5 }}
        onChange={onChange}
        stats={{
          all: 12,
          reading: 3,
          unread: 7,
          finished: 2,
          favorite: 4,
          collections: [{ id: 5, count: 6 }],
          tags: [{ id: 5, count: 9 }],
        }}
      />
    );

    const tagBtn = await screen.findByRole("button", { name: /#Label/ });
    expect(tagBtn).toHaveTextContent("9");
    expect(screen.getByRole("button", { name: /全部漫画/ })).not.toHaveClass("bg-[var(--cm-selected)]");

    fireEvent.click(tagBtn);
    expect(onChange).toHaveBeenLastCalledWith({ status: "all", collectionId: undefined, tagId: undefined });
    fireEvent.click(screen.getByRole("button", { name: /^Shelf/ }));
    expect(onChange).toHaveBeenLastCalledWith({ status: "all", collectionId: 5, tagId: undefined });

    fireEvent.click(screen.getByRole("button", { name: "重命名 Label" }));
    const name = screen.getByRole("textbox", { name: "重命名 Label" });
    fireEvent.change(name, { target: { value: "  Updated label " } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /#Updated label/ })).toBeInTheDocument());
    expect(mocks.renameTag).toHaveBeenCalledWith(5, "Updated label");
    expect(mocks.renameCollection).not.toHaveBeenCalled();
  });
});
