import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { defaultSettings } from "../../state/settingsAtom";
import { SettingsPanel } from "./SettingsPanel";

const mocks = vi.hoisted(() => ({
  saveDialog: vi.fn(),
  backupLibrary: vi.fn(),
}));

vi.mock("../../hooks/useSettings", () => ({
  useSettings: () => ({
    settings: defaultSettings,
    updateSettings: vi.fn().mockResolvedValue(undefined),
    error: null,
  }),
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({ save: mocks.saveDialog }));
vi.mock("../../services/settings", () => ({ backupLibrary: mocks.backupLibrary }));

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
  it("traps focus and restores it after closing", () => {
    render(<Harness />);
    const launcher = screen.getByRole("button", { name: "Open settings" });
    launcher.focus();
    fireEvent.click(launcher);

    const close = screen.getByRole("button", { name: "Close settings" });
    const lastControl = screen.getByRole("button", { name: "Back Up" });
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

    fireEvent.click(screen.getByRole("button", { name: "Back Up" }));
    await waitFor(() => {
      expect(mocks.backupLibrary).toHaveBeenCalledWith("/tmp/library.sqlite3");
    });
    expect(screen.getByText("Library backup created")).toBeInTheDocument();
  });
});
