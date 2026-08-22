import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PageRenderer } from "./PageRenderer";

const mocks = vi.hoisted(() => ({ getPageImage: vi.fn() }));

vi.mock("../../services/reader", () => ({ getPageImage: mocks.getPageImage }));

describe("PageRenderer", () => {
  it("retries a failed page request", async () => {
    mocks.getPageImage
      .mockRejectedValueOnce(new Error("temporary failure"))
      .mockResolvedValueOnce("manga://page/1/0");
    render(
      <PageRenderer comicId={1} pageIndex={0} fitMode="fitPage" zoom={1} />
    );

    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("img", { name: "Page 1" })).toHaveAttribute(
      "src",
      "manga://page/1/0"
    );
    expect(mocks.getPageImage).toHaveBeenCalledTimes(2);
  });
});
