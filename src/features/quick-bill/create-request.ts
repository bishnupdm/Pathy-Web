import type { QuickBillPatient } from "./form-state";

/** `POST /patients` — the fields this sheet sends (docs/API.md §3). */
export interface CreatePatientBody {
  firstName: string;
  gender: "MALE" | "FEMALE" | "OTHER";
  lastName?: string;
  phone?: string;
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

/**
 * Whether the sheet holds enough to register this person.
 *
 * `firstName` and `gender` are what the API demands; the title is demanded
 * by the screen, which marks it required and uses it to fill the sex in.
 * An age is required here and optional to the API on purpose — a patient
 * with no age has no reference range to be read against later, and the one
 * moment it can be asked for is while they are standing at the counter.
 */
export function patientReady(patient: QuickBillPatient): boolean {
  return (
    patient.title !== "" &&
    patient.firstName.trim() !== "" &&
    patient.gender !== "" &&
    ageForApi(patient) !== null
  );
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
  options: { allowDuplicate?: boolean } = {},
): CreatePatientBody {
  const age = ageForApi(patient);

  return {
    firstName: patient.firstName.trim(),
    // Guarded by `patientReady`, which every caller runs first. The cast is
    // avoided by narrowing instead: an empty sex is not a sex.
    gender: patient.gender === "" ? "OTHER" : patient.gender,
    ...(patient.lastName.trim() === "" ? {} : { lastName: patient.lastName.trim() }),
    ...(patient.phone.trim() === "" ? {} : { phone: patient.phone.trim() }),
    ...(age === null ? {} : { age }),
    ...(options.allowDuplicate === true ? { allowDuplicate: true as const } : {}),
  };
}
