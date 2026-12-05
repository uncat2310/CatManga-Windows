import type { ReactNode } from "react";
import { Provider, createStore } from "jotai";
import { act, fireEvent, render, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppSettings, Comic, OpenComicResponse } from "../types";
import { readerErrorAtom } from "../state/readerAtom";
import { defaultSettings, settingsAtom } from "../state/settingsAtom";
import { ReaderView } from "../components/reader/ReaderView";
import { useReader } from "./useReader";

const mocks = vi.hoisted(() => ({
  getComic: vi.fn(),
  updateReadingProgress: vi.fn(),
  getPageImage: vi.fn(),
}));

vi.mock("../services/library", () => ({
  getComic: mocks.getComic,
  updateReadingProgress: mocks.updateReadingProgress,
}));

vi.mock("../services/reader", () => ({
  getPageImage: mocks.getPageImage,
}));

function comic(id: number): Comic {
  return {
    id,
    title: `Comic ${id}`,
    author: null,
    description: null,
    coverPath: null,
    filePath: `/tmp/${id}.cbz`,
    format: "cbz",
    pageCount: 3,
    currentPage: 0,
    isManga: false,
    isFavorite: false,
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
    lastReadAt: null,
    isAvailable: true,
    availabilityError: null,
    tags: [],
  };
}

function response(id: number): OpenComicResponse {
  return { comic: comic(id) };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function wrapper(settings: Partial<AppSettings> = {}) {
  const store = createStore();
  store.set(settingsAtom, {
    ...defaultSettings,
    preloadPages: 0,
    uiHideDelay: 60_000,
    ...settings,
  });
  return {
    store,
    Wrapper: ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>,
  };
}

describe("useReader", () => {
  beforeEach(() => {
    mocks.getComic.mockReset();
    mocks.updateReadingProgress.mockReset().mockResolvedValue(undefined);
    mocks.getPageImage.mockReset().mockResolvedValue("manga://page");
  });

  it.each([[true, 0], [false, 1]])("saves the last observed webtoon page on exit (return to cover: %s)", async (returnToCover, expected) => {
    vi.useFakeTimers();
    try {
      mocks.getComic.mockResolvedValue(response(1));
      const { Wrapper } = wrapper({ readerMode: "webtoon" });
      const view = render(<ReaderView comicId={1} onClose={() => {}} />, { wrapper: Wrapper });
      await act(async () => { await vi.advanceTimersByTimeAsync(20); });
      const viewport = view.container.querySelector<HTMLElement>(".overflow-y-auto")!;
      mocks.updateReadingProgress.mockClear();
      act(() => {
        viewport.scrollTop = 720;
        fireEvent.scroll(viewport);
        if (returnToCover) {
          viewport.scrollTop = 0;
          fireEvent.scroll(viewport);
        }
      });
      view.unmount();
      await act(async () => { await vi.advanceTimersByTimeAsync(500); });
      expect(mocks.updateReadingProgress.mock.calls).toEqual([[1, expected]]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("restores the last spread of a large book from its count alone", async () => {
    const book = { ...comic(1), pageCount: 9000, currentPage: 12345 };
    mocks.getComic.mockResolvedValue({ comic: book });
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useReader(), { wrapper: Wrapper });
    await act(async () => result.current.openComic(1));
    expect(result.current.session?.currentPage).toBe(8999);
    act(() => result.current.nextPage());
    expect(result.current.session?.currentPage).toBe(8999);
  });

  it("ignores a stale open response", async () => {
    const first = deferred<OpenComicResponse>();
    const second = deferred<OpenComicResponse>();
    mocks.getComic.mockImplementation((id: number) => (id === 1 ? first.promise : second.promise));
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useReader(), { wrapper: Wrapper });

    let firstOpen!: Promise<void>;
    let secondOpen!: Promise<void>;
    act(() => {
      firstOpen = result.current.openComic(1);
      secondOpen = result.current.openComic(2);
    });
    second.resolve(response(2));
    await act(async () => secondOpen);
    expect(result.current.session?.comic.id).toBe(2);

    first.resolve(response(1));
    await act(async () => firstOpen);
    expect(result.current.session?.comic.id).toBe(2);
  });

  it("opens new comics as a double-page, fit-to-page reader by default", async () => {
    mocks.getComic.mockResolvedValue(response(1));
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useReader(), { wrapper: Wrapper });

    await act(async () => result.current.openComic(1));

    expect(result.current.session).toMatchObject({
      readingMode: "double",
      fitMode: "fitPage",
    });
  });

  it("does not let an older progress failure overwrite a newer success", async () => {
    vi.useFakeTimers();
    try {
      mocks.getComic.mockResolvedValue(response(1));
      const { store, Wrapper } = wrapper({ readerMode: "single" });
      const { result } = renderHook(() => useReader(), { wrapper: Wrapper });
      await act(async () => result.current.openComic(1));
      mocks.updateReadingProgress.mockReset();

      const oldWrite = deferred<void>();
      const newWrite = deferred<void>();
      mocks.updateReadingProgress
        .mockImplementationOnce(() => oldWrite.promise)
        .mockImplementationOnce(() => newWrite.promise);

      act(() => result.current.goToPage(1));
      await act(async () => { await vi.advanceTimersByTimeAsync(250); });
      expect(mocks.updateReadingProgress).toHaveBeenCalledWith(1, 1);

      act(() => result.current.goToPage(2));
      await act(async () => { await vi.advanceTimersByTimeAsync(250); });
      expect(mocks.updateReadingProgress).toHaveBeenCalledTimes(1);
      oldWrite.reject(new Error("old failure"));
      await act(async () => { await Promise.resolve(); });
      expect(mocks.updateReadingProgress).toHaveBeenLastCalledWith(1, 2);
      newWrite.resolve();
      await act(async () => { await Promise.resolve(); });
      expect(store.get(readerErrorAtom)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the cover single before advancing through double-page spreads", async () => {
    mocks.getComic.mockResolvedValue(response(1));
    const { Wrapper } = wrapper({ readerMode: "double" });
    const { result } = renderHook(() => useReader(), { wrapper: Wrapper });
    await act(async () => result.current.openComic(1));

    expect(result.current.session?.currentPage).toBe(0);
    act(() => result.current.nextPage());
    expect(result.current.session?.currentPage).toBe(1);

    act(() => result.current.nextPage());
    expect(result.current.session?.currentPage).toBe(1);
    act(() => result.current.prevPage());
    expect(result.current.session?.currentPage).toBe(0);
  });

  it("supports double-page spread offset, fit mode cycling, and background cycling", async () => {
    mocks.getComic.mockResolvedValue({ comic: { ...comic(1), pageCount: 6 } });
    const { Wrapper } = wrapper({ readerMode: "double", fitMode: "fitPage", background: "black" });
    const { result } = renderHook(() => useReader(), { wrapper: Wrapper });
    await act(async () => result.current.openComic(1));

    act(() => result.current.toggleSpreadOffset());
    expect(result.current.session?.spreadOffset).toBe(true);
    expect(result.current.session?.currentPage).toBe(0);
    act(() => result.current.nextPage());
    expect(result.current.session?.currentPage).toBe(2);

    act(() => result.current.cycleFitMode());
    expect(result.current.session?.fitMode).toBe("fitWidth");

    act(() => result.current.cycleBackground());
    expect(result.current.session?.background).toBe("dark");
  });
});
