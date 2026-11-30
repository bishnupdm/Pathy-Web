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

/** What each channel actually does, said once so no screen has to guess. */
export const CHANNEL_DESCRIPTION: Record<DeliveryChannel, string> = {
  COUNTER: "Handed over or printed at the desk. Always available.",
  EMAIL: "Sent to the patient with the report attached.",
  WHATSAPP: "Sends a link that expires, never the document itself.",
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
