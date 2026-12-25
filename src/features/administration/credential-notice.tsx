"use client";

import { KeyRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";

/**
 * A one-time password, shown once.
 *
 * The server does not store this in any recoverable form, so this panel is
 * the only moment it exists outside the member's own head. That is the whole
 * design of the screen: it says so plainly, offers one gesture to copy it,
 * and does not let the drawer close by accident — the caller keeps it open
 * until the administrator confirms they have passed it on.
 *
 * Shown in a monospace face at a size that can be read off a screen across a
 * desk, because handing it over out loud is exactly how it gets used
 * (docs/DESIGN.md §69 — figures that are read aloud or compared).
 */
export function CredentialNotice({
  password,
  email,
  onDone,
}: {
  password: string;
  email: string;
  onDone: () => void;
}) {
  return (
    <div className="flex flex-col gap-lg">
      <div className="flex items-start gap-md rounded-lg border border-warning bg-warning-soft px-lg py-md">
        <KeyRound aria-hidden="true" className="mt-xs size-4 shrink-0 text-warning" />
        <div>
          <p className="text-label text-ink">This password will not be shown again</p>
          <p className="mt-xs text-small text-ink-secondary">
            Give it to {email} now. If it is lost, reset it from their row — nothing can look it up.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-sm">
        <span className="text-label text-ink">Temporary password</span>
        <div className="flex flex-wrap items-center gap-md">
          <code className="rounded-sm border border-border-strong bg-surface-subtle px-lg py-sm font-mono text-section-title tracking-wide text-ink">
            {password}
          </code>
          {/* The gesture, the swallowed refusal and the announcement are
              `CopyButton`'s — lifted out of here unchanged when the Lab
              account screen needed the same thing. A refused clipboard
              must not read as a failed invitation. */}
          <CopyButton value={password} announcement="Password copied to the clipboard." />
        </div>
      </div>

      <div className="flex justify-end">
        <Button type="button" variant="primary" onClick={onDone}>
          I have passed it on
        </Button>
      </div>
    </div>
  );
}

/**
 * The other answer an invitation can give: the address already had an
 * account, so there is no new credential.
 */
export function ExistingAccountNotice({ email, onDone }: { email: string; onDone: () => void }) {
  return (
    <div className="flex flex-col gap-lg">
      <div className="rounded-lg border border-border bg-surface-subtle px-lg py-md">
        <p className="text-label text-ink">No new password needed</p>
        <p className="mt-xs text-small text-ink-secondary">
          {email} already signs in to this system, so they now have access to this laboratory with
          the password they already use. Their existing access elsewhere is unchanged.
        </p>
      </div>

      <div className="flex justify-end">
        <Button type="button" variant="primary" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}

/**
 * The third answer: a new account whose password the administrator set.
 *
 * There is nothing unrecoverable to show — they typed it — so this panel
 * carries no secret and no copy gesture, only the confirmation that the
 * person can now sign in and with which address. It is a panel rather than a
 * silent close because the address is the half of the credential an
 * administrator is most likely to have mistyped, and this is the last moment
 * it can be read back before the drawer goes.
 */
export function PasswordSetNotice({ email, onDone }: { email: string; onDone: () => void }) {
  return (
    <div className="flex flex-col gap-lg">
      <div className="rounded-lg border border-border bg-surface-subtle px-lg py-md">
        <p className="text-label text-ink">They can sign in now</p>
        <p className="mt-xs text-small text-ink-secondary">
          {email} signs in with the password you set. If it is lost, reset it from their row —
          nothing can look it up.
        </p>
      </div>

      <div className="flex justify-end">
        <Button type="button" variant="primary" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}
