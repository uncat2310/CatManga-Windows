import { useAtom } from "jotai";
import { useEffect, useState } from "react";
import { getSettings, saveSettings } from "../services/settings";
import { settingsAtom } from "../state/settingsAtom";

export function useSettings() {
  const [settings, setSettings] = useAtom(settingsAtom);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getSettings()
      .then((loaded) => {
        setSettings(loaded);
        setError(null);
      })
      .catch((err) => setError(formatError(err)));
  }, [setSettings]);

  const updateSettings = async (patch: Partial<typeof settings>) => {
    const previous = settings;
    const next = { ...settings, ...patch };
    setSettings(next);
    setError(null);
    try {
      await saveSettings(next);
    } catch (err) {
      setSettings(previous);
      setError(formatError(err));
      throw err;
    }
  };

  return { settings, updateSettings, error };
}

function formatError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return "Unexpected error";
}
