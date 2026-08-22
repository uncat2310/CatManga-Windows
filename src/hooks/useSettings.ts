import { useAtom } from "jotai";
import { useCallback, useEffect, useState } from "react";
import { getSettings, saveSettings } from "../services/settings";
import { settingsAtom } from "../state/settingsAtom";
import type { AppSettings } from "../types";

let settingsLoaded = false;
let settingsLoadPromise: Promise<AppSettings> | null = null;
let settingsMutationVersion = 0;
let settingsSnapshot: AppSettings | null = null;
let settingsPersistedSnapshot: AppSettings | null = null;
let settingsSaveQueue: Promise<void> = Promise.resolve();

function loadSettingsOnce() {
  if (!settingsLoadPromise) {
    const loadVersion = settingsMutationVersion;
    settingsLoadPromise = getSettings()
      .then((loaded) => {
        settingsLoaded = true;
        settingsPersistedSnapshot = loaded;
        if (settingsMutationVersion === loadVersion) {
          settingsSnapshot = loaded;
        }
        return loaded;
      })
      .catch((error) => {
        settingsLoadPromise = null;
        throw error;
      });
  }

  return settingsLoadPromise;
}

export function useSettings() {
  const [settings, setSettings] = useAtom(settingsAtom);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (settingsLoaded) {
      if (settingsSnapshot) setSettings(settingsSnapshot);
      return;
    }

    let cancelled = false;
    const loadVersion = settingsMutationVersion;

    loadSettingsOnce()
      .then((loaded) => {
        if (cancelled || settingsMutationVersion !== loadVersion) return;
        setSettings(loaded);
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) setError(formatError(err));
      });

    return () => {
      cancelled = true;
    };
  }, [setSettings]);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    if (!settingsLoaded) {
      try {
        await loadSettingsOnce();
      } catch (err) {
        setError(formatError(err));
        return;
      }
    }

    const previous = settingsSnapshot ?? settings;
    const next = { ...previous, ...patch };
    const mutationVersion = ++settingsMutationVersion;

    settingsLoaded = true;
    settingsSnapshot = next;
    settingsLoadPromise = Promise.resolve(next);
    setSettings(next);
    setError(null);

    try {
      const operation = settingsSaveQueue
        .catch(() => undefined)
        .then(async () => {
          await saveSettings(next);
          settingsPersistedSnapshot = next;
        });
      settingsSaveQueue = operation;
      await operation;
    } catch (err) {
      if (settingsMutationVersion === mutationVersion) {
        const persisted = settingsPersistedSnapshot ?? previous;
        settingsSnapshot = persisted;
        settingsLoadPromise = Promise.resolve(persisted);
        setSettings(persisted);
        setError(formatError(err));
      }
    }
  }, [settings, setSettings]);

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
