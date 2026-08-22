import { createRef } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WebtoonViewport, type WebtoonViewportHandle } from "./WebtoonViewport";

vi.mock("./PageRenderer", () => ({
  PageRenderer: ({ pageIndex }: { pageIndex: number }) => (
    <div data-testid={`page-${pageIndex}`}>Page {pageIndex + 1}</div>
  ),
}));

describe("WebtoonViewport", () => {
  it("renders a bounded page window and can jump to the last page", () => {
    const ref = createRef<WebtoonViewportHandle>();
    const onPageChange = vi.fn();
    const { container } = render(
      <WebtoonViewport
        ref={ref}
        comicId={1}
        pageCount={1000}
        fitMode="fitWidth"
        zoom={1}
        onPageChange={onPageChange}
        onInteraction={vi.fn()}
      />
    );
    const viewport = container.firstElementChild as HTMLDivElement;
    Object.defineProperty(viewport, "clientHeight", { configurable: true, value: 900 });

    expect(screen.getAllByTestId(/^page-/)).toHaveLength(3);
    act(() => ref.current?.scrollToPage(999));
    expect(viewport.scrollTop).toBe(999 * 720);
    fireEvent.scroll(viewport);

    expect(screen.getByTestId("page-999")).toBeInTheDocument();
    expect(screen.getAllByTestId(/^page-/).length).toBeLessThan(10);
    expect(onPageChange).toHaveBeenLastCalledWith(999);
  });

  it("handles an empty comic without producing page nodes", () => {
    const ref = createRef<WebtoonViewportHandle>();
    render(
      <WebtoonViewport
        ref={ref}
        comicId={1}
        pageCount={0}
        fitMode="fitWidth"
        zoom={1}
        onPageChange={vi.fn()}
        onInteraction={vi.fn()}
      />
    );
    act(() => ref.current?.scrollToPage(3));
    expect(screen.queryByTestId(/^page-/)).not.toBeInTheDocument();
  });
});
