import { apiBlob } from "./api-client";
import { showPdf } from "./open-pdf";

/** The last one printed. It stays, because the print window goes on reading from it. */
let frame: HTMLIFrameElement | null = null;

/**
 * Opens the browser's print window on a PDF from the API, without leaving the page.
 *
 * It is printed from a frame nobody sees. A browser that cannot do that, as on
 * most phones, opens the PDF in a new tab to be printed from there.
 */
export async function printPdf(path: string): Promise<void> {
  await printBlob(await apiBlob(path));
}

/** The same, for one already fetched. */
export async function printBlob(pdf: Blob): Promise<void> {
  if (!navigator.pdfViewerEnabled) {
    showPdf(pdf);
    return;
  }

  const url = URL.createObjectURL(pdf);
  frame?.remove();
  const next = document.createElement("iframe");
  frame = next;
  next.title = "Document to print";
  next.tabIndex = -1;
  next.setAttribute("aria-hidden", "true");
  // Hidden this way and not with `display: none`, which leaves a PDF unread.
  next.style.cssText =
    "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";

  await new Promise<void>((loaded) => {
    next.onload = () => loaded();
    next.src = url;
    document.body.append(next);
  });
  setTimeout(() => URL.revokeObjectURL(url), 60_000);

  try {
    next.contentWindow?.print();
  } catch {
    showPdf(pdf);
  }
}
