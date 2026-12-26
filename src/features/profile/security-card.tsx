"use client";

import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";

import { apiData } from "@/lib/api-client";
import { useToast } from "@/lib/use-toast";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { SurfacePanel } from "@/components/ui/surface";
import { newPasswordError, NewPasswordFields } from "@/features/sign-in/new-password";
import { ModalActions, PasswordStep, reasonOf } from "./steps";
import { TwoStepSetup } from "./two-step-setup";

interface TwoStepStatus {
  enabled: boolean;
  recoveryCodesLeft: number;
}

type Open = "password" | "turn-on" | "turn-off" | null;

/** How somebody proves it is them — docs/API.md §9.1. */
export function SecurityCard() {
  const toast = useToast();
  const [status, setStatus] = useState<TwoStepStatus | null | undefined>(undefined);
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);

  const read = useCallback(async () => {
    try {
      setStatus(await apiData<TwoStepStatus>("/api/v1/auth/me/two-step"));
    } catch {
      setStatus(null);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set after the read answers
    void read();
  }, [read]);

  return (
    <SurfacePanel title="Sign-in and security" bodyClassName="px-xl py-sm">
      <ul className="divide-y divide-border">
        <SecurityRow
          title="Password"
          detail="Changing it signs you out on every other device."
          action={
            <Button type="button" size="sm" onClick={() => setOpen("password")}>
              Change password
            </Button>
          }
        />
        <SecurityRow
          title="Two-step sign-in"
          badge={
            status ? (
              <StatusBadge tone={status.enabled ? "completed" : "neutral"} size="sm">
                {status.enabled ? "On" : "Off"}
              </StatusBadge>
            ) : null
          }
          detail={
            status === null
              ? "Could not check whether this is on."
              : status?.enabled
                ? `A code from your phone is asked for as well as your password. ${String(status.recoveryCodesLeft)} recovery ${status.recoveryCodesLeft === 1 ? "code" : "codes"} left.`
                : "Ask for a code from your phone as well as your password."
          }
          action={
            status === null ? (
              <Button type="button" size="sm" onClick={() => void read()}>
                Try again
              </Button>
            ) : status === undefined ? null : (
              <Button
                type="button"
                size="sm"
                onClick={() => setOpen(status.enabled ? "turn-off" : "turn-on")}
              >
                {status.enabled ? "Turn off" : "Turn on"}
              </Button>
            )
          }
        />
      </ul>

      {open === "password" ? (
        <ChangePassword
          onClose={close}
          onDone={() => {
            close();
            toast.success("Your password is changed");
          }}
        />
      ) : null}
      {open === "turn-on" ? (
        <TwoStepSetup
          onClose={() => {
            close();
            void read();
          }}
        />
      ) : null}
      {open === "turn-off" ? (
        <TurnOff
          onClose={close}
          onDone={() => {
            close();
            void read();
            toast.success("Two-step sign-in is off");
          }}
        />
      ) : null}
    </SurfacePanel>
  );
}

function SecurityRow({
  title,
  detail,
  badge,
  action,
}: {
  title: string;
  detail: string;
  badge?: ReactNode;
  action: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-md py-lg">
      <div className="min-w-0 flex-1 basis-60">
        <p className="flex items-center gap-sm text-body font-medium text-ink">
          {title}
          {badge}
        </p>
        <p className="mt-xs text-small text-ink-muted">{detail}</p>
      </div>
      {action}
    </li>
  );
}

function ChangePassword({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setAttempted(true);
    const wrong = newPasswordError(next, again);
    if (!current || wrong.password || wrong.again) return;

    setBusy(true);
    setError(null);
    try {
      await apiData("/api/v1/auth/me/password", {
        method: "POST",
        body: { currentPassword: current, newPassword: next },
      });
      onDone();
    } catch (caught) {
      setError(reasonOf(caught));
      setBusy(false);
    }
  }

  return (
    <Modal open title="Change password" onClose={onClose}>
      <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-lg">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <PasswordField
          label="Current password"
          name="current-password"
          autoComplete="current-password"
          aria-required
          error={attempted && !current ? "Enter your current password." : undefined}
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
        />
        <NewPasswordFields
          password={next}
          again={again}
          attempted={attempted}
          onPassword={setNext}
          onAgain={setAgain}
        />
        <ModalActions onClose={onClose} busy={busy} label="Change password" busyLabel="Saving…" />
      </form>
    </Modal>
  );
}

function TurnOff({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  return (
    <Modal open title="Turn off two-step sign-in?" onClose={onClose}>
      <PasswordStep
        intro="Your password alone will be enough to sign in as you. Your recovery codes will stop working."
        label="Turn off"
        onClose={onClose}
        onSubmit={async (password) => {
          await apiData("/api/v1/auth/me/two-step/disable", {
            method: "POST",
            body: { password },
          });
          onDone();
        }}
      />
    </Modal>
  );
}
