"use client";

import { useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { TextField } from "@/components/ui/field";
import { StatusBadge } from "@/components/status-badge";
import { AuthenticatedImage } from "./authenticated-image";
import { IMAGE_ACCEPT, MAX_IMAGE_BYTES } from "./types";
import type { Signatory } from "./types";

/**
 * Who may sign this branch's reports — docs/PHASES.md Phase 12.1.
 *
 * ## Retired, not deleted
 *
 * The action is "Retire" and it leaves the row in the list with a badge,
 * because a released report names the person who signed it and Phase 12.2
 * resolves that attribution through these rows. A list that let somebody
 * delete one would let them make a released document unable to say who
 * stood behind it — so the screen says what the server does.
 *
 * ## The signature is shown
 *
 * The same reasoning as the letterhead: a file id tells an administrator
 * nothing about whether the right image is loaded.
 */
export function SignatoryList({
  branchId,
  signatories,
  editable,
  onChanged,
}: {
  branchId: string;
  signatories: readonly Signatory[];
  editable: boolean;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState<Signatory | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function retire(signatory: Signatory) {
    setBusy(true);
    setError(null);

    try {
      await apiData(`/api/v1/branches/${branchId}/signatories/${signatory.id}`, {
        method: "DELETE",
      });
      onChanged();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not retire that signatory.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadSignature(signatory: Signatory, file: File) {
    if (file.size > MAX_IMAGE_BYTES) {
      setError(`That image is larger than ${String(MAX_IMAGE_BYTES / 1024 / 1024)} MB.`);
      return;
    }

    setBusy(true);
    setError(null);

    const body = new FormData();
    body.append("file", file);

    try {
      await apiData(`/api/v1/branches/${branchId}/signatories/${signatory.id}/signature`, {
        method: "POST",
        body,
      });
      onChanged();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not upload that signature.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-lg">
      <div className="flex flex-wrap items-center justify-between gap-md">
        <div className="flex flex-col gap-xs">
          <h2 className="text-section-title text-ink">Authorised signatories</h2>
          <p className="text-small text-ink-secondary">
            Printed along the foot of a report. Retired signatories stay listed, because a released
            report names the person who signed it.
          </p>
        </div>

        {editable ? (
          <Button type="button" onClick={() => setEditing("new")}>
            Add a signatory
          </Button>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="rounded-sm bg-error-soft px-md py-sm text-small text-error">
          {error}
        </p>
      ) : null}

      {signatories.length === 0 ? (
        <p className="rounded-lg border border-border bg-surface px-xl py-lg text-small text-ink-secondary">
          No signatories. A report will print a ruled line for a signature instead.
        </p>
      ) : (
        <ul className="flex flex-col gap-md">
          {signatories.map((signatory) => (
            <li
              key={signatory.id}
              className="flex flex-wrap items-start justify-between gap-lg rounded-lg border border-border bg-surface p-lg"
            >
              <div className="flex flex-col gap-xs">
                <span className="flex items-center gap-md">
                  <span className="text-body font-semibold text-ink">{signatory.name}</span>
                  <StatusBadge tone={signatory.status === "ACTIVE" ? "verified" : "cancelled"}>
                    {signatory.status === "ACTIVE" ? "Active" : "Retired"}
                  </StatusBadge>
                </span>
                {signatory.designation ? (
                  <span className="text-small text-ink-secondary">{signatory.designation}</span>
                ) : null}
                {signatory.registrationNumber ? (
                  <span className="text-caption text-ink-muted">
                    Reg. {signatory.registrationNumber}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-col items-end gap-sm">
                {signatory.signatureFileId ? (
                  <AuthenticatedImage
                    key={signatory.signatureFileId}
                    path={`/api/v1/branches/${branchId}/signatories/${signatory.id}/signature`}
                    alt={`${signatory.name}'s signature`}
                    className="max-h-[48px] max-w-[180px] rounded-sm border border-border bg-surface-subtle p-sm"
                  />
                ) : (
                  <span className="text-caption text-ink-muted">No signature image</span>
                )}

                {editable ? (
                  <div className="flex flex-wrap items-center justify-end gap-sm">
                    <label className="inline-flex">
                      <span className="sr-only-label">Upload a signature for {signatory.name}</span>
                      <input
                        type="file"
                        accept={IMAGE_ACCEPT}
                        disabled={busy}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          if (file) void uploadSignature(signatory, file);
                        }}
                        className="w-[220px] text-caption text-ink-secondary file:mr-sm file:h-[32px] file:rounded-sm file:border file:border-border-strong file:bg-surface file:px-md file:text-caption file:text-ink"
                      />
                    </label>

                    <Button type="button" onClick={() => setEditing(signatory)}>
                      Edit
                    </Button>

                    {signatory.status === "ACTIVE" ? (
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => void retire(signatory)}
                      >
                        Retire
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <SignatoryForm
        branchId={branchId}
        signatory={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          onChanged();
        }}
      />
    </section>
  );
}

/** Add or edit one signatory. */
function SignatoryForm({
  branchId,
  signatory,
  onClose,
  onSaved,
}: {
  branchId: string;
  signatory: Signatory | "new" | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const existing = signatory === "new" || signatory === null ? null : signatory;

  const [name, setName] = useState("");
  const [designation, setDesignation] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Seeded when a different signatory is opened.
   *
   * Adjusted during render rather than in an effect, which would paint the
   * previous person's details for a frame first — the same pattern
   * `CriticalCallForm` uses.
   */
  const key = existing?.id ?? (signatory === "new" ? "new" : null);
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) {
    setLastKey(key);
    setName(existing?.name ?? "");
    setDesignation(existing?.designation ?? "");
    setRegistrationNumber(existing?.registrationNumber ?? "");
    setError(null);
  }

  if (signatory === null) return null;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    const body = {
      name: name.trim(),
      designation: designation.trim(),
      registrationNumber: registrationNumber.trim(),
    };

    try {
      if (existing === null) {
        await apiData(`/api/v1/branches/${branchId}/signatories`, { method: "POST", body });
      } else {
        await apiData(`/api/v1/branches/${branchId}/signatories/${existing.id}`, {
          method: "PUT",
          body,
        });
      }
      onSaved();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save that signatory.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer
      open
      title={existing === null ? "Add a signatory" : "Edit signatory"}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-sm">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="signatory-form"
            variant="primary"
            disabled={busy || name.trim() === ""}
          >
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      }
    >
      <form
        id="signatory-form"
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-lg"
      >
        {error ? (
          <p role="alert" className="rounded-sm bg-error-soft px-md py-sm text-small text-error">
            {error}
          </p>
        ) : null}

        <TextField
          label="Name"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
          hint="As it prints under the signature."
        />

        <TextField
          label="Designation"
          value={designation}
          onChange={(event) => setDesignation(event.target.value)}
          hint="Consultant Pathologist, Chief Technologist."
        />

        <TextField
          label="Registration number"
          value={registrationNumber}
          onChange={(event) => setRegistrationNumber(event.target.value)}
          hint="The council registration a signed report is expected to carry."
        />
      </form>
    </Drawer>
  );
}
