"use client";

import { useCallback, useEffect, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { Alert } from "@/components/ui/alert";
import { SignatoryList } from "@/features/report-identity/signatory-list";
import type { ReportIdentity } from "@/features/report-identity/types";

/**
 * Who may sign this branch's reports
 * (docs/PHASES.md Phase 12.1, docs/UI_IMPLEMENTATION_PLAN.md §AD.11).
 *
 * ## Why it is here rather than on a screen of its own
 *
 * `/settings/report-identity` held it, and that screen also held the
 * letterhead, the legal name and the accreditation number — all of which
 * this workspace now owns. Two screens that both configure what a report
 * prints is the second copy `AGENTS.md`'s standing instruction exists to
 * prevent, so the route redirects here and the list came with it.
 *
 * `SignatoryList` is reused **unchanged**: it is lifted from a working
 * screen, so the screen it came from is provably unaffected and its own
 * behaviour — retire rather than delete, one signatory per user, the
 * signature image served through the authenticated route — comes along
 * with it.
 *
 * ## It is per branch, and that is not this workspace's branch picker
 *
 * A signatory belongs to a location: the pathologist who signs in
 * Bhubaneswar is not the one who signs in Cuttack, and
 * `report_signatories` is keyed on the branch for exactly that reason. So
 * this reads the branch the workspace is configuring, and when the
 * workspace is on the laboratory default it reads the caller's own branch —
 * the laboratory they are standing in.
 */
export function SignatoriesSection({
  branchId,
  editable,
}: {
  branchId: string | null;
  editable: boolean;
}) {
  // The loaded row carries the branch it was loaded for, so "still
  // loading" is derived rather than a flag an effect has to set — which
  // also means switching branch never shows one branch's signatories under
  // another's heading.
  const [loaded, setLoaded] = useState<{ branchId: string; identity: ReportIdentity } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState(0);

  const reload = useCallback(() => {
    setToken((value) => value + 1);
  }, []);

  useEffect(() => {
    if (branchId === null) return;

    const controller = new AbortController();

    apiData<ReportIdentity>(`/api/v1/branches/${branchId}/report-identity`, {
      signal: controller.signal,
    })
      .then((identity) => {
        if (controller.signal.aborted) return;
        setLoaded({ branchId, identity });
        setError(null);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          caught instanceof ApiError ? caught.message : "Could not load this branch's signatories.",
        );
      });

    return () => {
      controller.abort();
    };
  }, [branchId, token]);

  const identity = loaded !== null && loaded.branchId === branchId ? loaded.identity : null;

  if (branchId === null) {
    return (
      <Alert tone="info" title="Signatories belong to a branch">
        A signatory signs for one location, so there is no laboratory-wide list. Choose a branch
        above to see and change its signatories.
      </Alert>
    );
  }

  if (error !== null) {
    return (
      <Alert tone="error" title="Could not load signatories">
        {error}
      </Alert>
    );
  }

  if (identity === null) {
    return <p className="text-caption text-ink-muted">Loading signatories…</p>;
  }

  return (
    <SignatoryList
      branchId={branchId}
      signatories={identity.signatories}
      editable={editable}
      onChanged={reload}
    />
  );
}
