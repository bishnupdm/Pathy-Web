/**
 * Display formatting for values the API returns as decimal strings.
 *
 * NUMERIC columns arrive as strings so nothing is rounded through a
 * JavaScript double on the way (docs/DATABASE.md §2). That fidelity is
 * right for storage and wrong for reading: a reference range stored as
 * NUMERIC(14,4) reads back as "74.0000", and four decimals of noise on every
 * row is exactly the clutter a dense operational table cannot afford
 * (docs/DESIGN.md §23).
 *
 * Trailing zeros after the decimal point are dropped; the significant digits
 * are never touched, so "0.0250" stays "0.025" rather than becoming "0.03".
 */
export function formatDecimal(value: string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  if (!value.includes(".")) return value;

  const trimmed = value.replace(/0+$/, "").replace(/\.$/, "");
  return trimmed === "" || trimmed === "-" ? "0" : trimmed;
}

/**
 * Dates — docs/DESIGN.md §67. One format across the application:
 * `19 Sep 2026`, and `19 Sep 2026, 14:32` when the time matters.
 *
 * `en-GB` is named explicitly rather than left to the browser's locale. A
 * laboratory's staff must read the same string on every machine, and
 * `03/09/2026` means two different days depending on who is looking at it.
 */
const DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const DATE_TIME_FORMAT = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/**
 * A calendar date, rendered without shifting it.
 *
 * A `YYYY-MM-DD` from the API is a date, not an instant. Passing it to
 * `new Date()` would parse it as midnight UTC and then display it in the
 * viewer's zone, which moves a birth date to the previous day for anyone
 * west of Greenwich. Splitting the parts and building a local date keeps the
 * day the server meant.
 */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";

  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) return "—";

  return DATE_FORMAT.format(new Date(year, month - 1, day));
}

const SHORT_DATE_TIME_FORMAT = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/**
 * `26 Dec, 09:25` — an instant in a dense table. The year is dropped only
 * while it is this one; an older record still says which year it means.
 */
export function formatShortDateTime(value: string, now: Date = new Date()): string {
  const date = new Date(value);
  return date.getFullYear() === now.getFullYear()
    ? SHORT_DATE_TIME_FORMAT.format(date)
    : formatDateTime(value);
}

const SHORT_DATE_FORMAT = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short" });

/** `26 Dec`, and the year too when it is not this one. */
export function formatShortDate(value: string, now: Date = new Date()): string {
  const date = new Date(value);
  return date.getFullYear() === now.getFullYear()
    ? SHORT_DATE_FORMAT.format(date)
    : DATE_FORMAT.format(date);
}

/**
 * `98765 43210` — an Indian mobile number in two halves, for reading aloud.
 * A number written any other way is shown as it was recorded.
 */
export function formatPhone(value: string): string {
  const [, country = "", first = "", second = ""] =
    /^(91|0)?([6-9]\d{4})(\d{5})$/.exec(value.replace(/\D/g, "")) ?? [];
  if (first === "") return value;
  return `${country === "91" ? "+91 " : ""}${first} ${second}`;
}

/** The day an instant falls on: when a plan ends. For a date with no time, `formatDate`. */
export function formatDay(value: string | null | undefined): string {
  return value ? DATE_FORMAT.format(new Date(value)) : "—";
}

/** An instant — a visit's date and time, an audit timestamp. */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "—" : DATE_TIME_FORMAT.format(parsed);
}

/**
 * Today, as `YYYY-MM-DD` in the **operator's own** timezone.
 *
 * Four screens declared this privately — the dashboard, visits, orders and
 * samples — which is three chances for them to disagree about when a
 * working day starts.
 *
 * Built from local calendar parts rather than `toISOString()`, which
 * converts to UTC first: at 22:00 in Mumbai that returns tomorrow's date,
 * so a branch's evening work would vanish from a list filtered on "today".
 * The server takes this parameter precisely because it cannot know the
 * reader's timezone (see `DashboardQueryDto`).
 */
export function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${String(now.getFullYear())}-${month}-${day}`;
}

/**
 * How long something has been waiting, at the coarseness a person reads.
 *
 * Minutes under an hour, hours under two days, then days. Nobody triaging a
 * queue needs "2,847 minutes".
 */
export function elapsedSince(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return `${String(minutes)}m`;

  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${String(hours)}h`;

  return `${String(Math.round(hours / 24))}d`;
}

/**
 * Completed years since a date of birth, as at `asOf` — today by default.
 *
 * Whole years only, and computed from calendar parts rather than by dividing
 * a millisecond difference — that division is wrong across leap years, which
 * is exactly the kind of quiet error a clinical context should not carry.
 *
 * `asOf` exists for the result sheets: a reference range was selected for
 * the patient's age **on the draw date** (`ReferenceRangesService`), so an
 * age printed beside that range has to be the same one, not the age the
 * patient happens to be on the day somebody opens the screen.
 */
export function ageInYears(
  dateOfBirth: string | null | undefined,
  asOf: Date = new Date(),
): number | null {
  if (!dateOfBirth) return null;

  const [year, month, day] = dateOfBirth.slice(0, 10).split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) return null;

  let age = asOf.getFullYear() - year;

  // Not yet had that year's birthday.
  if (asOf.getMonth() + 1 < month || (asOf.getMonth() + 1 === month && asOf.getDate() < day)) {
    age -= 1;
  }

  return age >= 0 ? age : null;
}

/**
 * A patient's age as a laboratory says it: `34 y`, `7 m`, `12 d`.
 *
 * Years alone are no use in a clinical context — a reference range for a
 * two-week-old is not the range for a one-year-old, and both read as
 * "0 years". So the coarsest unit that is not zero is the one shown, which
 * is the convention the report's own head follows.
 *
 * Years come from `ageInYears` rather than from a second calculation here,
 * so the screens that show a number and the screens that show a phrase
 * cannot disagree about when a birthday fell.
 *
 * This is the **screen's** rendering. The age printed on a report is
 * resolved on the server (`ReportDocumentService.ageAt`) and travels in the
 * document model, so nothing here can make the paper disagree with itself.
 */
export function formatAge(dateOfBirth: string | null | undefined, asOf: Date = new Date()): string {
  const years = ageInYears(dateOfBirth, asOf);
  if (years === null || !dateOfBirth) return "—";
  if (years >= 1) return `${String(years)} y`;

  const [year, month, day] = dateOfBirth.slice(0, 10).split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) return "—";

  let months = (asOf.getFullYear() - year) * 12 + (asOf.getMonth() + 1 - month);
  if (asOf.getDate() < day) months -= 1;
  if (months >= 1) return `${String(months)} m`;

  // Under a month. A day count is what a neonatal range is banded on, and
  // it is **completed** days — `floor`, not `round`. Rounding reported a
  // patient registered at six in the evening of the day they were born as
  // one day old, which is the same class of error as rounding a birthday
  // forward: an age is time that has passed, never time that nearly has.
  //
  // `born` is local midnight and `asOf` an instant, so the difference is
  // measured in the reader's own day.
  const born = new Date(year, month - 1, day);
  const days = Math.max(0, Math.floor((asOf.getTime() - born.getTime()) / 86_400_000));
  return `${String(days)} d`;
}
