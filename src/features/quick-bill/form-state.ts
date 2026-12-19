import type { PatientGender } from "@/features/patients/types";

/**
 * What the quick-bill sheet holds while it is being filled in.
 *
 * Every value is a **string**, including the three age boxes, for the same
 * reason `PatientForm` does it: an empty string means "not given" and is
 * dropped rather than sent, and a half-typed number is not a number yet.
 * Nothing here is parsed or converted — the sheet is not submitted anywhere
 * yet, and when it is, the conversion belongs with the request rather than
 * with the field.
 *
 * `gender` carries `""` as well as the three values the API knows, because
 * the sheet opens with no sex chosen. The segmented control renders that as
 * "none selected" rather than silently preferring one.
 */
export interface QuickBillPatient {
  /** National significant number only — the `+91` prefix is fixed chrome. */
  phone: string;
  title: string;
  firstName: string;
  lastName: string;
  gender: PatientGender | "";
  ageYears: string;
  ageMonths: string;
  ageDays: string;
  /** Whether the patient asked for the report to reach them online. */
  onlineReport: boolean;
  email: string;
  address: string;
  aadhaar: string;
  history: string;
}

export const EMPTY_QUICK_BILL_PATIENT: QuickBillPatient = {
  phone: "",
  title: "",
  firstName: "",
  lastName: "",
  gender: "",
  ageYears: "",
  ageMonths: "",
  ageDays: "",
  onlineReport: false,
  email: "",
  address: "",
  aadhaar: "",
  history: "",
};

/**
 * The salutations the counter offers, and the sex each one implies.
 *
 * Choosing a title fills the sex in, because at an Indian laboratory
 * counter the honorific *is* how sex is stated nine times in ten — "Smt."
 * and "Kumari" are not decoration, they are the answer. The clerk can still
 * change the chips afterwards, and the title does not lock them.
 *
 * **Last gesture wins.** A title sets the sex every time one is chosen,
 * including over a manual change; a manual change then stands until the
 * next title is chosen. Anything cleverer — a title that declines to
 * overwrite a sex somebody "really meant" — cannot be predicted from the
 * screen, and a sex nobody can predict is one that gets printed wrong.
 *
 * `sex: null` is a title that genuinely says nothing: "Dr." and "PROF" are
 * held by anyone, "Mx." is neutral by design, and "Child" and "Baby of" are
 * used precisely when the sex is not yet being asserted. Those leave the
 * chips exactly as they were rather than clearing them — the clerk may have
 * answered already.
 *
 * "Master" and "Baby" are the conventional male/female pair for children,
 * which is why they carry a sex while "Child" does not.
 *
 * ## It is a list here because nothing stores one
 *
 * `patients` has no title column (docs/DATABASE.md §11), so none of this
 * reaches the server today — the sex it fills in does, and that is the
 * whole of its effect. When a title does get a column, this table is the
 * one place to reconcile.
 */
export const QUICK_BILL_TITLES = [
  { value: "Mr.", sex: "MALE" },
  { value: "Mrs.", sex: "FEMALE" },
  { value: "Smt.", sex: "FEMALE" },
  { value: "Kumari", sex: "FEMALE" },
  { value: "Shri.", sex: "MALE" },
  { value: "Miss.", sex: "FEMALE" },
  { value: "Master", sex: "MALE" },
  { value: "Mohd.", sex: "MALE" },
  { value: "Baby", sex: "FEMALE" },
  { value: "Baby of", sex: null },
  { value: "Wife of", sex: "FEMALE" },
  { value: "Mother of", sex: "FEMALE" },
  { value: "Son of", sex: "MALE" },
  { value: "Daughter of", sex: "FEMALE" },
  { value: "Ms.", sex: "FEMALE" },
  { value: "Miss./Mrs.", sex: "FEMALE" },
  { value: "Selvi", sex: "FEMALE" },
  { value: "Sk.", sex: "MALE" },
  { value: "PROF", sex: null },
  { value: "Dr.", sex: null },
  { value: "Child", sex: null },
  { value: "Md.", sex: "MALE" },
  { value: "Mx.", sex: null },
] as const satisfies readonly { value: string; sex: PatientGender | null }[];

/**
 * The sex a title implies, or null when it implies none — including for a
 * title this list has never heard of, which is what an unrecognised stored
 * value would be.
 */
export function sexForTitle(title: string): PatientGender | null {
  return QUICK_BILL_TITLES.find((entry) => entry.value === title)?.sex ?? null;
}

/**
 * The keys of `QuickBillPatient` that hold a string.
 *
 * `onlineReport` is the one that does not, and the two tables below are
 * rendered by generic code that puts a string in a control — so the
 * constraint is "a text field of this sheet", not "any field of it", and
 * the compiler is the thing that says so.
 */
type TextKey = {
  [K in keyof QuickBillPatient]: QuickBillPatient[K] extends string ? K : never;
}[keyof QuickBillPatient];

/** The three boxes under "Age", in the order they are read aloud. */
export const AGE_UNITS = [
  { key: "ageYears", label: "Years" },
  { key: "ageMonths", label: "Months" },
  { key: "ageDays", label: "Days" },
] as const satisfies readonly { key: TextKey; label: string }[];

/**
 * The details that are usually not asked for, and the chip that reveals
 * each one.
 *
 * They start hidden because the common walk-in gives a phone number, a name
 * and an age and nothing else — a sheet that showed all eight fields would
 * make the four that matter harder to find (docs/DESIGN.md §20, "Avoid
 * unnecessarily long forms"). Revealing one is a gesture, not a mode: the
 * chip disappears, the field appears, and removing the field brings the chip
 * back.
 *
 * Declared as data so adding a ninth detail is a line here rather than a
 * branch in the markup. Every `id` is a `QuickBillPatient` key holding a
 * string, which is what lets one renderer cover all of them.
 */
export const OPTIONAL_PATIENT_FIELDS = [
  { id: "email", label: "Email", multiline: false, type: "email", inputMode: "email" },
  { id: "address", label: "Address", multiline: true },
  { id: "aadhaar", label: "Aadhaar", multiline: false, inputMode: "numeric", maxLength: 12 },
  { id: "history", label: "Patient history", multiline: true },
] as const satisfies readonly {
  id: TextKey;
  label: string;
  multiline: boolean;
  type?: string;
  inputMode?: "email" | "numeric" | "tel" | "text";
  maxLength?: number;
}[];

export type OptionalFieldId = (typeof OPTIONAL_PATIENT_FIELDS)[number]["id"];
