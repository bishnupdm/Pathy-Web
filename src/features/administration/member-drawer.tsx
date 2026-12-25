"use client";

import { useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { SelectField, TextField } from "@/components/ui/field";
import { Surface } from "@/components/ui/surface";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";

import { CheckboxGroup } from "./checkbox-group";
import { CredentialNotice } from "./credential-notice";
import { PermissionPicker } from "./permission-picker";
import { MEMBER_STATUSES, MEMBER_STATUS_LABEL } from "./types";
import type { Member, MemberStatus } from "./types";

/** Which part of the drawer is mid-save, so only that button shows it. */
type Busy = "details" | "permissions" | "branches" | "status" | "reset" | null;

/**
 * Manage one member.
 *
 * Four sections, each saving on its own, because each is a different grant
 * with a different endpoint and a different permission behind it — and
 * because an administrator fixing somebody's branch access should not have
 * to re-submit their phone number to do it.
 *
 * **Permissions are granted here, directly.** There is no role to assign as
 * of 2026-12-25 — `PUT /members/:membershipId/permissions` replaces the
 * whole set, and `PermissionService.permissionsFor` reads nothing else
 * (migration `PerMemberPermissions`).
 */
export function MemberDrawer({
  member,
  onClose,
  onChanged,
}: {
  member: Member | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const branches = useCatalogueOptions("branches");

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [permissions, setPermissions] = useState<string[]>([]);
  const [branchIds, setBranchIds] = useState<string[]>([]);
  const [status, setStatus] = useState<MemberStatus>("ACTIVE");
  /**
   * What the server now holds, which is not `member.status`.
   *
   * The list behind this drawer is only refetched on close, so the prop goes
   * stale the moment a change is saved. Without this, the Apply button stays
   * live against a value already applied and offers to re-send it.
   */
  const [appliedStatus, setAppliedStatus] = useState<MemberStatus>("ACTIVE");

  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<"status" | "reset" | null>(null);
  const [credential, setCredential] = useState<string | null>(null);

  /** Re-seed whenever the drawer opens on a different member. */
  const [seededFor, setSeededFor] = useState<string | null>(null);
  if (member && seededFor !== member.membershipId) {
    setSeededFor(member.membershipId);
    setName(member.name);
    setPhone(member.phone ?? "");
    setPermissions([...member.permissions]);
    setBranchIds(member.branches.map((branch) => branch.id));
    setStatus(member.status);
    setAppliedStatus(member.status);
    setBusy(null);
    setError(null);
    setSaved(null);
    setConfirming(null);
    setCredential(null);
  }

  if (!member) return null;

  /**
   * Your own row is read-only in the parts that could lock you out.
   *
   * The server refuses a self status change outright; mirroring it here
   * means the control is absent rather than present-and-refused
   * (docs/DESIGN.md §64). **Your own permissions are refused too**, and for
   * the stronger reason: reaching this drawer means holding `user:manage`,
   * so an administrator who could strip themselves of it would be the one
   * person nobody can put back — "you cannot change your own access" is the
   * whole lockout guarantee (`AGENTS.md`).
   */
  const isSelf = member.membershipId === user?.activeTenant?.membershipId;

  function close() {
    const changed = saved !== null || credential !== null;
    setSeededFor(null);
    onClose();
    if (changed) onChanged();
  }

  async function run(which: Exclude<Busy, null>, action: () => Promise<void>, message: string) {
    setBusy(which);
    setError(null);
    setSaved(null);
    try {
      await action();
      setSaved(message);
      setConfirming(null);
      // A toast rather than a banner inside the drawer: four sections each
      // with their own confirmation stacked up, and the one that mattered
      // scrolled away (docs/DESIGN.md §46).
      toast.success(message);
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "That did not work. Check the connection.",
      );
    } finally {
      setBusy(null);
    }
  }

  if (credential) {
    return (
      <Drawer open title="Password reset" onClose={close}>
        <CredentialNotice password={credential} email={member.email} onDone={close} />
      </Drawer>
    );
  }

  return (
    <Drawer
      open
      title={member.name}
      onClose={close}
      footer={
        <Button type="button" onClick={close}>
          Close
        </Button>
      }
    >
      <div className="flex flex-col gap-xl">
        <div>
          <p className="font-mono text-small text-ink-secondary">{member.email}</p>
          {member.accountStatus !== "ACTIVE" ? (
            <Alert tone="warning" className="mt-sm">
              This person&rsquo;s platform account is{" "}
              {MEMBER_STATUS_LABEL[member.accountStatus].toLowerCase()}, so they cannot sign in
              anywhere. That is set outside this laboratory and cannot be changed here.
            </Alert>
          ) : null}
        </div>

        {/* The refusal stays in the drawer — it needs acting on, and §46
            reserves a persistent message for exactly that. */}
        {error ? <Alert tone="error">{error}</Alert> : null}

        <Section title="Details">
          <TextField
            label="Full name"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <TextField
            label="Phone"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
          <SectionAction
            busy={busy === "details"}
            label="Save details"
            onClick={() =>
              void run(
                "details",
                () =>
                  apiData(`/api/v1/members/${member.membershipId}`, {
                    method: "PATCH",
                    body: { name, phone },
                  }),
                "Details saved",
              )
            }
          />
        </Section>

        {/* **The owner's permissions are not configurable, and neither are
            your own.** The owner holds the whole catalogue by owning the
            account, and an administrator editing their own access is how a
            laboratory loses its last administrator — the server refuses
            both, so both sections are absent rather than
            present-and-refused (docs/DESIGN.md §64). Details and branches
            stay editable for the owner: ownership is about what they may
            do, not what they are called or where they work. */}
        {member.isOwner ? null : isSelf ? (
          <Section title="Permissions" description="What this person may do.">
            <Alert tone="info" title="You cannot change your own permissions">
              Ask the account owner, or another administrator, to change them for you. This is what
              stops a laboratory being left with nobody who can restore anybody&rsquo;s access.
            </Alert>
          </Section>
        ) : (
          <Section
            title="Permissions"
            description="What this person may do. Granted to them individually — there are no job roles to pick from."
          >
            <PermissionPicker selected={permissions} onChange={setPermissions} />
            <SectionAction
              busy={busy === "permissions"}
              label="Save permissions"
              onClick={() =>
                void run(
                  "permissions",
                  () =>
                    apiData(`/api/v1/members/${member.membershipId}/permissions`, {
                      method: "PUT",
                      body: { permissions },
                    }),
                  "Permissions saved",
                )
              }
            />
          </Section>
        )}

        <Section
          title="Branches"
          description="Where this person may work. No branches means no access to any — it never means all of them."
        >
          <CheckboxGroup
            legend="Branches granted"
            choices={branches.map((branch) => ({ value: branch.value, label: branch.label }))}
            selected={branchIds}
            onChange={setBranchIds}
            empty="This laboratory has no active branches."
          />
          <SectionAction
            busy={busy === "branches"}
            label="Save branches"
            onClick={() =>
              void run(
                "branches",
                () =>
                  apiData(`/api/v1/members/${member.membershipId}/branches`, {
                    method: "PUT",
                    body: { branchIds },
                  }),
                "Branch access saved",
              )
            }
          />
        </Section>

        <Section title="Access">
          {member.isOwner ? (
            <p className="text-small text-ink-secondary">
              {member.name} owns this laboratory account, so they hold every permission and their
              access cannot be withdrawn — which is what keeps one person always able to restore
              everybody else&rsquo;s.
            </p>
          ) : isSelf ? (
            <p className="text-small text-ink-secondary">
              This is your own membership. Changing your own access is not possible — ask another
              administrator, so a mistake never locks out the person making it.
            </p>
          ) : (
            <>
              <SelectField
                label="Access to this laboratory"
                value={status}
                onChange={(event) => setStatus(event.target.value as MemberStatus)}
                hint="Takes effect on their very next action. Nothing is deleted — their name stays on the work they did."
              >
                {MEMBER_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {MEMBER_STATUS_LABEL[value]}
                  </option>
                ))}
              </SelectField>

              {/* Confirmation appears in place rather than as a second
                  overlay: two stacked drawers would both close on Escape
                  (docs/DESIGN.md §44). */}
              {confirming === "status" ? (
                <Consequence
                  text={
                    status === "ACTIVE"
                      ? `${member.name} will be able to sign in and work in this laboratory again.`
                      : `${member.name} will lose access to this laboratory on their next action. Their results, payments and reports are untouched.`
                  }
                  verb={status === "ACTIVE" ? "Restore access" : "Withdraw access"}
                  destructive={status !== "ACTIVE"}
                  busy={busy === "status"}
                  onCancel={() => setConfirming(null)}
                  onConfirm={() =>
                    void run(
                      "status",
                      () =>
                        apiData(`/api/v1/members/${member.membershipId}/status`, {
                          method: "PUT",
                          body: { status },
                        }).then(() => setAppliedStatus(status)),
                      "Access updated",
                    )
                  }
                />
              ) : (
                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant={status === "ACTIVE" ? "secondary" : "destructive"}
                    disabled={busy !== null || status === appliedStatus}
                    onClick={() => setConfirming("status")}
                  >
                    {status === appliedStatus ? "No change" : "Apply"}
                  </Button>
                </div>
              )}

              <div className="border-t border-border pt-md">
                {confirming === "reset" ? (
                  <Consequence
                    text={`${member.name}'s current password will stop working immediately. A new one is shown once, and you will need to hand it over.`}
                    verb="Reset password"
                    destructive
                    busy={busy === "reset"}
                    onCancel={() => setConfirming(null)}
                    onConfirm={() =>
                      void run(
                        "reset",
                        async () => {
                          const { temporaryPassword } = await apiData<{
                            temporaryPassword: string;
                          }>(`/api/v1/members/${member.membershipId}/reset-password`, {
                            method: "POST",
                          });
                          setCredential(temporaryPassword);
                        },
                        "Password reset",
                      )
                    }
                  />
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-md">
                    <p className="text-small text-ink-secondary">
                      Cannot sign in? Issue a new one-time password.
                    </p>
                    <Button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => setConfirming("reset")}
                    >
                      Reset password
                    </Button>
                  </div>
                )}
              </div>
            </>
          )}
        </Section>
      </div>
    </Drawer>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-md border-t border-border pt-lg first:border-t-0 first:pt-0">
      <div>
        <h3 className="text-card-title text-ink">{title}</h3>
        {description ? <p className="mt-xs text-caption text-ink-muted">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

function SectionAction({
  busy,
  label,
  onClick,
}: {
  busy: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <div className="flex justify-end">
      <Button
        type="button"
        variant="primary"
        loading={busy}
        loadingLabel="Saving…"
        onClick={onClick}
      >
        {label}
      </Button>
    </div>
  );
}

/**
 * A consequence stated in words, then the action — docs/DESIGN.md §44.
 *
 * In place rather than in a `ConfirmDialog` over this drawer, and that is
 * deliberate: a dialog opened inside a drawer closes **both** on Escape —
 * `useDialog` registers each handler on `document`, so `stopPropagation`
 * cannot stop the drawer's own listener from firing too. Withdrawing
 * somebody's access would then dismiss the drawer and whatever else was
 * part-filled in it. Pinned by a test in `administration.test.tsx`; if that
 * ever changes, these can become modals and should.
 */
function Consequence({
  text,
  verb,
  destructive,
  busy,
  onCancel,
  onConfirm,
}: {
  text: string;
  verb: string;
  destructive?: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Surface level="band" padding="sm" className="flex flex-col gap-md">
      <p className="text-small text-ink">{text}</p>
      <div className="flex justify-end gap-md">
        <Button type="button" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button
          type="button"
          variant={destructive ? "destructive" : "primary"}
          loading={busy}
          loadingLabel="Working…"
          onClick={onConfirm}
        >
          {verb}
        </Button>
      </div>
    </Surface>
  );
}
