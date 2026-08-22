import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Download, X } from "lucide-react";
import { useSettings } from "../../hooks/useSettings";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { backupLibrary } from "../../services/settings";

type NumericSettingKey = "uiHideDelay" | "preloadPages" | "thumbnailSize";

interface SettingsPanelProps {
  open: boolean;
  onClose: () => void;
}

export function SettingsPanel({ open, onClose }: SettingsPanelProps) {
  const { settings, updateSettings, error } = useSettings();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [draftValues, setDraftValues] = useState<Record<NumericSettingKey, string>>({
    uiHideDelay: String(settings.uiHideDelay),
    preloadPages: String(settings.preloadPages),
    thumbnailSize: String(settings.thumbnailSize),
  });

  useEffect(() => {
    setDraftValues({
      uiHideDelay: String(settings.uiHideDelay),
      preloadPages: String(settings.preloadPages),
      thumbnailSize: String(settings.thumbnailSize),
    });
  }, [settings.preloadPages, settings.thumbnailSize, settings.uiHideDelay]);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    closeButtonRef.current?.focus();
    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      } else if (event.key === "Tab") {
        const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (!focusable || focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("keydown", handleEscape);
      if (previousFocusRef.current?.isConnected) previousFocusRef.current.focus();
    };
  }, [onClose, open]);

  const commitNumberSetting = async (
    key: NumericSettingKey,
    value: string,
    min: number,
    max: number
  ) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      setDraftValues((prev) => ({ ...prev, [key]: String(settings[key]) }));
      return;
    }

    const clamped = Math.max(min, Math.min(max, Math.round(parsed)));
    setDraftValues((prev) => ({ ...prev, [key]: String(clamped) }));
    await updateSettings({ [key]: clamped } as Pick<typeof settings, NumericSettingKey>);
  };

  const submitOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.currentTarget.blur();
    }
  };

  const backUpLibrary = async () => {
    if (backingUp) return;
    setBackupError(null);
    setBackupMessage(null);
    try {
      const path = await saveDialog({
        defaultPath: "mangaviewer-library-backup.sqlite3",
        filters: [{ name: "SQLite database", extensions: ["sqlite3", "db"] }],
      });
      if (!path) return;
      setBackingUp(true);
      await backupLibrary(path);
      setBackupMessage("Library backup created");
    } catch (reason) {
      setBackupError(formatError(reason));
    } finally {
      setBackingUp(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#080910]/70 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-[10px] border border-border bg-card p-6 shadow-[0_24px_80px_rgba(4,5,14,0.5)]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
      >
        <div className="mb-5 flex items-center justify-between border-b border-border pb-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">Manga room</p>
            <h2 id="settings-title" className="mt-1 text-xl font-extrabold tracking-tight">Settings</h2>
          </div>
          <button
            ref={closeButtonRef}
            className="icon-button"
            onClick={onClose}
            aria-label="Close settings"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {(backupError ?? error) && (
          <div className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {backupError ?? error}
          </div>
        )}

        <div>
          <div className="settings-row">
            <label htmlFor="setting-theme" className="text-sm font-medium">Theme</label>
            <select
              id="setting-theme"
              className="control w-32 px-2.5 text-sm"
              value={settings.theme}
              onChange={(e) => void updateSettings({ theme: e.target.value as typeof settings.theme })}
            >
              <option value="dark">Dark</option>
              <option value="light">Light</option>
              <option value="system">System</option>
            </select>
          </div>

          <div className="settings-row">
            <label htmlFor="setting-reader-mode" className="text-sm font-medium">Default Reader Mode</label>
            <select
              id="setting-reader-mode"
              className="control w-32 px-2.5 text-sm"
              value={settings.readerMode}
              onChange={(e) => void updateSettings({ readerMode: e.target.value as typeof settings.readerMode })}
            >
              <option value="single">Single Page</option>
              <option value="double">Double Page</option>
              <option value="webtoon">Webtoon</option>
            </select>
          </div>

          <div className="settings-row">
            <label htmlFor="setting-fit-mode" className="text-sm font-medium">Default Fit Mode</label>
            <select
              id="setting-fit-mode"
              className="control w-32 px-2.5 text-sm"
              value={settings.fitMode}
              onChange={(e) => void updateSettings({ fitMode: e.target.value as typeof settings.fitMode })}
            >
              <option value="fitWidth">Fit Width</option>
              <option value="fitHeight">Fit Height</option>
              <option value="fitPage">Fit Page</option>
              <option value="original">Original</option>
            </select>
          </div>

          <div className="settings-row">
            <label htmlFor="setting-direction" className="text-sm font-medium">Reading Direction</label>
            <select
              id="setting-direction"
              className="control w-32 px-2.5 text-sm"
              value={settings.direction}
              onChange={(e) => void updateSettings({ direction: e.target.value as typeof settings.direction })}
            >
              <option value="ltr">Left to Right</option>
              <option value="rtl">Right to Left</option>
            </select>
          </div>

          <div className="settings-row">
            <label htmlFor="setting-background" className="text-sm font-medium">Reader Background</label>
            <select
              id="setting-background"
              className="control w-32 px-2.5 text-sm"
              value={settings.background}
              onChange={(e) => void updateSettings({ background: e.target.value as typeof settings.background })}
            >
              <option value="black">Black</option>
              <option value="dark">Dark Gray</option>
              <option value="white">White</option>
            </select>
          </div>

          <div className="settings-row">
            <label htmlFor="setting-ui-hide-delay" className="text-sm font-medium">UI Hide Delay (ms)</label>
            <input
              id="setting-ui-hide-delay"
              type="number"
              min={0}
              max={30000}
              step={250}
              className="control w-24 px-2.5 text-sm"
              value={draftValues.uiHideDelay}
              onChange={(e) => setDraftValues((prev) => ({ ...prev, uiHideDelay: e.target.value }))}
              onBlur={() => void commitNumberSetting("uiHideDelay", draftValues.uiHideDelay, 0, 30000)}
              onKeyDown={submitOnEnter}
            />
          </div>

          <div className="settings-row">
            <label htmlFor="setting-preload-pages" className="text-sm font-medium">Preload Pages</label>
            <input
              id="setting-preload-pages"
              type="number"
              min={0}
              max={20}
              className="control w-24 px-2.5 text-sm"
              value={draftValues.preloadPages}
              onChange={(e) => setDraftValues((prev) => ({ ...prev, preloadPages: e.target.value }))}
              onBlur={() => void commitNumberSetting("preloadPages", draftValues.preloadPages, 0, 20)}
              onKeyDown={submitOnEnter}
            />
          </div>

          <div className="settings-row">
            <label htmlFor="setting-thumbnail-size" className="text-sm font-medium">Thumbnail Size</label>
            <input
              id="setting-thumbnail-size"
              type="number"
              min={96}
              max={1024}
              step={32}
              className="control w-24 px-2.5 text-sm"
              value={draftValues.thumbnailSize}
              onChange={(e) => setDraftValues((prev) => ({ ...prev, thumbnailSize: e.target.value }))}
              onBlur={() => void commitNumberSetting("thumbnailSize", draftValues.thumbnailSize, 96, 1024)}
              onKeyDown={submitOnEnter}
            />
          </div>

          <div className="settings-row mt-3 border-t border-border pt-4">
            <div>
              <p className="text-sm font-medium">Library Backup</p>
              {backupMessage && <p className="text-xs text-muted-foreground">{backupMessage}</p>}
            </div>
            <button
              type="button"
              className="button-secondary disabled:opacity-50"
              onClick={() => void backUpLibrary()}
              disabled={backingUp}
            >
              <Download className="h-4 w-4" />
              {backingUp ? "Backing up..." : "Back Up"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function formatError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return "Unexpected error";
}
