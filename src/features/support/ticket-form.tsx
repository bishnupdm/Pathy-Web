"use client";

import { useState } from "react";

import { apiData } from "@/lib/api-client";
import { Alert } from "@/components/ui/alert";
import { TextAreaField, TextField } from "@/components/ui/field";
import { ModalActions, reasonOf } from "@/features/profile/steps";
import type { Problem } from "./report-problem";
import type { Ticket } from "./support";

/** The server's own rule (`ticket.dto.ts`), said before anything is sent. */
export function isMobile(typed: string): boolean {
  const digits = typed.replace(/\D/g, "").length;
  return /^\+?[\d\s()-]+$/.test(typed.trim()) && digits >= 10 && digits <= 15;
}

export function TicketForm({
  phone: known,
  about,
  onClose,
  onRaised,
}: {
  /** Theirs, when their account has one. They can give another. */
  phone: string;
  /** Something that broke. Then it is known what it is about, and it is not asked. */
  about?: Problem;
  onClose: () => void;
  onRaised: (ticket: Ticket) => void;
}) {
  const [subject, setSubject] = useState(about?.subject ?? "");
  const [message, setMessage] = useState("");
  const [phone, setPhone] = useState(known);
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wrong = {
    subject: subject.trim() ? undefined : "Say what the problem is about.",
    message: message.trim() ? undefined : about ? "Say what you were doing." : "Say what happened.",
    phone: !phone.trim()
      ? "Enter your mobile number."
      : isMobile(phone)
        ? undefined
        : "Enter a mobile number we can call, with all 10 digits.",
  };

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setAttempted(true);
    if (wrong.subject ?? wrong.message ?? wrong.phone) return;
    setBusy(true);
    setError(null);
    try {
      onRaised(
        await apiData<Ticket>("/api/v1/account/tickets", {
          method: "POST",
          // With what broke, when that is known, so nobody has to look for it.
          body: { subject, message, phone, reference: about?.reference ?? undefined },
        }),
      );
    } catch (caught) {
      setError(reasonOf(caught));
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-lg">
      {error ? <Alert tone="error">{error}</Alert> : null}
      {about ? null : (
        <TextField
          label="What is the problem about?"
          required
          maxLength={120}
          error={attempted ? wrong.subject : undefined}
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
        />
      )}
      <TextAreaField
        label={about ? "What were you doing?" : "What happened?"}
        required
        maxLength={2000}
        hint="Please leave out patients' names and results."
        error={attempted ? wrong.message : undefined}
        value={message}
        onChange={(event) => setMessage(event.target.value)}
      />
      <TextField
        label="Mobile number"
        type="tel"
        autoComplete="tel"
        required
        maxLength={30}
        hint="We call you on this number."
        error={attempted ? wrong.phone : undefined}
        value={phone}
        onChange={(event) => setPhone(event.target.value)}
      />
      <ModalActions onClose={onClose} busy={busy} label="Send" busyLabel="Sending…" />
    </form>
  );
}
