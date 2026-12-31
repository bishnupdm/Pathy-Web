"use client";

import { useEffect, useState } from "react";

import { apiBlob } from "@/lib/api-client";
import { renderFailure } from "./types";
import type { RenderFailure, Report, ReportVersion } from "./types";

/** The PDF of the version on screen, for the page that shows it and the buttons that print it. */
export interface VersionPdf {
  /** Where it is, for somebody who wants it before the page does. Null for the live document. */
  path: string | null;
  /** Null while it is being made, or where it could not be. */
  bytes: Blob | null;
  url: string | null;
  failure: RenderFailure | null;
}

const NONE = { bytes: null, url: null, failure: null };

/**
 * One request for both. The server draws it in the template as it is now, the same as the
 * patient's copy (docs/API.md §20).
 */
export function useVersionPdf(
  report: Report | undefined,
  /** Null while the live document is the one shown. */
  version: ReportVersion | null,
  /** The document is on screen, or was. Until then nothing is fetched. */
  wanted: boolean,
): VersionPdf {
  /** What has arrived, and for which copy, so that "still loading" is worked out and never set. */
  const [settled, setSettled] = useState<(Omit<VersionPdf, "path"> & { copy: string }) | null>(
    null,
  );

  const path =
    report === undefined || version === null
      ? null
      : `/api/v1/reports/${report.id}/versions/${version.id}/pdf`;
  /** An unreleased version is made again in place, so its address does not say which copy. */
  const copy = path === null ? null : `${path} ${version?.generatedAt ?? ""}`;

  useEffect(() => {
    if (path === null || copy === null || !wanted) return;

    const controller = new AbortController();
    let url: string | null = null;

    apiBlob(path, { signal: controller.signal })
      .then((bytes) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(bytes);
        setSettled({ copy, bytes, url, failure: null });
      })
      .catch((caught: unknown) => {
        // An abort is the page moving on, not a failure to show.
        if (controller.signal.aborted) return;
        setSettled({
          copy,
          bytes: null,
          url: null,
          failure: renderFailure(caught, "The document could not be fetched."),
        });
      });

    return () => {
      controller.abort();
      // Somebody stepping through six versions would otherwise leave six whole
      // PDFs alive for as long as the tab is open.
      if (url !== null) URL.revokeObjectURL(url);
    };
  }, [path, copy, wanted]);

  return { path, ...(copy !== null && settled?.copy === copy ? settled : NONE) };
}
