import { formatAge } from "@/lib/format";

/** The patient and visit shapes the API returns (docs/API.md §3). */

export type PatientGender = "MALE" | "FEMALE" | "OTHER";

export const PATIENT_GENDERS: readonly PatientGender[] = ["MALE", "FEMALE", "OTHER"];

export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;

export interface Patient {
  id: string;
  patientCode: string;
  firstName: string;
  lastName: string | null;
  /** `YYYY-MM-DD` — a calendar date, never an instant. */
  dateOfBirth: string | null;
  /**
   * True when `dateOfBirth` was derived from an age the patient stated
   * rather than read off a document. No screen prints such a date: read it
   * through `knownBirthDate`.
   */
  dobIsEstimated: boolean;
  gender: PatientGender;
  phone: string | null;
  email: string | null;
  address: string | null;
  bloodGroup: string | null;
  version: number;
  createdAt: string;
}

/** A row of the patient list. Each fact is absent when it may not be read. */
export interface PatientListRow extends Patient {
  /** Null when there is none at the branches the caller works in. */
  lastVisitAt?: string | null;
  /** A decimal string, `0.00` when nothing is owed. */
  dueAmount?: string;
}

export type VisitStatus = "OPEN" | "COMPLETED" | "CANCELLED";

export interface Visit {
  id: string;
  visitNumber: string;
  branchId: string;
  patientId: string;
  doctorId: string | null;
  visitDate: string;
  status: VisitStatus;
  notes: string | null;
  version: number;
  patient?: Patient;
  doctor?: { id: string; name: string } | null;
  branch?: { id: string; name: string; code: string } | null;
}

/** A patient's display name. The surname is optional on the record. */
export function patientName(patient: Patient): string {
  return patient.lastName ? `${patient.firstName} ${patient.lastName}` : patient.firstName;
}

/**
 * `66 y / F`, and `16 d / M` for a newborn: a list has room for nothing
 * longer.
 */
export function ageSex(
  patient: Pick<Patient, "dateOfBirth" | "gender">,
  now: Date = new Date(),
): string {
  return `${formatAge(patient.dateOfBirth, now)} / ${patient.gender.charAt(0)}`;
}

/**
 * The birth date somebody gave, or null.
 *
 * One worked out from a stated age is a guess that reads as a fact, so it is
 * not shown anywhere. The age still is.
 */
export function knownBirthDate(
  patient: Pick<Patient, "dateOfBirth" | "dobIsEstimated">,
): string | null {
  return patient.dobIsEstimated ? null : patient.dateOfBirth;
}

/** `Male`, `Female`, `Other` — sentence case for display. */
export function genderLabel(gender: PatientGender): string {
  return gender.charAt(0) + gender.slice(1).toLowerCase();
}

/**
 * Business status, mapped to the badge tones of docs/DESIGN.md §6.
 *
 * Deliberately separate from any synchronisation tone: the two vocabularies
 * are never merged into one badge (docs/PRD.md §16).
 */
export const VISIT_TONE: Record<VisitStatus, "pending" | "completed" | "cancelled"> = {
  OPEN: "pending",
  COMPLETED: "completed",
  CANCELLED: "cancelled",
};

export const VISIT_LABEL: Record<VisitStatus, string> = {
  OPEN: "Open",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
