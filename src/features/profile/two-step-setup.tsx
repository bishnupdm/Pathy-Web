"use client";

import { useState } from "react";
import { encode } from "uqr";

import { apiData } from "@/lib/api-client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { TextField } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { ModalActions, PasswordStep, reasonOf } from "./steps";

interface Setup {
  secret: string;
  uri: string;
}

/**
 * Turning two-step sign-in on: the password, the app, then the recovery codes.
 *
 * Nothing is asked for at sign-in until a code has been typed back, so
 * stopping half way locks nobody out. The codes are the only way in without
 * the phone and are shown once, so the last step has no cancel.
 */
export function TwoStepSetup({ onClose }: { onClose: () => void }) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  if (recoveryCodes) {
    return (
      <Modal open title="Save your recovery codes" onClose={onClose}>
        <div className="flex flex-col gap-lg">
          <Alert tone="warning" title="These will not be shown again">
            If you lose your phone, one of these signs you in. Each works once. Print them or write
            them down, and keep them away from this computer.
          </Alert>
          <ul className="grid grid-cols-1 gap-sm rounded-md border border-border bg-surface-subtle p-lg font-mono text-body text-ink tablet:grid-cols-2">
            {recoveryCodes.map((code) => (
              <li key={code}>{code}</li>
            ))}
          </ul>
          <div className="flex flex-wrap justify-end gap-md">
            <CopyButton
              value={recoveryCodes.join("\n")}
              announcement="Recovery codes copied to the clipboard."
            />
            <Button type="button" variant="primary" onClick={onClose}>
              I have saved them
            </Button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open title="Turn on two-step sign-in" onClose={onClose}>
      {setup === null ? (
        <PasswordStep
          intro="You will need an authenticator app on your phone, such as Google Authenticator or Microsoft Authenticator."
          label="Continue"
          onClose={onClose}
          onSubmit={async (password) => {
            setSetup(
              await apiData<Setup>("/api/v1/auth/me/two-step/setup", {
                method: "POST",
                body: { password },
              }),
            );
          }}
        />
      ) : (
        <ScanStep setup={setup} onClose={onClose} onEnabled={setRecoveryCodes} />
      )}
    </Modal>
  );
}

function ScanStep({
  setup,
  onClose,
  onEnabled,
}: {
  setup: Setup;
  onClose: () => void;
  onEnabled: (codes: string[]) => void;
}) {
  const [code, setCode] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setAttempted(true);
    if (!code.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const result = await apiData<{ recoveryCodes: string[] }>("/api/v1/auth/me/two-step/enable", {
        method: "POST",
        body: { code },
      });
      onEnabled(result.recoveryCodes);
    } catch (caught) {
      setError(reasonOf(caught));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-lg">
      <p className="text-body text-ink-secondary">
        Scan this with your authenticator app, then type the 6-digit code it shows.
      </p>
      <QrCode text={setup.uri} />
      <div className="flex flex-wrap items-center justify-center gap-x-sm text-small text-ink-muted">
        Cannot scan? Type this key:
        <span className="inline-flex items-center gap-xs">
          <span className="font-mono break-all text-ink">
            {(setup.secret.match(/.{1,4}/g) ?? []).join(" ")}
          </span>
          <CopyButton
            icon
            value={setup.secret}
            label="Copy key"
            copiedLabel="Key copied"
            announcement="Key copied to the clipboard."
          />
        </span>
      </div>
      {error ? <Alert tone="error">{error}</Alert> : null}
      <TextField
        label="Code from the app"
        name="code"
        autoComplete="one-time-code"
        inputMode="numeric"
        aria-required
        maxLength={7}
        error={attempted && !code.trim() ? "Enter the code." : undefined}
        value={code}
        onChange={(event) => setCode(event.target.value)}
      />
      <ModalActions onClose={onClose} busy={busy} label="Turn on" busyLabel="Checking…" />
    </form>
  );
}

/** Black on white whatever the theme: a phone's camera is the reader. */
function QrCode({ text }: { text: string }) {
  const { data, size } = encode(text, { border: 4 });
  const path = data
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${String(x)} ${String(y)}h1v1h-1z` : "")))
    .join("");

  return (
    <svg
      role="img"
      aria-label="Code for your authenticator app to scan"
      viewBox={`0 0 ${String(size)} ${String(size)}`}
      shapeRendering="crispEdges"
      className="mx-auto size-48 rounded-md border border-border bg-white"
    >
      <path d={path} fill="#000" />
    </svg>
  );
}
