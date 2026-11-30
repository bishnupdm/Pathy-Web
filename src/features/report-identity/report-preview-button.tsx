"use client";

import { useState } from "react";

import { apiBlob } from "@/lib/api-client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { renderFailure } from "@/features/reports/types";
import type { RenderFailure } from "@/features/reports/types";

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
 *
 * A **503** from here means there is no Chromium to render with, which is a
 * deployment fact rather than a problem with this branch's report identity.
 * It is shown as such (docs/UI_IMPLEMENTATION_PLAN.md UI-9 task 6) — this is
 * the screen where somebody is checking a letterhead, and "something went
 * wrong" would send them looking at the letterhead.
 */
export function ReportPreviewButton({ orderId }: { orderId: string }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<RenderFailure | null>(null);

  async function open() {
    setBusy(true);
    setFailure(null);

    try {
      const blob = await apiBlob(`/api/v1/orders/${orderId}/report/preview.pdf`);
      const url = URL.createObjectURL(blob);

      window.open(url, "_blank", "noopener");

      // Revoked once the new tab has had time to read it. Revoking
      // immediately races the tab that is loading it; never revoking leaks
      // the whole PDF for the life of the page.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (caught) {
      setFailure(renderFailure(caught, "Could not render a preview of this report."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="flex flex-col items-end gap-xs">
      <Button type="button" loading={busy} loadingLabel="Rendering…" onClick={() => void open()}>
        Report preview
      </Button>

      {failure ? (
        <Alert tone={failure.tone} title={failure.title} className="max-w-100 text-left">
          {failure.message}
        </Alert>
      ) : null}
    </span>
  );
}
