"use client";

import { useState } from "react";

import { useAuth } from "@/lib/auth-context";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

/**
 * Asked before every sign-out from inside a laboratory — docs/DESIGN.md §44.
 *
 * The screen for somebody with no laboratory does not ask: nothing there can be
 * lost, and signing out is all it offers.
 */
export function SignOutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { signOut } = useAuth();
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      await signOut();
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open={open}
      title="Are you sure you want to sign out?"
      consequence="Anything you have not saved will be lost. You will need to sign in again to continue."
      confirmLabel="Sign out"
      cancelLabel="Stay signed in"
      tone="exit"
      busy={busy}
      busyLabel="Signing out…"
      onConfirm={() => void confirm()}
      onClose={onClose}
    />
  );
}
