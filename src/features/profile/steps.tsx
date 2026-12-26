"use client";

import { useState } from "react";

import { ApiError } from "@/lib/api-client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/ui/field";

export function reasonOf(caught: unknown): string {
  if (!(caught instanceof ApiError)) return "Could not reach the server. Try again.";
  return caught.details[0] ?? caught.message;
}

/** The password again, before anything about signing in is changed. */
export function PasswordStep({
  intro,
  label,
  onClose,
  onSubmit,
}: {
  intro: string;
  label: string;
  onClose: () => void;
  onSubmit: (password: string) => Promise<void>;
}) {
  const [password, setPassword] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setAttempted(true);
    if (!password) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(password);
    } catch (caught) {
      setError(reasonOf(caught));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-lg">
      <p className="text-body text-ink-secondary">{intro}</p>
      {error ? <Alert tone="error">{error}</Alert> : null}
      <PasswordField
        label="Your password"
        name="current-password"
        autoComplete="current-password"
        aria-required
        error={attempted && !password ? "Enter your password." : undefined}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      <ModalActions onClose={onClose} busy={busy} label={label} busyLabel="Checking…" />
    </form>
  );
}

export function ModalActions({
  onClose,
  busy,
  label,
  busyLabel,
}: {
  onClose: () => void;
  busy: boolean;
  label: string;
  busyLabel: string;
}) {
  return (
    <div className="mt-sm flex justify-end gap-md">
      <Button type="button" onClick={onClose} disabled={busy}>
        Cancel
      </Button>
      <Button type="submit" variant="primary" loading={busy} loadingLabel={busyLabel}>
        {label}
      </Button>
    </div>
  );
}
