import { X } from "lucide-react";
import { useSettings } from "../../hooks/useSettings";

interface SettingsPanelProps {
  open: boolean;
  onClose: () => void;
}

export function SettingsPanel({ open, onClose }: SettingsPanelProps) {
  const { settings, updateSettings, error } = useSettings();

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-lg bg-card p-6 shadow-lg">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Settings</h2>
          <button className="rounded p-1 hover:bg-accent" onClick={onClose}>
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </div>
        )}

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <label className="text-sm font-medium">Theme</label>
            <select
              className="rounded-md border border-border bg-background px-3 py-1.5 text-sm"
              value={settings.theme}
              onChange={(e) => void updateSettings({ theme: e.target.value as typeof settings.theme })}
            >
              <option value="dark">Dark</option>
              <option value="light">Light</option>
              <option value="system">System</option>
            </select>
          </div>

          <div className="flex items-center justify-between">
            <label className="text-sm font-medium">Default Reader Mode</label>
            <select
              className="rounded-md border border-border bg-background px-3 py-1.5 text-sm"
              value={settings.readerMode}
              onChange={(e) => void updateSettings({ readerMode: e.target.value as typeof settings.readerMode })}
            >
              <option value="single">Single Page</option>
              <option value="double">Double Page</option>
              <option value="webtoon">Webtoon</option>
            </select>
          </div>

          <div className="flex items-center justify-between">
            <label className="text-sm font-medium">Default Fit Mode</label>
            <select
              className="rounded-md border border-border bg-background px-3 py-1.5 text-sm"
              value={settings.fitMode}
              onChange={(e) => void updateSettings({ fitMode: e.target.value as typeof settings.fitMode })}
            >
              <option value="fitWidth">Fit Width</option>
              <option value="fitHeight">Fit Height</option>
              <option value="fitPage">Fit Page</option>
              <option value="original">Original</option>
            </select>
          </div>

          <div className="flex items-center justify-between">
            <label className="text-sm font-medium">Reading Direction</label>
            <select
              className="rounded-md border border-border bg-background px-3 py-1.5 text-sm"
              value={settings.direction}
              onChange={(e) => void updateSettings({ direction: e.target.value as typeof settings.direction })}
            >
              <option value="ltr">Left to Right</option>
              <option value="rtl">Right to Left</option>
            </select>
          </div>

          <div className="flex items-center justify-between">
            <label className="text-sm font-medium">Reader Background</label>
            <select
              className="rounded-md border border-border bg-background px-3 py-1.5 text-sm"
              value={settings.background}
              onChange={(e) => void updateSettings({ background: e.target.value as typeof settings.background })}
            >
              <option value="black">Black</option>
              <option value="dark">Dark Gray</option>
              <option value="white">White</option>
            </select>
          </div>

          <div className="flex items-center justify-between">
            <label className="text-sm font-medium">UI Hide Delay (ms)</label>
            <input
              type="number"
              min={0}
              max={30000}
              step={250}
              className="w-24 rounded-md border border-border bg-background px-3 py-1.5 text-sm"
              value={settings.uiHideDelay}
              onChange={(e) => void updateSettings({ uiHideDelay: Number(e.target.value) })}
            />
          </div>

          <div className="flex items-center justify-between">
            <label className="text-sm font-medium">Preload Pages</label>
            <input
              type="number"
              min={0}
              max={20}
              className="w-24 rounded-md border border-border bg-background px-3 py-1.5 text-sm"
              value={settings.preloadPages}
              onChange={(e) => void updateSettings({ preloadPages: Number(e.target.value) })}
            />
          </div>

          <div className="flex items-center justify-between">
            <label className="text-sm font-medium">Thumbnail Size</label>
            <input
              type="number"
              min={96}
              max={1024}
              step={32}
              className="w-24 rounded-md border border-border bg-background px-3 py-1.5 text-sm"
              value={settings.thumbnailSize}
              onChange={(e) => void updateSettings({ thumbnailSize: Number(e.target.value) })}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
