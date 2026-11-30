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
 * Completed years since a date of birth.
 *
 * Whole years only, and computed from calendar parts rather than by dividing
 * a millisecond difference — that division is wrong across leap years, which
 * is exactly the kind of quiet error a clinical context should not carry.
 */
export function ageInYears(dateOfBirth: string | null | undefined): number | null {
  if (!dateOfBirth) return null;

  const [year, month, day] = dateOfBirth.slice(0, 10).split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) return null;

  const today = new Date();
  let age = today.getFullYear() - year;

  // Not yet had this year's birthday.
  if (today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day)) {
    age -= 1;
  }

  return age >= 0 ? age : null;
}
