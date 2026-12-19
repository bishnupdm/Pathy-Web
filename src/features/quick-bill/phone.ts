/**
 * The digits a mobile number is recognised by — `PHONE_TAIL` in
 * `PatientsService`, and the national significant number in India.
 *
 * It is here because the screen has to agree with the server about what
 * counts as the same number. The search is a substring match on digits; the
 * duplicate rule is equality on the last ten. Matching the stricter of the
 * two **in the browser** is what keeps the sheet honest: it must not say
 * "this number belongs to Ramesh Kumar" on the strength of ten digits that
 * merely appear somewhere inside his number, and it must not say "nobody
 * has this number" and then be refused for a duplicate on it.
 */
export const PHONE_DIGITS = 10;

/** The last ten digits of a number, or "" when there are too few. */
export function phoneTail(value: string | null | undefined): string {
  const digits = (value ?? "").replace(/\D/g, "");
  return digits.length >= PHONE_DIGITS ? digits.slice(-PHONE_DIGITS) : "";
}

/**
 * What belongs in a field whose prefix already says `+91`.
 *
 * The box holds the national significant number and nothing else, so a
 * number arriving with its country code has to lose it — and losing it is
 * not the same operation as capping the length. Keeping the **first** ten
 * digits of "+91 98765 43210" yields 9198765432, which is a different
 * subscriber and one the sheet would then cheerfully register somebody
 * against.
 *
 * So the two cases are told apart by length rather than merged:
 *
 * - **twelve digits beginning 91** is the country code this field already
 *   states, and it comes off;
 * - **eleven beginning 0** is the trunk prefix, and that comes off too;
 * - anything else is capped from the front, so the eleventh keystroke of a
 *   number is dropped rather than shifting the ten already typed.
 *
 * Length is what makes that safe. A real mobile number may itself begin
 * "91" — 9123456789 is an ordinary ten-digit number — and testing only the
 * prefix would eat two of its digits the moment somebody typed an eleventh
 * by mistake.
 */
export function nationalNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");

  if (digits.length === PHONE_DIGITS + 2 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === PHONE_DIGITS + 1 && digits.startsWith("0")) return digits.slice(1);

  return digits.slice(0, PHONE_DIGITS);
}
