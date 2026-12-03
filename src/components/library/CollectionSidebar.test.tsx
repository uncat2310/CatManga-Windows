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
    mocks.listCollections.mockResolvedValue([{ id: 5, name: "Shelf" }]);
    mocks.listTags.mockResolvedValue([{ id: 5, name: "Label" }]);
    mocks.createCollection.mockResolvedValue({ id: 6, name: "New shelf" });
    mocks.createTag.mockResolvedValue({ id: 6, name: "New label" });
    mocks.renameTag.mockResolvedValue(undefined);
  });

  it("routes each shared create form to its own collection or tag action", async () => {
    render(<CollectionSidebar filter={{ status: "all" }} onChange={vi.fn()} />);
    await screen.findByRole("button", { name: "Shelf" });

    fireEvent.click(screen.getByRole("button", { name: "Create collection" }));
    const collectionName = screen.getByPlaceholderText("Collection name");
    expect(collectionName).toHaveFocus();
    expect(screen.getByRole("button", { name: "Save collection" })).toBeDisabled();
    fireEvent.change(collectionName, { target: { value: "  New shelf  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save collection" }));
    await screen.findByRole("button", { name: "New shelf" });
    expect(mocks.createCollection).toHaveBeenCalledWith("New shelf");

    fireEvent.click(screen.getByRole("button", { name: "Create tag" }));
    const tagName = screen.getByPlaceholderText("Tag name");
    expect(tagName).toHaveFocus();
    fireEvent.change(tagName, { target: { value: " New label " } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await screen.findByRole("button", { name: "#New label" });
    expect(mocks.createTag).toHaveBeenCalledWith("New label");
  });

  it("preserves tag toggle, collection selection, and tag rename with overlapping ids", async () => {
    const onChange = vi.fn();
    render(<CollectionSidebar filter={{ status: "all", tagId: 5 }} onChange={onChange} />);

    fireEvent.click(await screen.findByRole("button", { name: "#Label" }));
    expect(onChange).toHaveBeenLastCalledWith({ status: "all", collectionId: undefined, tagId: undefined });
    fireEvent.click(screen.getByRole("button", { name: "Shelf" }));
    expect(onChange).toHaveBeenLastCalledWith({ status: "all", collectionId: 5, tagId: undefined });

    fireEvent.click(screen.getByRole("button", { name: "Rename Label" }));
    const name = screen.getByRole("textbox", { name: "Rename Label" });
    fireEvent.change(name, { target: { value: "  Updated label " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "#Updated label" })).toBeInTheDocument());
    expect(mocks.renameTag).toHaveBeenCalledWith(5, "Updated label");
    expect(mocks.renameCollection).not.toHaveBeenCalled();
  });
});

