"use client";

import { useState } from "react";
import { Check, Copy, KeyRound } from "lucide-react";

import { Button } from "@/components/ui/button";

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
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
    } catch {
      // Clipboard access can be refused — over plain HTTP, or by policy.
      // The password is on screen regardless, which is the thing that
      // matters; a failed copy must not look like a failed invitation.
      setCopied(false);
    }
  }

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
          <Button type="button" onClick={() => void copy()}>
            {copied ? (
              <>
                <Check aria-hidden="true" className="size-4" />
                Copied
              </>
            ) : (
              <>
                <Copy aria-hidden="true" className="size-4" />
                Copy
              </>
            )}
          </Button>
        </div>
        {/* Announced, so a screen-reader user learns the copy succeeded. */}
        <p aria-live="polite" className="sr-only-label">
          {copied ? "Password copied to the clipboard." : ""}
        </p>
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
