import { formatError } from "../../lib/utils";
import { Action, Choice } from "../ui/Controls";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Download, FolderPlus, Trash2, X } from "lucide-react";
import { useSettings } from "../../hooks/useSettings";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { backupLibrary } from "../../services/settings";
import {
  addLibraryFolder,
  listLibraryFolders,
  removeLibraryFolder,
  syncLibraryFolders,
} from "../../services/library";
import type { LibraryFolder } from "../../types";

type NumericSettingKey = "uiHideDelay" | "preloadPages" | "thumbnailSize";

function displayFolderPath(raw: string): string {
  if (raw.startsWith("\\\\?\\UNC\\")) return "\\\\" + raw.slice(8);
  if (raw.startsWith("\\\\?\\")) return raw.slice(4);
  return raw;
}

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
  const [folders, setFolders] = useState<LibraryFolder[]>([]);
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderMessage, setFolderMessage] = useState<string | null>(null);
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
    let cancelled = false;
    setFolderMessage(null);
    void listLibraryFolders()
      .then((list) => {
        if (!cancelled) setFolders(list);
      })
      .catch(() => {
        if (!cancelled) setFolders([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();
    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || dialogRef.current?.querySelector('button[aria-expanded="true"]'))
        return;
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

  const handleAddWatchedFolder = async () => {
    if (folderBusy) return;
    setBackupError(null);
    setFolderMessage(null);
    try {
      const selected = await openDialog({ multiple: false, directory: true });
      if (!selected || typeof selected !== "string") return;
      setFolderBusy(true);
      const saved = await addLibraryFolder(selected);
      setFolders((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
      const result = await syncLibraryFolders();
      const added = result.added ?? 0;
      if (added > 0) {
        window.dispatchEvent(new Event("catmanga:library-changed"));
      }
      setFolderMessage(added > 0 ? `已添加目录并导入 ${added} 本新漫画` : "已添加监控目录");
    } catch (reason) {
      setBackupError(formatError(reason));
    } finally {
      setFolderBusy(false);
    }
  };

  const handleRemoveWatchedFolder = async (id: number) => {
    if (folderBusy) return;
    setBackupError(null);
    setFolderMessage(null);
    setFolderBusy(true);
    try {
      await removeLibraryFolder(id);
      setFolders((current) => current.filter((item) => item.id !== id));
      setFolderMessage("已取消监控该目录（原有漫画保留在书架中）");
    } catch (reason) {
      setBackupError(formatError(reason));
    } finally {
      setFolderBusy(false);
    }
  };

  const backUpLibrary = async () => {
    if (backingUp) return;
    setBackupError(null);
    setBackupMessage(null);
    try {
      const path = await saveDialog({
        defaultPath: "catmanga-library-backup.sqlite3",
        filters: [{ name: "SQLite 数据库", extensions: ["sqlite3", "db"] }],
      });
      if (!path) return;
      setBackingUp(true);
      await backupLibrary(path);
      setBackupMessage("书库备份已创建");
    } catch (reason) {
      setBackupError(formatError(reason));
    } finally {
      setBackingUp(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="cm-settings-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="cm-settings-panel max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-[13px] border border-border bg-card p-6 text-card-foreground shadow-[0_22px_64px_rgba(0,0,0,0.45)]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
      >
        <div className="mb-5 flex items-center justify-between border-b border-border pb-4">
          <div>
            <h2 id="settings-title" className="mt-1 text-xl font-extrabold tracking-tight">
              设置
            </h2>
          </div>
          <Action ref={closeButtonRef} tone="icon" onClick={onClose} aria-label="关闭设置">
            <X className="h-5 w-5" />
          </Action>
        </div>

        {(backupError ?? error) && (
          <div className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {backupError ?? error}
          </div>
        )}

        <div>
          <div className="settings-row">
            <span className="text-sm font-medium">主题</span>
            <Choice
              inline
              label="主题"
              className="cm-settings-value"
              value={settings.theme}
              items={[
                { value: "dark", label: "深色" },
                { value: "light", label: "浅色" },
                { value: "system", label: "跟随系统" },
              ]}
              onChange={(v) => void updateSettings({ theme: v as typeof settings.theme })}
            />
          </div>

          <div className="settings-row">
            <span className="text-sm font-medium">默认阅读模式</span>
            <Choice
              inline
              label="默认阅读模式"
              className="cm-settings-value"
              value={settings.readerMode}
              items={[
                { value: "single", label: "单页" },
                { value: "double", label: "双页" },
                { value: "webtoon", label: "条漫" },
              ]}
              onChange={(v) =>
                void updateSettings({ readerMode: v as typeof settings.readerMode })
              }
            />
          </div>

          <div className="settings-row">
            <span className="text-sm font-medium">默认缩放</span>
            <Choice
              inline
              label="默认缩放"
              className="cm-settings-value"
              value={settings.fitMode}
              items={[
                { value: "fitWidth", label: "适合宽度" },
                { value: "fitHeight", label: "适合高度" },
                { value: "fitPage", label: "适合页面" },
                { value: "original", label: "原始大小" },
              ]}
              onChange={(v) => void updateSettings({ fitMode: v as typeof settings.fitMode })}
            />
          </div>

          <div className="settings-row">
            <span className="text-sm font-medium">翻页方向</span>
            <Choice
              inline
              label="翻页方向"
              className="cm-settings-value"
              value={settings.direction}
              items={[
                { value: "ltr", label: "从左到右" },
                { value: "rtl", label: "从右到左" },
              ]}
              onChange={(v) => void updateSettings({ direction: v as typeof settings.direction })}
            />
          </div>

          <div className="settings-row">
            <span className="text-sm font-medium">阅读背景</span>
            <Choice
              inline
              label="阅读背景"
              className="cm-settings-value"
              value={settings.background}
              items={[
                { value: "black", label: "黑色" },
                { value: "dark", label: "深灰色" },
                { value: "white", label: "白色" },
              ]}
              onChange={(v) =>
                void updateSettings({ background: v as typeof settings.background })
              }
            />
          </div>

          <div className="settings-row">
            <div>
              <p className="text-sm font-medium">定时自动扫描新漫画</p>
              <p className="text-xs text-muted-foreground">每次启动与切回窗口也会自动检查</p>
            </div>
            <Choice
              inline
              label="定时自动扫描间隔"
              className="cm-settings-value"
              value={String(settings.autoScanInterval ?? 5)}
              items={[
                { value: "0", label: "仅启动与手动" },
                { value: "1", label: "每 1 分钟" },
                { value: "5", label: "每 5 分钟" },
                { value: "15", label: "每 15 分钟" },
                { value: "30", label: "每 30 分钟" },
              ]}
              onChange={(v) => void updateSettings({ autoScanInterval: Number(v) })}
            />
          </div>

          <div className="settings-row">
            <label htmlFor="setting-ui-hide-delay" className="text-sm font-medium">
              工具栏隐藏延迟（毫秒，0 不自动隐藏）
            </label>
            <input
              id="setting-ui-hide-delay"
              type="number"
              min={0}
              max={30000}
              step={250}
              className="cm-control cm-settings-value"
              value={draftValues.uiHideDelay}
              onChange={(e) =>
                setDraftValues((prev) => ({ ...prev, uiHideDelay: e.target.value }))
              }
              onBlur={() =>
                void commitNumberSetting("uiHideDelay", draftValues.uiHideDelay, 0, 30000)
              }
              onKeyDown={submitOnEnter}
            />
          </div>

          <div className="settings-row">
            <label htmlFor="setting-preload-pages" className="text-sm font-medium">
              预加载页数
            </label>
            <input
              id="setting-preload-pages"
              type="number"
              min={0}
              max={20}
              className="cm-control cm-settings-value"
              value={draftValues.preloadPages}
              onChange={(e) =>
                setDraftValues((prev) => ({ ...prev, preloadPages: e.target.value }))
              }
              onBlur={() =>
                void commitNumberSetting("preloadPages", draftValues.preloadPages, 0, 20)
              }
              onKeyDown={submitOnEnter}
            />
          </div>

          <div className="settings-row">
            <label htmlFor="setting-thumbnail-size" className="text-sm font-medium">
              封面缩略图尺寸
            </label>
            <input
              id="setting-thumbnail-size"
              type="number"
              min={96}
              max={1024}
              step={32}
              className="cm-control cm-settings-value"
              value={draftValues.thumbnailSize}
              onChange={(e) =>
                setDraftValues((prev) => ({ ...prev, thumbnailSize: e.target.value }))
              }
              onBlur={() =>
                void commitNumberSetting("thumbnailSize", draftValues.thumbnailSize, 96, 1024)
              }
              onKeyDown={submitOnEnter}
            />
          </div>

          <div className="border-b border-border py-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium">自动监控的书库目录</p>
                <p className="text-xs text-muted-foreground">
                  放入以下目录的新漫画会自动扫描并导入书架
                </p>
              </div>
              <Action
                onClick={() => void handleAddWatchedFolder()}
                disabled={folderBusy}
                aria-label="添加监控目录"
              >
                <FolderPlus className="h-4 w-4" aria-hidden="true" />
                添加目录
              </Action>
            </div>
            {folderMessage && (
              <p role="status" className="mt-2 text-xs text-primary">
                {folderMessage}
              </p>
            )}
            {folders.length === 0 ? (
              <p className="mt-2.5 rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
                暂无监控目录。使用顶栏「添加目录」或点击右侧按钮即可添加。
              </p>
            ) : (
              <ul className="mt-2.5 grid max-h-36 gap-1.5 overflow-y-auto">
                {folders.map((folder) => {
                  const shown = displayFolderPath(folder.path);
                  return (
                    <li
                      key={folder.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/60 px-2.5 py-1.5 text-xs"
                    >
                      <span className="min-w-0 flex-1 truncate" title={shown}>
                        {shown}
                      </span>
                      <button
                        type="button"
                        className="icon-button h-6 w-6 hover:text-destructive"
                        disabled={folderBusy}
                        onClick={() => void handleRemoveWatchedFolder(folder.id)}
                        title="取消监控此目录"
                        aria-label={`取消监控 ${shown}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="settings-row pt-3">
            <div>
              <p className="text-sm font-medium">书库备份</p>
              {backupMessage && <p className="text-xs text-muted-foreground">{backupMessage}</p>}
            </div>
            <Action type="button" onClick={() => void backUpLibrary()} disabled={backingUp}>
              <Download className="h-4 w-4" aria-hidden="true" />
              {backingUp ? "备份中…" : "备份"}
            </Action>
          </div>
        </div>
      </div>
    </div>
  );
}
