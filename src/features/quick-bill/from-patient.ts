import type { Patient } from "@/features/patients/types";
import { OPTIONAL_PATIENT_FIELDS } from "./form-state";
import { phoneTail } from "./phone";
import type { OptionalFieldId, QuickBillPatient } from "./form-state";

/**
 * A stored birth date, back into the three boxes that would have produced
 * it.
 *
 * Calendar arithmetic, borrowing from the month before today rather than
 * assuming thirty days: a child born on 31 January is one month old on 28
 * February, not thirty-one days of some average month.
 *
 * The date may be an estimate the server derived from a stated age in the
 * first place (`dobIsEstimated`), which is exactly the round trip this
 * closes — a patient registered as "7 months" comes back into the sheet as
 * seven months and however many days have passed since.
 */
export function agePartsFrom(
  dateOfBirth: string | null,
  now: Date = new Date(),
): { years: string; months: string; days: string } {
  const empty = { years: "", months: "", days: "" };
  if (dateOfBirth === null) return empty;

  const [year, month, day] = dateOfBirth.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) return empty;
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return empty;

  let years = now.getUTCFullYear() - year;
  let months = now.getUTCMonth() + 1 - month;
  let days = now.getUTCDate() - day;

  if (days < 0) {
    months -= 1;
    // Day zero of this month is the last day of the one before it.
    days += new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0)).getUTCDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  // A date in the future is not an age. Nothing stops one being stored, and
  // three negative boxes would be worse than three empty ones.
  if (years < 0) return empty;

  return { years: String(years), months: String(months), days: String(days) };
}

/**
 * Fill the sheet from a patient who is already registered here.
 *
 * The title is deliberately untouched: `patients` has no column for one, so
 * there is nothing to restore and guessing it back from the sex would put a
 * word in somebody's record that they never said. Aadhaar and history are
 * untouched for the same reason — nothing stores them yet.
 *
 * Everything else is the record's, not the sheet's. A clerk who typed a
 * name before searching is shown the registered one instead, because that
 * is the name the report will carry.
 */
export function sheetFromPatient(
  current: QuickBillPatient,
  patient: Patient,
  now: Date = new Date(),
): QuickBillPatient {
  const age = agePartsFrom(patient.dateOfBirth, now);

  return {
    ...current,
    // The field holds the national significant number; the record may hold
    // it with a country code in front.
    phone: phoneTail(patient.phone) || current.phone,
    firstName: patient.firstName,
    lastName: patient.lastName ?? "",
    gender: patient.gender,
    ageYears: age.years,
    ageMonths: age.months,
    ageDays: age.days,
    email: patient.email ?? "",
    address: patient.address ?? "",
  };
}

/**
 * Which optional details a filled sheet has something to show.
 *
 * A chip is how a detail is asked for; a detail that already has a value is
 * not being asked for, it is being shown — so adopting a patient with an
 * address opens the address field rather than hiding it behind a chip the
 * clerk would have to guess at.
 */
export function revealedBy(sheet: QuickBillPatient): readonly OptionalFieldId[] {
  return OPTIONAL_PATIENT_FIELDS.filter((field) => sheet[field.id].trim() !== "").map(
    (field) => field.id,
  );
}
