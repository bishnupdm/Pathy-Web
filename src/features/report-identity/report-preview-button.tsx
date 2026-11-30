"use client";

import { useState } from "react";

import { ApiError, apiBlob } from "@/lib/api-client";
import { Button } from "@/components/ui/button";

/**
 * Open the report as it would print — docs/PHASES.md Phase 12.1.
 *
 * ## Why this is not a link
 *
 * The endpoint needs an `Authorization` header, and the access token lives
 * in a module variable rather than a cookie so that injected script cannot
 * read it (docs/API.md §9). A browser following an `<a href>` would send
 * neither, so the bytes are fetched like any other call and handed to a new
 * tab as an object URL.
 *
 * ## Why it says "preview"
 *
 * Phase 12.1 stores nothing releasable — no report number, no version, no
 * release — and the document itself is watermarked to say so. Calling the
 * button anything else would promise a document this slice cannot produce;
 * Phase 12.2 is what turns it into one.
 */
export function ReportPreviewButton({ orderId }: { orderId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function open() {
    setBusy(true);
    setError(null);

    try {
      const blob = await apiBlob(`/api/v1/orders/${orderId}/report/preview.pdf`);
      const url = URL.createObjectURL(blob);

      window.open(url, "_blank", "noopener");

      // Revoked once the new tab has had time to read it. Revoking
      // immediately races the tab that is loading it; never revoking leaks
      // the whole PDF for the life of the page.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "Could not render a preview of this report.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="flex flex-col items-end gap-xs">
      <Button type="button" disabled={busy} onClick={() => void open()}>
        {busy ? "Rendering…" : "Report preview"}
      </Button>
      {error ? (
        <span role="alert" className="text-caption text-error">
          {error}
        </span>
      ) : null}
    </span>
  );
}
