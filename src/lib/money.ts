/**
 * Money, without floating point — docs/DATABASE.md §2, docs/DESIGN.md §68.
 *
 * The API sends amounts as decimal strings because NUMERIC cannot survive a
 * round trip through a JSON number: a double cannot represent 0.1, and a
 * column of prices added up in double precision drifts. The server therefore
 * never converts them, and neither does this.
 *
 * Totals on the server are computed by PostgreSQL. This module exists for
 * the one place the browser has to do arithmetic of its own — the running
 * total shown while an order is still being assembled, before anything has
 * been saved — and it does that in integer paise via `bigint`, which is
 * exact.
 */

/**
 * The shape an amount must take — `OrderItemDto.discount` and
 * `CreateInvoiceDto.additionalDiscount` on the server, character for
 * character.
 *
 * Mirrored rather than imported because the browser has no access to the
 * DTOs, and kept **here** rather than beside each screen that needs it: it
 * was written out three times, which is three chances for one of them to
 * drift into accepting something the server refuses. The server is still
 * the authority — this only moves the same refusal earlier, to before a
 * receptionist has committed in front of the patient.
 */
export const AMOUNT_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;

/** Two decimal places, matching NUMERIC(12,2). */
const SCALE = 2n;
const MINOR_PER_MAJOR = 100n;

/**
 * `"300.5"` → `30050n` paise.
 *
 * Anything unparseable is zero rather than `NaN`: a total is displayed to a
 * person mid-task, and a malformed figure from anywhere should not turn the
 * whole line into "NaN".
 */
export function toMinorUnits(value: string | null | undefined): bigint {
  if (!value) return 0n;

  const match = /^(-?)(\d+)(?:\.(\d*))?$/.exec(value.trim());
  if (!match) return 0n;

  const [, sign, whole, fraction = ""] = match;
  const padded = (fraction + "00").slice(0, Number(SCALE));
  const magnitude = BigInt(whole ?? "0") * MINOR_PER_MAJOR + BigInt(padded);

  return sign === "-" ? -magnitude : magnitude;
}

/** `30050n` → `"300.50"` — the shape the API expects back. */
export function fromMinorUnits(minor: bigint): string {
  const negative = minor < 0n;
  const magnitude = negative ? -minor : minor;
  const whole = magnitude / MINOR_PER_MAJOR;
  const fraction = (magnitude % MINOR_PER_MAJOR).toString().padStart(Number(SCALE), "0");

  return `${negative ? "-" : ""}${whole.toString()}.${fraction}`;
}

/** Exact sum of decimal strings. */
export function sumMoney(values: Iterable<string | null | undefined>): string {
  let total = 0n;
  for (const value of values) total += toMinorUnits(value);
  return fromMinorUnits(total);
}

/** Exact `a - b`. */
export function subtractMoney(a: string, b: string): string {
  return fromMinorUnits(toMinorUnits(a) - toMinorUnits(b));
}

/**
 * Half of an amount, rounded **down** to the paisa.
 *
 * The half-advance the payment drawer offers as a starting figure, and only
 * that: it is a suggestion a person then accepts or edits, never a figure
 * this application concludes is owed. The server still values the payment it
 * is sent and still computes the balance that follows.
 *
 * Down rather than nearest, because the remainder has to fall to the *later*
 * payment: rounding ₹0.01 up on the first half of an odd balance would
 * suggest a figure a paisa over half, which is harmless here but is the
 * wrong direction for a suggested advance to ever err in.
 */
export function halfMoney(value: string): string {
  // bigint division truncates toward zero, which is the floor for a balance.
  return fromMinorUnits(toMinorUnits(value) / 2n);
}

/**
 * A percentage of an amount, rounded **down** to the paisa.
 *
 * `CreateInvoiceDto.additionalDiscount` is an absolute amount and never a
 * percentage, and its own comment says why: "a percentage has to be
 * multiplied out somewhere, and the only place that can be done without a
 * rounding decision is in front of the person making it." This is that
 * multiplication, and it is the reason the screen offering a `%` shows the
 * rupee figure it comes to — the amount is what is agreed with the patient,
 * what is sent, and what the server stores.
 *
 * Exact, like everything else here: the percentage is read as basis points
 * (`"12.5"` → `1250`) through the same parser as an amount, so nothing goes
 * through a double on the way.
 *
 * Down rather than nearest, so a discount can never round *up* past what
 * was offered. Both arguments are expected non-negative, which is what
 * makes bigint's truncation toward zero a floor.
 */
export function percentOf(value: string, percent: string): string {
  const basisPoints = toMinorUnits(percent);
  return fromMinorUnits((toMinorUnits(value) * basisPoints) / 10_000n);
}

/**
 * `"84200"` → `"₹84,200.00"`, with Indian digit grouping
 * (docs/DESIGN.md §68, §69).
 *
 * The decimal **string** is handed to `Intl` rather than a `Number`. Intl
 * formats string input exactly, so even this last step never puts the amount
 * through a double. A browser too old for that coerces the string instead,
 * which is still correct across the whole NUMERIC(12,2) range — every such
 * value is exactly representable once scaled.
 */
const CURRENCY = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatMoney(value: string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";

  // Intl accepts a string here and formats its digits exactly.
  return CURRENCY.format(value as unknown as number);
}
