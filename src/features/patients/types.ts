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
   * rather than read off a document. Screens mark it, so a derived date is
   * never mistaken for a recorded one.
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
