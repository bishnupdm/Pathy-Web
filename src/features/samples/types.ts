import type { Patient } from "@/features/patients/types";
import type { OrderPriority, OrderStatus } from "@/features/orders/types";

export type SampleStatus = "PENDING" | "COLLECTED" | "RECEIVED" | "REJECTED";
export type SampleEventType = "CREATED" | "COLLECTED" | "RECEIVED" | "REJECTED";

export const SAMPLE_STATUSES: readonly SampleStatus[] = [
  "PENDING",
  "COLLECTED",
  "RECEIVED",
  "REJECTED",
];

/** One ordered test riding on a sample. */
export interface SampleItem {
  id: string;
  orderItemId: string;
  orderItem?: {
    id: string;
    status: string;
    /** Which of the three entry screens this line opens (Phase 11.1). */
    test: {
      id: string;
      name: string;
      code: string;
      resultType?: "QUANTITATIVE" | "MICROBIOLOGY" | "NARRATIVE";
    } | null;
  } | null;
}

export interface Sample {
  id: string;
  barcode: string;
  branchId: string;
  orderId: string;
  sampleTypeId: string;
  containerId: string | null;
  status: SampleStatus;
  /** Instants, or null while the step has not happened. */
  collectedAt: string | null;
  receivedAt: string | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
  replacesSampleId: string | null;
  version: number;
  createdAt: string;
  sampleType?: { id: string; name: string; code: string } | null;
  container?: { id: string; name: string; code: string } | null;
  branch?: { id: string; name: string } | null;
  order?: {
    id: string;
    orderNumber: string;
    patientId: string;
    /** Carried onto the printed label, so a STAT tube is visible in a rack. */
    priority?: OrderPriority;
    status?: OrderStatus;
    patient?: Patient;
  } | null;
  items?: SampleItem[];
}

export interface SampleEvent {
  id: string;
  eventType: SampleEventType;
  eventTime: string;
  performedBy: string | null;
  notes: string | null;
  performer?: { id: string; name: string; email: string } | null;
}

/**
 * Business status, mapped to the badge tones of docs/DESIGN.md §6.
 *
 * `RECEIVED` takes `completed` rather than a tone of its own: reception is
 * where a sample's own lifecycle finishes. What happens to it afterwards
 * belongs to the result, which is Phase 11 and a different record.
 *
 * Separate from any synchronisation tone — the two vocabularies are never
 * merged into one badge (docs/PRD.md §16).
 */
export const SAMPLE_TONE: Record<
  SampleStatus,
  "pending" | "processing" | "completed" | "rejected"
> = {
  PENDING: "pending",
  COLLECTED: "processing",
  RECEIVED: "completed",
  REJECTED: "rejected",
};

export const SAMPLE_LABEL: Record<SampleStatus, string> = {
  PENDING: "Awaiting collection",
  COLLECTED: "Collected",
  RECEIVED: "Received",
  REJECTED: "Rejected",
};

/** What each history entry says, in the past tense a timeline reads in. */
export const EVENT_LABEL: Record<SampleEventType, string> = {
  CREATED: "Sample required",
  COLLECTED: "Collected from patient",
  RECEIVED: "Received by the laboratory",
  REJECTED: "Rejected",
};

/** The tests a sample is for, named. One taken off the case is not drawn for. */
export function sampleTests(sample: Sample): string[] {
  return (sample.items ?? [])
    .filter((item) => item.orderItem?.status !== "CANCELLED")
    .map((item) => item.orderItem?.test?.name)
    .filter((name): name is string => Boolean(name));
}

/** Which action a sample is waiting for, or null when it is finished with. */
export function nextAction(sample: Sample): "collect" | "receive" | null {
  if (sample.status === "PENDING") return "collect";
  if (sample.status === "COLLECTED") return "receive";
  return null;
}
