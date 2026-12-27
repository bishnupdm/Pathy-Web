import { apiBlob } from "./api-client";

/**
 * Opens a PDF from the API in a new tab.
 *
 * Fetched rather than linked: the endpoint needs the access token, which lives
 * in a module variable, so a browser following a link would send nothing
 * (docs/API.md §9).
 */
export async function openPdf(path: string): Promise<void> {
  const url = URL.createObjectURL(await apiBlob(path));
  window.open(url, "_blank", "noopener");
  // Kept while the new tab reads it, and not for the life of the page.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
