import { ApiError } from "@/lib/api-client";
import { AMOUNT_PATTERN, toMinorUnits } from "@/lib/money";
import type { ResultType } from "@/features/results/types";

/** A test as the list and its own page both read it. */
export interface TestRecord {
  id: string;
  name: string;
  code: string;
  description: string | null;
  status: "ACTIVE" | "INACTIVE";
  departmentId: string | null;
  price: string;
  requiresSpecimen: boolean;
  sampleTypeId: string | null;
  containerId: string | null;
  resultType: ResultType;
  method: string | null;
  /** Minutes. */
  turnaroundTime: number | null;
}

/**
 * What a result of this test looks like. It decides the entry screen and the
 * report's layout, so somebody says it: it is never guessed from whether the
 * test has parameters (docs/PHASES.md Phase 11.1). In words for whoever sets a
 * test up; the worklist keeps the bench's own.
 */
export const RESULT_TYPE_LABEL: Record<ResultType, string> = {
  QUANTITATIVE: "Numbers and values",
  MICROBIOLOGY: "Culture",
  NARRATIVE: "Written report",
};

/** Billed at nothing. */
export const hasNoPrice = (test: Pick<TestRecord, "price">) => toMinorUnits(test.price) === 0n;

/** Refused when it is ordered. The server's `needsSpecimenConfiguration`. */
export const lacksSpecimen = (test: Pick<TestRecord, "requiresSpecimen" | "sampleTypeId">) =>
  test.requiresSpecimen && test.sampleTypeId === null;

const UNITS = { DAYS: 1440, HOURS: 60, MINUTES: 1 } as const;
export type TimeUnit = keyof typeof UNITS;

const counted = (count: number, unit: string) =>
  count === 0 ? [] : [`${String(count)} ${unit}${count === 1 ? "" : "s"}`];

/** `1590` → `"1 day 2 hours 30 minutes"`. */
export function formatReportTime(minutes: number): string {
  return [
    ...counted(Math.floor(minutes / UNITS.DAYS), "day"),
    ...counted(Math.floor((minutes % UNITS.DAYS) / UNITS.HOURS), "hour"),
    ...counted(minutes % UNITS.HOURS, "minute"),
  ].join(" ");
}

/** The largest unit that says it exactly: `240` is 4 hours, `90` is 90 minutes. */
function splitReportTime(minutes: number | null): [string, TimeUnit] {
  if (minutes === null) return ["", "HOURS"];
  const unit = minutes % UNITS.DAYS === 0 ? "DAYS" : minutes % UNITS.HOURS === 0 ? "HOURS" : null;
  return unit ? [String(minutes / UNITS[unit]), unit] : [String(minutes), "MINUTES"];
}

/** The form, as its controls hold it. */
export interface TestForm {
  name: string;
  code: string;
  departmentId: string;
  price: string;
  needsSpecimen: "yes" | "no";
  sampleTypeId: string;
  containerId: string;
  resultType: ResultType;
  method: string;
  reportTime: string;
  reportUnit: TimeUnit;
  description: string;
}

export function formOf(test: TestRecord | null): TestForm {
  const [reportTime, reportUnit] = splitReportTime(test?.turnaroundTime ?? null);
  return {
    name: test?.name ?? "",
    code: test?.code ?? "",
    departmentId: test?.departmentId ?? "",
    // Nought is how "no price yet" is stored, so it opens as an empty box.
    price: test && !hasNoPrice(test) ? test.price : "",
    needsSpecimen: test?.requiresSpecimen === false ? "no" : "yes",
    sampleTypeId: test?.sampleTypeId ?? "",
    containerId: test?.containerId ?? "",
    resultType: test?.resultType ?? "QUANTITATIVE",
    method: test?.method ?? "",
    reportTime,
    reportUnit,
    description: test?.description ?? "",
  };
}

export type Problems = Partial<Record<keyof TestForm, string>>;

/** What the server would refuse, said beside the field before anything is sent. */
export function problemsOf(form: TestForm): Problems {
  const problems: Problems = {};
  if (form.name.trim() === "") problems.name = "Give the test a name.";
  if (form.code.trim() === "") problems.code = "Give the test a code.";
  if (form.price.trim() !== "" && !AMOUNT_PATTERN.test(form.price.trim())) {
    problems.price = "Type an amount in figures only, such as 250 or 250.00.";
  }
  if (form.needsSpecimen === "yes" && form.sampleTypeId === "") {
    problems.sampleTypeId = "Choose what is collected, or say no specimen is needed.";
  }
  if (form.reportTime.trim() !== "" && !/^0*[1-9]\d{0,3}$/.test(form.reportTime.trim())) {
    problems.reportTime = "Type a whole number, such as 4.";
  }
  return problems;
}

/** The whole form, so a box somebody emptied is cleared rather than left alone. */
export function bodyOf(form: TestForm) {
  const text = (value: string) => value.trim() || null;
  const collected = form.needsSpecimen === "yes";
  return {
    name: form.name.trim(),
    code: form.code.trim(),
    departmentId: text(form.departmentId),
    price: form.price.trim() || "0",
    requiresSpecimen: collected,
    sampleTypeId: collected ? text(form.sampleTypeId) : null,
    containerId: collected ? text(form.containerId) : null,
    resultType: form.resultType,
    method: text(form.method),
    turnaroundTime: form.reportTime.trim()
      ? Number(form.reportTime.trim()) * UNITS[form.reportUnit]
      : null,
    description: text(form.description),
  };
}

/** The server's own words, with the field each part is about. */
export function reasonOf(caught: unknown): string {
  if (!(caught instanceof ApiError)) return "Could not save. Try again.";
  return [caught.message, ...caught.details].join(" ");
}
