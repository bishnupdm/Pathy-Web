import type { StatusTone } from "@/styles/tokens";

/**
 * Delivery (docs/API.md §21, docs/PHASES.md Phase 12.3).
 *
 * A delivery is per **report version**, not per report: amending a report
 * must not count as delivered because the original was. That is why every
 * row here carries `reportVersionId` and why the history on the report screen
 * says which version each attempt was for.
 */
export type DeliveryChannel = "COUNTER" | "EMAIL" | "WHATSAPP";

export type DeliveryStatus = "PENDING" | "SENDING" | "SENT" | "FAILED" | "CANCELLED";

export type LinkAccessOutcome = "SERVED" | "EXPIRED" | "RATE_LIMITED" | "REVOKED";

export interface Delivery {
  id: string;
  reportId: string;
  reportVersionId: string;
  branchId: string;
  channel: DeliveryChannel;
  /** Where it went. Null for the counter, which reaches nobody. */
  destination: string | null;
  status: DeliveryStatus;
  attempts: number;
  nextAttemptAt: string;
  sentAt: string | null;
  failureReason: string | null;
  /**
   * Whether a link stands, and until when — **never the token**.
   *
   * Only the digest is stored, so there is nothing to show even if this
   * screen wanted to. A link expiry is a fact a receptionist needs; the
   * credential is not.
   */
  hasLink: boolean;
  linkExpiresAt: string | null;
  requestedBy: string | null;
  createdAt: string;
  updatedAt: string;
  report?: { id: string; reportNumber: string } | null;
}

/** Whether a channel can be used for one report, and why not where not. */
export interface ChannelOffer {
  channel: DeliveryChannel;
  available: boolean;
  /** In words to act on. Null when the channel is offered. */
  reason: string | null;
  destination: string | null;
  /** Only on `WHATSAPP`: sending it from the laboratory's own WhatsApp. */
  byHand?: { available: boolean; reason: string | null; onPatient: boolean };
}

/** `POST /reports/:id/whatsapp-message`: a message for somebody here to send. */
export interface WhatsAppMessage {
  /** Digits, with the country. */
  phone: string;
  /** Carries the patient's link, which is given out this once. */
  text: string;
}

export interface LinkAccess {
  id: string;
  outcome: LinkAccessOutcome;
  ipAddress: string | null;
  userAgent: string | null;
  accessedAt: string;
}

/** One channel's consent, as the patient screen edits it. */
export interface DeliveryConsent {
  channel: DeliveryChannel;
  granted: boolean;
  /** Whether anybody has asked. Absent is not the same as refused. */
  recorded: boolean;
  recordedBy: string | null;
  updatedAt: string | null;
}

export const DELIVERY_CHANNELS: readonly DeliveryChannel[] = ["COUNTER", "EMAIL", "WHATSAPP"];

export const DELIVERY_STATUSES: readonly DeliveryStatus[] = [
  "PENDING",
  "SENDING",
  "SENT",
  "FAILED",
  "CANCELLED",
];

export const CHANNEL_LABEL: Record<DeliveryChannel, string> = {
  COUNTER: "Counter",
  EMAIL: "Email",
  WHATSAPP: "WhatsApp",
};

export const DELIVERY_LABEL: Record<DeliveryStatus, string> = {
  PENDING: "Queued",
  SENDING: "Sending",
  SENT: "Sent",
  FAILED: "Failed",
  CANCELLED: "Stood down",
};

/**
 * Delivery status on docs/DESIGN.md §6's tones.
 *
 * `FAILED` is the rejected tone because it is work: a patient has not been
 * sent their report and somebody has to decide what to do about it.
 * `CANCELLED` is the cancelled tone, not an error — the report was amended
 * and the queue correctly stood the delivery down.
 */
export const DELIVERY_TONE: Record<DeliveryStatus, StatusTone> = {
  PENDING: "pending",
  SENDING: "processing",
  SENT: "completed",
  FAILED: "rejected",
  CANCELLED: "cancelled",
};

export const ACCESS_LABEL: Record<LinkAccessOutcome, string> = {
  SERVED: "Opened",
  EXPIRED: "Refused — link expired",
  RATE_LIMITED: "Refused — opened too often",
  REVOKED: "Refused — report amended",
};

export const ACCESS_TONE: Record<LinkAccessOutcome, StatusTone> = {
  SERVED: "completed",
  EXPIRED: "cancelled",
  RATE_LIMITED: "rejected",
  REVOKED: "rejected",
};

/**
 * What the queue will do next with one delivery — docs/UI_IMPLEMENTATION_PLAN.md
 * UI-9 task 5.
 *
 * `report_deliveries` is the queue as well as the record: `attempts` is
 * incremented **on claim** so a hung send cannot be retried for ever, the
 * wait between attempts doubles, and the row becomes `FAILED` when the
 * attempts run out (docs/PHASES.md Phase 12.3). None of that is visible in
 * a bare "Queued" badge, and a receptionist standing in front of a patient
 * needs to know whether anything is still going to happen.
 *
 * Nothing is computed here beyond reading the two columns the server
 * maintains: the backoff is the worker's, and a browser that predicted the
 * next attempt would disagree with it the moment the schedule changed.
 */
export function attemptSummary(delivery: Delivery): string | null {
  const attempts = delivery.attempts;

  switch (delivery.status) {
    case "PENDING":
      return attempts === 0
        ? "Waiting for the queue to pick it up."
        : `${String(attempts)} ${attempts === 1 ? "attempt" : "attempts"} so far. The wait doubles after each one.`;

    case "SENDING":
      return `Attempt ${String(Math.max(attempts, 1))} is in progress.`;

    case "FAILED":
      return `Gave up after ${String(attempts)} ${attempts === 1 ? "attempt" : "attempts"}.`;

    case "SENT":
      return attempts > 1 ? `Sent on attempt ${String(attempts)}.` : null;

    case "CANCELLED":
      return "Stood down because the report was amended. The patient was not sent this version.";
  }
}

export const NOT_SENT = "Not sent yet";

/**
 * Where getting one version to the patient stands, in a few words.
 *
 * Only that version's deliveries count: a correction has not been sent because
 * the report it corrects was. The last one says it, so a second try that failed is
 * not hidden behind a first that worked.
 */
export function deliverySummary(
  deliveries: readonly Delivery[],
  versionId: string | null,
): { text: string; failed: boolean; /** The last try went out. */ sent: boolean } {
  const mine = deliveries.filter((one) => one.reportVersionId === versionId);
  const last = mine.reduce<Delivery | null>(
    (latest, one) => (latest === null || one.createdAt > latest.createdAt ? one : latest),
    null,
  );
  if (last === null) return { text: NOT_SENT, failed: false, sent: false };

  const channel = CHANNEL_LABEL[last.channel];
  switch (last.status) {
    case "SENT":
      return {
        text: last.channel === "COUNTER" ? "Handed over at the counter" : `Sent by ${channel}`,
        failed: false,
        sent: true,
      };
    case "FAILED":
      return { text: `${channel} failed`, failed: true, sent: false };
    case "CANCELLED":
      return { text: NOT_SENT, failed: false, sent: false };
    default:
      return { text: `Being sent by ${channel}`, failed: false, sent: false };
  }
}
