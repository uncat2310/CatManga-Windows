import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultSettings } from "../../state/settingsAtom";
import { SettingsPanel } from "./SettingsPanel";

const mocks = vi.hoisted(() => ({
  saveDialog: vi.fn(),
  openDialog: vi.fn(),
  backupLibrary: vi.fn(),
  listLibraryFolders: vi.fn(),
  addLibraryFolder: vi.fn(),
  removeLibraryFolder: vi.fn(),
  syncLibraryFolders: vi.fn(),
}));

vi.mock("../../hooks/useSettings", () => ({
  useSettings: () => ({
    settings: defaultSettings,
    updateSettings: vi.fn().mockResolvedValue(undefined),
    error: null,
  }),
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({ save: mocks.saveDialog, open: mocks.openDialog }));
vi.mock("../../services/settings", () => ({ backupLibrary: mocks.backupLibrary }));
vi.mock("../../services/library", () => ({
  listLibraryFolders: mocks.listLibraryFolders,
  addLibraryFolder: mocks.addLibraryFolder,
  removeLibraryFolder: mocks.removeLibraryFolder,
  syncLibraryFolders: mocks.syncLibraryFolders,
}));

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open settings</button>
      <SettingsPanel open={open} onClose={() => setOpen(false)} />
    </>
  );
}

describe("SettingsPanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.listLibraryFolders.mockResolvedValue([]);
    mocks.syncLibraryFolders.mockResolvedValue({ completed: 0, total: 0, added: 0, cancelled: false });
  });

  it("traps focus and restores it after closing", () => {
    render(<Harness />);
    const launcher = screen.getByRole("button", { name: "Open settings" });
    launcher.focus();
    fireEvent.click(launcher);

    const close = screen.getByRole("button", { name: "关闭设置" });
    const lastControl = screen.getByRole("button", { name: "备份" });
    expect(close).toHaveFocus();

    close.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(lastControl).toHaveFocus();

    fireEvent.keyDown(document, { key: "Tab" });
    expect(close).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(launcher).toHaveFocus();
  });

  it("creates a database backup at the selected destination", async () => {
    mocks.saveDialog.mockResolvedValue("/tmp/library.sqlite3");
    mocks.backupLibrary.mockResolvedValue(undefined);
    render(<SettingsPanel open onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "备份" }));
    await waitFor(() => {
      expect(mocks.backupLibrary).toHaveBeenCalledWith("/tmp/library.sqlite3");
    });
    expect(screen.getByText("书库备份已创建")).toBeInTheDocument();
  });

  it("lists, adds, and removes watched library folders", async () => {
    mocks.listLibraryFolders.mockResolvedValue([
      { id: 1, path: "\\\\?\\D:\\Manga", collectionId: null, createdAt: "2026-01-01" },
    ]);
    mocks.openDialog.mockResolvedValue("D:\\NewManga");
    mocks.addLibraryFolder.mockResolvedValue({
      id: 2,
      path: "\\\\?\\D:\\NewManga",
      collectionId: null,
      createdAt: "2026-01-02",
    });
    mocks.syncLibraryFolders.mockResolvedValue({ completed: 3, total: 3, added: 3, cancelled: false });
    mocks.removeLibraryFolder.mockResolvedValue(undefined);

    render(<SettingsPanel open onClose={vi.fn()} />);

    expect(await screen.findByText("D:\\Manga")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "添加监控目录" }));
    expect(await screen.findByText("D:\\NewManga")).toBeInTheDocument();
    expect(screen.getByText("已添加目录并导入 3 本新漫画")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "取消监控 D:\\Manga" }));
    await waitFor(() => expect(mocks.removeLibraryFolder).toHaveBeenCalledWith(1));
  });
});
