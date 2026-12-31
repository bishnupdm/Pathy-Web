// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { printPdf } from "./print-pdf";

vi.mock("./api-client", () => ({
  apiBlob: () => Promise.resolve(new Blob(["%PDF"], { type: "application/pdf" })),
}));

const canShowPdfs = (value: boolean) =>
  Object.defineProperty(navigator, "pdfViewerEnabled", { configurable: true, value });
const frames = () => document.querySelectorAll("iframe");

/** Waits for the frame, stands in for the browser's own `print`, and says it has loaded. */
async function load(print: () => void) {
  await vi.waitFor(() => expect(frames()).toHaveLength(1));
  const frame = frames()[0] as HTMLIFrameElement;
  Object.defineProperty(frame, "contentWindow", { configurable: true, value: { print } });
  frame.onload?.(new Event("load"));
}

const open = vi.fn();

beforeEach(() => {
  URL.createObjectURL = () => "blob:report";
  URL.revokeObjectURL = () => undefined;
  window.open = open as unknown as typeof window.open;
  canShowPdfs(true);
});

afterEach(() => {
  open.mockReset();
  document.body.innerHTML = "";
});

describe("printing a PDF", () => {
  it("prints it from the page, and keeps one frame however often", async () => {
    const print = vi.fn();
    for (const times of [1, 2]) {
      const printing = printPdf("/a.pdf");
      if (times === 2) await vi.waitFor(() => expect(frames()[0]?.onload).toBeTruthy());
      await load(print);
      await printing;
      expect(print).toHaveBeenCalledTimes(times);
      expect(frames()).toHaveLength(1);
    }
    expect(open).not.toHaveBeenCalled();
  });

  it("opens it in a new tab where a page cannot show one", async () => {
    canShowPdfs(false);
    await printPdf("/a.pdf");
    expect(open).toHaveBeenCalledWith("blob:report", "_blank", "noopener");
    expect(frames()).toHaveLength(0);
  });

  it("opens it in a new tab where the frame may not be printed", async () => {
    const printing = printPdf("/a.pdf");
    await load(() => {
      throw new Error("Permission denied");
    });
    await printing;
    expect(open).toHaveBeenCalledOnce();
  });
});
