"use client";

import { Modal } from "@/components/ui/modal";
import type { Ticket } from "./support";
import { TicketForm } from "./ticket-form";

/** Something that broke, as a ticket about it says it. */
export interface Problem {
  /** The request id the server logged it under. Null when it was never told. */
  reference: string | null;
  subject: string;
}

/** "Something broke: Report register". The page's own name, and nobody's record. */
export function problemOn(pathname: string, reference: string | null): Problem {
  const page = (pathname.split("/")[1] ?? "").replace(/-/g, " ");
  const name = page ? page[0]?.toUpperCase() + page.slice(1) : "Home";
  // "unknown" is what the server says when it gave the request no id.
  return {
    reference: reference === "unknown" ? null : reference,
    subject: `Something broke: ${name}`.slice(0, 120),
  };
}

/** A ticket about something that broke (docs/SAAS_PLAN.md §6.1). */
export function ReportProblem({
  problem,
  phone,
  onClose,
  onRaised,
}: {
  problem: Problem | null;
  phone: string;
  onClose: () => void;
  onRaised: (ticket: Ticket) => void;
}) {
  return (
    <Modal open={problem !== null} title="Report the problem" onClose={onClose}>
      {problem ? (
        <TicketForm phone={phone} about={problem} onClose={onClose} onRaised={onRaised} />
      ) : null}
    </Modal>
  );
}
