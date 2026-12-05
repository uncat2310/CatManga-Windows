import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ProgressBar } from "./ProgressBar";

describe("ProgressBar", () => {
  it("supports inline page jump, double-page spread offset toggle, zoom reset, and thumbnails", () => {
    const onSeek = vi.fn();
    const onSpreadOffset = vi.fn();
    const onResetZoom = vi.fn();
    const onToggleThumbnails = vi.fn();

    render(
      <ProgressBar
        current={4}
        total={100}
        onSeek={onSeek}
        onPrev={vi.fn()}
        onNext={vi.fn()}
        onMode={vi.fn()}
        onDirection={vi.fn()}
        onSpreadOffset={onSpreadOffset}
        onFitMode={vi.fn()}
        onBackground={vi.fn()}
        onZoomIn={vi.fn()}
        onZoomOut={vi.fn()}
        onResetZoom={onResetZoom}
        onToggleThumbnails={onToggleThumbnails}
        mode="double"
        direction="rtl"
        spreadOffset={true}
        fitMode="fitPage"
        background="black"
        zoom={1.5}
        canNext={true}
        thumbnailsOpen={false}
      />
    );

    // Inline page jump
    fireEvent.click(screen.getByRole("button", { name: /当前第 5 页/ }));
    const jumpInput = screen.getByRole("spinbutton", { name: "跳转到指定页码" });
    fireEvent.change(jumpInput, { target: { value: "42" } });
    fireEvent.submit(jumpInput.closest("form")!);
    expect(onSeek).toHaveBeenCalledWith(41);

    // Spread offset toggle preserves aria-pressed
    const offsetBtn = screen.getByRole("button", { name: "双页跨页偏移" });
    expect(offsetBtn).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(offsetBtn);
    expect(onSpreadOffset).toHaveBeenCalledOnce();

    // Zoom percentage resets to 100%
    fireEvent.click(screen.getByRole("button", { name: /当前缩放 150%/ }));
    expect(onResetZoom).toHaveBeenCalledOnce();

    // Thumbnails toggle
    const thumbBtn = screen.getByRole("button", { name: "页面缩略图" });
    expect(thumbBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(thumbBtn);
    expect(onToggleThumbnails).toHaveBeenCalledOnce();
  });
});
