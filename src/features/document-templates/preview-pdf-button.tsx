"use client";

import { useState } from "react";
import { ExternalLink } from "lucide-react";

import { apiBlob } from "@/lib/api-client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { renderFailure } from "@/features/reports/types";
import type { RenderFailure } from "@/features/reports/types";
import type { DocumentType } from "./types";

/**
 * Render the sample through the real printing pipeline.
 *
 * ## Why this is not a link
 *
 * The endpoint needs an `Authorization` header, and the access token lives
 * in a module variable rather than a cookie so that injected script cannot
 * read it (docs/API.md §9). A browser following an `<a href>` would send
 * neither and get a 401. So the bytes are fetched like any other call and
 * handed to a new tab as an object URL — exactly what
 * `ReportPreviewButton` does, and for exactly the same reason.
 *
 * ## Why a 503 is said differently
 *
 * It means there is no Chromium to render with, which is a deployment fact
 * rather than a problem with the template somebody is editing. This is the
 * screen where a person is checking a header band; "something went wrong"
 * would send them back to the header band.
 *
 * The on-screen preview beside this needs no browser at all, so a
 * laboratory with no Chromium can still configure its documents — it simply
 * cannot render a PDF of one, which is what the `reports` feature gates
 * everywhere else too.
 */
export function PreviewPdfButton({
  documentType,
  scopeQuery,
}: {
  documentType: DocumentType;
  /** `?branchId=…` or an empty string. */
  scopeQuery: string;
}) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<RenderFailure | null>(null);

  async function open() {
    setBusy(true);
    setFailure(null);

    try {
      const blob = await apiBlob(
        `/api/v1/document-templates/${documentType}/preview.pdf${scopeQuery}`,
      );
      const url = URL.createObjectURL(blob);

      window.open(url, "_blank", "noopener");

      // Revoked once the new tab has had time to read it. Revoking
      // immediately races the tab that is loading it; never revoking leaks
      // the whole PDF for the life of the page.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (caught) {
      setFailure(renderFailure(caught, "Could not render this template as a PDF."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="flex flex-col items-end gap-xs">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        loading={busy}
        loadingLabel="Rendering…"
        icon={<ExternalLink aria-hidden="true" className="size-4" />}
        onClick={() => void open()}
      >
        Open as PDF
      </Button>

      {failure === null ? null : (
        <Alert tone={failure.tone} title={failure.title} className="max-w-100 text-left">
          {failure.message}
        </Alert>
      )}
    </span>
  );
}
