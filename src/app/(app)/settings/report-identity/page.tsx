"use client";

import { useCallback, useEffect, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/lib/use-toast";
import { AuthenticatedImage } from "@/features/report-identity/authenticated-image";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FILTER_CONTROL, FilterField } from "@/components/ui/filter-bar";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { TextAreaField, TextField } from "@/components/ui/field";
import { SignatoryList } from "@/features/report-identity/signatory-list";
import { IMAGE_ACCEPT, MAX_IMAGE_BYTES } from "@/features/report-identity/types";
import type { ReportIdentity } from "@/features/report-identity/types";

/**
 * What a branch prints on its reports — docs/PHASES.md Phase 12.1,
 * docs/DESIGN.md §82.
 *
 * Laboratory configuration rather than an operational screen, so it follows
 * the master-data patterns: a form, not a worklist. It is the only way into
 * the identity a report carries, and it exists in this slice because the
 * identity would otherwise be unreachable from the product.
 *
 * ## One branch at a time
 *
 * The branch picker comes from the session's own grant, deliberately — not
 * from `GET /branches`, which lists every branch the laboratory has. A user
 * may only configure the identity of a branch they can actually act in, and
 * the two lists are different sets (docs/MULTI_TENANCY.md §11). Keep it this
 * way now that a branch list endpoint exists.
 *
 * ## The letterhead is shown, not just named
 *
 * A file id tells an administrator nothing about whether the right artwork
 * is loaded. The image is fetched through the authenticated endpoint and
 * shown, because the only useful confirmation is seeing it.
 */
export default function ReportIdentityPage() {
  const { user, can } = useAuth();
  const toast = useToast();
  const branches = user?.activeTenant?.branches ?? [];

  const [branchId, setBranchId] = useState<string>(() => branches[0]?.id ?? "");
  const [identity, setIdentity] = useState<ReportIdentity | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  // Starts false when there is no branch to load: a membership with no
  // branch access has nothing to wait for, and setting it inside the effect
  // instead would be a render-then-correct.
  const [loading, setLoading] = useState(() => branches.length > 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  const reload = useCallback(() => setRefreshToken((token) => token + 1), []);

  useEffect(() => {
    if (branchId === "") return;

    const controller = new AbortController();

    apiData<ReportIdentity>(`/api/v1/branches/${branchId}/report-identity`, {
      signal: controller.signal,
    })
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setIdentity(loaded);
        setForm(seed(loaded));
        setError(null);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof ApiError ? caught.message : "Could not load this branch.");
        setLoading(false);
      });

    return () => controller.abort();
  }, [branchId, refreshToken]);

  if (!can("branch:read")) {
    return (
      <Alert tone="info" title="No access to branch settings">
        You do not have permission to view them. An administrator can grant it.
      </Alert>
    );
  }

  if (loading) return <DetailSkeleton label="Loading this branch's report identity" />;

  if (branchId === "") {
    return (
      <Alert tone="info" title="No branch to configure">
        You have no branch access in this laboratory, so there is nothing to configure here.
      </Alert>
    );
  }

  const editable = can("branch:manage");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const updated = await apiData<ReportIdentity>(
        `/api/v1/branches/${branchId}/report-identity`,
        {
          method: "PUT",
          body: {
            legalName: form.legalName ?? "",
            accreditationNumber: form.accreditationNumber ?? "",
            address: form.address ?? "",
            phone: form.phone ?? "",
            email: form.email ?? "",
            reportFooter: form.reportFooter ?? "",
          },
        },
      );

      setIdentity(updated);
      setForm(seed(updated));
      // A toast rather than a banner that stays: the change is done, and
      // §46 reserves persistent messages for what still needs acting on.
      toast.success("Saved — new reports will carry these details");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save these settings.");
    } finally {
      setBusy(false);
    }
  }

  async function upload(file: File) {
    if (file.size > MAX_IMAGE_BYTES) {
      setError(`That image is larger than ${String(MAX_IMAGE_BYTES / 1024 / 1024)} MB.`);
      return;
    }

    setBusy(true);
    setError(null);

    const body = new FormData();
    body.append("file", file);

    try {
      const updated = await apiData<ReportIdentity>(
        `/api/v1/branches/${branchId}/report-identity/letterhead`,
        { method: "POST", body },
      );
      setIdentity(updated);
      reload();
      toast.success("Letterhead updated");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not upload that image.");
    } finally {
      setBusy(false);
    }
  }

  async function clearLetterhead() {
    setBusy(true);
    setError(null);

    try {
      const updated = await apiData<ReportIdentity>(
        `/api/v1/branches/${branchId}/report-identity/letterhead`,
        { method: "DELETE" },
      );
      setIdentity(updated);
      reload();
      toast.success("Letterhead removed — reports print the legal name as text");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not remove the letterhead.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Report identity"
        description="What this branch prints at the head and foot of a report."
        action={
          branches.length > 1 ? (
            /* The session's own grant, never `GET /branches`: a user may
               only configure the identity of a branch they can act in, and
               the two lists are different sets (docs/MULTI_TENANCY.md §11). */
            <FilterField label="Branch">
              <select
                aria-label="Branch"
                value={branchId}
                onChange={(event) => setBranchId(event.target.value)}
                className={FILTER_CONTROL}
              >
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </FilterField>
          ) : undefined
        }
      />

      {error ? <Alert tone="error">{error}</Alert> : null}

      <Surface level="outline" padding="md" as="section" className="flex flex-col gap-lg">
        <div className="flex flex-col gap-xs">
          <h2 className="text-section-title text-ink">Letterhead</h2>
          <p className="text-small text-ink-secondary">
            Printed at the head of every report this branch issues, in place of the typeset name.
            PNG, JPEG or WebP, up to {String(MAX_IMAGE_BYTES / 1024 / 1024)} MB.
          </p>
        </div>

        {identity?.letterheadFileId ? (
          <AuthenticatedImage
            // Keyed on the file id, so replacing the letterhead refetches
            // rather than showing the previous object URL.
            key={identity.letterheadFileId}
            path={`/api/v1/branches/${branchId}/report-identity/letterhead`}
            alt="The letterhead this branch prints"
            className="max-h-30 max-w-full self-start rounded-md border border-border bg-surface-subtle p-md"
          />
        ) : (
          <p className="text-small text-ink-muted">
            No letterhead. Reports print the legal name as text instead.
          </p>
        )}

        {editable ? (
          <div className="flex flex-wrap items-center gap-md">
            <label className="inline-flex">
              <span className="sr-only-label">Upload a letterhead</span>
              <input
                type="file"
                accept={IMAGE_ACCEPT}
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  // Cleared so choosing the same file twice fires again.
                  event.target.value = "";
                  if (file) void upload(file);
                }}
                className="text-small text-ink-secondary file:mr-md file:h-(--control-height-desktop) file:rounded-md file:border file:border-border-strong file:bg-surface file:px-lg file:text-button file:text-ink"
              />
            </label>

            {identity?.letterheadFileId ? (
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => void clearLetterhead()}
              >
                Remove
              </Button>
            ) : null}
          </div>
        ) : null}
      </Surface>

      <form onSubmit={(event) => void save(event)} className="flex flex-col gap-lg">
        <Surface
          level="outline"
          padding="md"
          as="section"
          className="grid gap-lg tablet:grid-cols-2"
        >
          <div className="tablet:col-span-2">
            <TextField
              label="Legal name"
              value={form.legalName ?? ""}
              disabled={!editable}
              onChange={(event) => setForm((c) => ({ ...c, legalName: event.target.value }))}
              hint={`The entity accountable for the report. Left blank, reports print “${identity?.branchName ?? ""}”.`}
            />
          </div>

          <TextField
            label="Accreditation number"
            value={form.accreditationNumber ?? ""}
            disabled={!editable}
            onChange={(event) =>
              setForm((c) => ({ ...c, accreditationNumber: event.target.value }))
            }
          />

          <TextField
            label="Phone"
            value={form.phone ?? ""}
            disabled={!editable}
            onChange={(event) => setForm((c) => ({ ...c, phone: event.target.value }))}
          />

          <TextField
            label="Email"
            value={form.email ?? ""}
            disabled={!editable}
            onChange={(event) => setForm((c) => ({ ...c, email: event.target.value }))}
          />

          <div className="tablet:col-span-2">
            <TextAreaField
              label="Address block"
              rows={3}
              value={form.address ?? ""}
              disabled={!editable}
              onChange={(event) => setForm((c) => ({ ...c, address: event.target.value }))}
              hint="Printed under the letterhead. Line breaks are kept."
            />
          </div>

          <div className="tablet:col-span-2">
            <TextAreaField
              label="Report footer"
              rows={3}
              value={form.reportFooter ?? ""}
              disabled={!editable}
              onChange={(event) => setForm((c) => ({ ...c, reportFooter: event.target.value }))}
              hint="The standing note along the foot — disclaimers, scope of accreditation."
            />
          </div>
        </Surface>

        {editable ? (
          <div className="flex justify-end">
            <Button type="submit" variant="primary" loading={busy} loadingLabel="Saving…">
              Save
            </Button>
          </div>
        ) : null}
      </form>

      {identity ? (
        <SignatoryList
          branchId={branchId}
          signatories={identity.signatories}
          editable={editable}
          onChanged={reload}
        />
      ) : null}
    </div>
  );
}

/** The form, seeded from what is stored. Null becomes an empty box. */
function seed(identity: ReportIdentity): Record<string, string> {
  return {
    legalName: identity.legalName ?? "",
    accreditationNumber: identity.accreditationNumber ?? "",
    address: identity.address ?? "",
    phone: identity.phone ?? "",
    email: identity.email ?? "",
    reportFooter: identity.reportFooter ?? "",
  };
}
