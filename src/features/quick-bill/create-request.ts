import type { QuickBillPatient } from "./form-state";
import { PHONE_DIGITS } from "./phone";

/** `POST /patients` — the fields this sheet sends (docs/API.md §3). */
export interface CreatePatientBody {
  id?: string;
  firstName: string;
  gender: "MALE" | "FEMALE" | "OTHER";
  lastName?: string;
  phone?: string;
  email?: string;
  address?: string;
  age?: { value: number; unit: "YEAR" | "MONTH" | "DAY" };
  allowDuplicate?: true;
}

/**
 * The server's cap on a stated age in days, from `MAX_AGE` in
 * `patients/dto`. Repeated rather than imported: the browser does not
 * import server code, and the point of knowing it here is to pick a unit
 * the server will accept rather than to re-validate its rule.
 */
const MAX_AGE_DAYS = 43800;

/** Midnight UTC today, which is what the server subtracts an age from. */
function todayUtc(now: Date): number {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

function parsePart(raw: string): number {
  const value = Number(raw.trim());
  return raw.trim() === "" || !Number.isFinite(value) || value < 0 ? 0 : Math.floor(value);
}

/**
 * Three boxes into the one value-and-unit the API takes.
 *
 * `PatientAgeDto` is a single number and a single unit, and the server
 * turns it into a date of birth with `dobIsEstimated: true` — there is one
 * column to compute an age from, deliberately (AGENTS.md). So "0 years, 7
 * months, 12 days" has to become one figure without becoming a lie.
 *
 * - **One box filled** → that box, in its own unit. `birthDateFrom` does
 *   calendar arithmetic, so 35 years lands on the right day of the right
 *   month however the leap years fall, and an adult age never goes near the
 *   day cap.
 * - **More than one** → the whole thing in **days**. The browser does the
 *   calendar subtraction, and the server subtracts that many days, which
 *   lands on exactly the date intended. Nothing is rounded away: the
 *   alternative, keeping the largest unit, silently discards the twelve
 *   days that are the entire reason an infant's age has three boxes.
 *
 * The two clocks can disagree by a day either side of midnight UTC. For a
 * date nobody asserted in the first place that is, in the server's own
 * words about 29 February, the right amount of precision to care about —
 * and it is why this is never used for a birth date that *was* asserted.
 *
 * Returns null when every box is empty: no age stated is not an age of
 * zero, and the field is simply left off the request.
 */
export function ageForApi(
  patient: QuickBillPatient,
  now: Date = new Date(),
): CreatePatientBody["age"] | null {
  const years = parsePart(patient.ageYears);
  const months = parsePart(patient.ageMonths);
  const days = parsePart(patient.ageDays);

  const stated = [patient.ageYears, patient.ageMonths, patient.ageDays].filter(
    (raw) => raw.trim() !== "",
  );
  if (stated.length === 0) return null;

  const filled = [years, months, days].filter((part) => part > 0);
  if (filled.length <= 1) {
    if (years > 0) return { value: years, unit: "YEAR" };
    if (months > 0) return { value: months, unit: "MONTH" };
    // Every box empty-or-zero is a newborn, stated as zero days rather than
    // dropped — somebody typed it.
    return { value: days, unit: "DAY" };
  }

  const born = Date.UTC(
    now.getUTCFullYear() - years,
    now.getUTCMonth() - months,
    now.getUTCDate() - days,
  );
  const total = Math.round((todayUtc(now) - born) / 86_400_000);

  // Past the server's cap only for a combination no living patient has.
  // Falling back to years keeps the request valid rather than refused.
  return total > MAX_AGE_DAYS ? { value: years, unit: "YEAR" } : { value: total, unit: "DAY" };
}

/** What is wrong with the patient's details, by box. */
export interface PatientProblems {
  phone?: string;
  firstName?: string;
  gender?: string;
  age?: string;
  email?: string;
}

/** The server's caps on a stated age (`MAX_AGE` in `patients/dto`). */
const MAX_AGE = { YEAR: 120, MONTH: 1440, DAY: MAX_AGE_DAYS } as const;

/**
 * What stands between this sheet and a registration.
 *
 * `firstName` and `gender` are what the API demands. An age is required here
 * and optional to the API on purpose — a patient with no age has no
 * reference range to be read against later, and the one moment it can be
 * asked for is while they are standing at the counter.
 *
 * **No mobile number is fine; half of one is not.** Plenty of patients have
 * none, and a typo saved as their number is worse than an empty box.
 */
export function patientProblems(patient: QuickBillPatient): PatientProblems {
  const problems: PatientProblems = {};
  const age = ageForApi(patient);

  if (patient.phone !== "" && patient.phone.length !== PHONE_DIGITS) {
    problems.phone = "Enter all 10 digits, or leave it empty.";
  }
  if (patient.firstName.trim() === "") problems.firstName = "Enter the first name.";
  if (patient.gender === "") problems.gender = "Choose the sex.";
  if (age === null || age === undefined) problems.age = "Enter the age.";
  else if (age.value > MAX_AGE[age.unit]) problems.age = "Check the age.";
  if (patient.email.trim() !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(patient.email.trim())) {
    problems.email = "Enter a full email address.";
  }

  return problems;
}

/**
 * The body for `POST /patients`.
 *
 * **The optional details are left out, not sent empty.** An empty string
 * means "not given" to this sheet, and the server's `trimToNull` would
 * store it as null anyway — but a request that mentions a field is a
 * request that asserts something about it, and this one asserts nothing
 * about an email nobody typed.
 *
 * The title is absent because there is nowhere to put it: `patients` has no
 * such column. It has already done its work by the time this is built.
 *
 * `allowDuplicate` is never guessed. It is set only where somebody looked
 * at the matching patients and said this is a different person — which is
 * exactly the judgement the server refuses the registration to obtain
 * (`refuseObviousDuplicates`).
 */
export function createPatientBody(
  patient: QuickBillPatient,
  options: { id?: string; allowDuplicate?: boolean } = {},
): CreatePatientBody {
  const age = ageForApi(patient);

  return {
    ...(options.id === undefined ? {} : { id: options.id }),
    firstName: patient.firstName.trim(),
    // Guarded by `patientProblems`, which every caller runs first. The cast is
    // avoided by narrowing instead: an empty sex is not a sex.
    gender: patient.gender === "" ? "OTHER" : patient.gender,
    ...(patient.lastName.trim() === "" ? {} : { lastName: patient.lastName.trim() }),
    ...(patient.phone.trim() === "" ? {} : { phone: patient.phone.trim() }),
    ...(patient.email.trim() === "" ? {} : { email: patient.email.trim() }),
    ...(patient.address.trim() === "" ? {} : { address: patient.address.trim() }),
    ...(age === null ? {} : { age }),
    ...(options.allowDuplicate === true ? { allowDuplicate: true as const } : {}),
  };
}
