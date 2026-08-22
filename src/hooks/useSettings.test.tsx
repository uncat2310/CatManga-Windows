import type { ReactNode } from "react";
import { Provider, createStore } from "jotai";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { defaultSettings, settingsAtom } from "../state/settingsAtom";
import type { AppSettings } from "../types";
import { useSettings } from "./useSettings";

const mocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
}));

vi.mock("../services/settings", () => ({
  getSettings: mocks.getSettings,
  saveSettings: mocks.saveSettings,
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe("useSettings", () => {
  it("serializes saves without rolling back a newer mutation", async () => {
    const initial: AppSettings = { ...defaultSettings };
    mocks.getSettings.mockResolvedValue(initial);
    const firstSave = deferred<void>();
    mocks.saveSettings
      .mockImplementationOnce(() => firstSave.promise)
      .mockResolvedValueOnce(undefined);

    const store = createStore();
    const Wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={store}>{children}</Provider>
    );
    const { result } = renderHook(() => useSettings(), { wrapper: Wrapper });
    await waitFor(() => expect(mocks.getSettings).toHaveBeenCalledOnce());

    let firstMutation!: Promise<void>;
    let secondMutation!: Promise<void>;
    act(() => {
      firstMutation = result.current.updateSettings({ theme: "light" });
    });
    await waitFor(() => expect(mocks.saveSettings).toHaveBeenCalledTimes(1));
    act(() => {
      secondMutation = result.current.updateSettings({ thumbnailSize: 512 });
    });

    expect(store.get(settingsAtom)).toMatchObject({ theme: "light", thumbnailSize: 512 });
    firstSave.reject(new Error("first save failed"));
    await act(async () => firstMutation);
    await act(async () => secondMutation);

    expect(mocks.saveSettings).toHaveBeenCalledTimes(2);
    expect(mocks.saveSettings.mock.calls[1][0]).toMatchObject({
      theme: "light",
      thumbnailSize: 512,
    });
    expect(result.current.error).toBeNull();
    expect(store.get(settingsAtom)).toMatchObject({ theme: "light", thumbnailSize: 512 });
  });
});
