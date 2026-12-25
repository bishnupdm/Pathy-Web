"use client";

import { useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { CopyButton } from "@/components/ui/copy-button";
import { DescriptionList, Fact } from "@/components/ui/description-list";
import { EditablePanel } from "@/components/ui/editable-panel";
import { TextAreaField, TextField } from "@/components/ui/field";
import type { Branding } from "@/features/document-templates/types";

/**
 * Who this laboratory is, and the one place it is edited from.
 *
 * The screen used to read only and send an administrator to
 * `/settings/document-templates` to change anything. Editing here was asked
 * for directly, 2026-12-25 — *an edit option, except the Lab ID* — and the
 * exception is the whole shape of this component.
 *
 * ## The Lab ID is never a field
 *
 * It is minted, never chosen (`labman-server/src/tenant/lab-id-format.ts`),
 * it is stamped on every one of this laboratory's requests, and their old
 * log lines carry whatever it was at the time. An input over it would offer
 * a change the server has no endpoint for — nothing in the API renames a
 * laboratory — and would invite one that silently breaks the only thread
 * tying a support conversation to the log. So it stays a fact in both modes,
 * with its copy icon, and the form opens around it.
 *
 * The panel chrome — `Edit`, `Save`, `Cancel`, the failure alert — is
 * `EditablePanel`'s, shared with `/profile`'s account card. What stays here
 * is what only this card knows: which values, and which one is not editable.
 *
 * ## The editor is this card, not a drawer
 *
 * Six short values the administrator is already looking at: a drawer would
 * cover the thing being edited, and `Edit` → fields in place is what
 * `/settings/report-identity` did for the same values before templates
 * replaced it. Nothing is saved until **Save**, which sends one `PUT
 * /branding` — the same endpoint the document-templates workspace writes,
 * so there is no second definition of what branding means.
 *
 * ## It never pretends to more authority than it has
 *
 * `Edit` renders only with `tenant:manage`, which is what `PUT /branding`
 * requires. `useAuth().can` hides an action the server would refuse and
 * authorises nothing (docs/UI_UX.md §9.1).
 */

/** The six fields this card writes. Colours and typefaces stay with the templates workspace. */
type Draft = Pick<
  Branding,
  "name" | "registrationNumber" | "phone" | "email" | "website" | "address"
>;

const EMPTY: Draft = {
  name: null,
  registrationNumber: null,
  phone: null,
  email: null,
  website: null,
  address: null,
};

function draftOf(branding: Branding | null): Draft {
  if (!branding) return EMPTY;
  return {
    name: branding.name,
    registrationNumber: branding.registrationNumber,
    phone: branding.phone,
    email: branding.email,
    website: branding.website,
    address: branding.address,
  };
}

export function LabIdentityCard({
  labId,
  branding,
  canManage,
  loading,
  onSaved,
}: {
  /** `tenants.code`, or null for a session with no laboratory chosen. */
  labId: string | null;
  branding: Branding | null;
  canManage: boolean;
  loading: boolean;
  /** The row the server answered with, so the card and the hook agree. */
  onSaved: (branding: Branding) => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const editing = draft !== null;

  function edit(): void {
    setError(null);
    setDraft(draftOf(branding));
  }

  function cancel(): void {
    setError(null);
    setDraft(null);
  }

  function change(field: keyof Draft, value: string): void {
    // Empty is sent as `null`, not `""`: the server trims to null anyway
    // (`UpdateBrandingDto`), and a blank string in the column would print as
    // a blank line on a report rather than fall back to the branch.
    setDraft((current) =>
      current ? { ...current, [field]: value === "" ? null : value } : current,
    );
  }

  async function save(): Promise<void> {
    if (!draft) return;

    setSaving(true);
    setError(null);
    try {
      const saved = await apiData<Branding>("/api/v1/branding", { method: "PUT", body: draft });
      onSaved(saved);
      setDraft(null);
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : "Those changes could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <EditablePanel
      title="Laboratory"
      canEdit={canManage}
      editing={editing}
      onEdit={edit}
      onCancel={cancel}
      onSave={() => void save()}
      saving={saving}
      busy={loading}
      error={error}
      footnote="A branch that sets its own legal name, address, phone, email or accreditation number prints that instead. These are what the rest of the laboratory falls back to."
    >
      <DescriptionList columns={3}>
        {/* **The Lab ID**, in both modes and editable in neither. Nine
            characters of letters and digits, minted by the system; it is the
            identifier the server stamps on every request this laboratory
            makes, so it is the one value here a support conversation can
            start from. Not the tenant UUID — only this one can be read down
            a telephone. */}
        <Fact label="Lab ID">
          <span className="inline-flex items-center gap-xs">
            <span className="font-mono">{labId}</span>
            {labId === null ? null : (
              <CopyButton
                icon
                value={labId}
                label="Copy Lab ID"
                copiedLabel="Lab ID copied"
                announcement="Lab ID copied to the clipboard."
              />
            )}
          </span>
        </Fact>

        {editing ? (
          <>
            <TextField
              label="Registered name"
              value={draft.name ?? ""}
              maxLength={200}
              onChange={(event) => change("name", event.target.value)}
            />
            <TextField
              label="Registration number"
              value={draft.registrationNumber ?? ""}
              maxLength={100}
              onChange={(event) => change("registrationNumber", event.target.value)}
            />
            <TextField
              label="Phone"
              type="tel"
              value={draft.phone ?? ""}
              maxLength={60}
              onChange={(event) => change("phone", event.target.value)}
            />
            <TextField
              label="Email"
              type="email"
              value={draft.email ?? ""}
              maxLength={255}
              onChange={(event) => change("email", event.target.value)}
            />
            <TextField
              label="Website"
              value={draft.website ?? ""}
              maxLength={255}
              onChange={(event) => change("website", event.target.value)}
            />
          </>
        ) : (
          <>
            <Fact label="Registered name">{branding?.name ?? undefined}</Fact>
            <Fact label="Registration number">{branding?.registrationNumber ?? undefined}</Fact>
            <Fact label="Phone">{branding?.phone ?? undefined}</Fact>
            <Fact label="Email">{branding?.email ?? undefined}</Fact>
            <Fact label="Website">{branding?.website ?? undefined}</Fact>
          </>
        )}
      </DescriptionList>

      {/* The address is its own row rather than a cell: it is three lines of
          a letterhead, and a 1/3-width input is the wrong shape for it. */}
      <div className="mt-lg">
        {editing ? (
          <TextAreaField
            label="Address"
            rows={3}
            value={draft.address ?? ""}
            maxLength={2000}
            onChange={(event) => change("address", event.target.value)}
          />
        ) : (
          <DescriptionList columns={2}>
            <Fact label="Address">{branding?.address ?? undefined}</Fact>
          </DescriptionList>
        )}
      </div>
    </EditablePanel>
  );
}
