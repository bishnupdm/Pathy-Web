import { describe, expect, it } from "vitest";

import { ageForApi, createPatientBody, patientReady } from "./create-request";
import { EMPTY_QUICK_BILL_PATIENT } from "./form-state";
import type { QuickBillPatient } from "./form-state";

/** A sheet with the required details filled in, plus whatever a case needs. */
function sheet(overrides: Partial<QuickBillPatient> = {}): QuickBillPatient {
  return {
    ...EMPTY_QUICK_BILL_PATIENT,
    title: "Mr.",
    firstName: "Ramesh",
    gender: "MALE",
    ageYears: "35",
    ...overrides,
  };
}

/** A fixed clock, so leap years are a decision rather than a surprise. */
const NOW = new Date("2026-12-19T06:30:00.000Z");

/**
 * Three boxes, one `PatientAgeDto`.
 *
 * The server stores a stated age as a date of birth and nothing else
 * (`birthDateFrom`), so what matters is the date each of these lands on —
 * which is why the mixed cases are asserted as day counts measured against
 * the same calendar arithmetic the server will undo.
 */
describe("the age a quick-bill sheet sends", () => {
  it("sends years as years, so the calendar does the arithmetic", () => {
    expect(ageForApi(sheet({ ageYears: "35" }), NOW)).toEqual({ value: 35, unit: "YEAR" });
  });

  it("sends months alone as months", () => {
    expect(ageForApi(sheet({ ageYears: "", ageMonths: "7" }), NOW)).toEqual({
      value: 7,
      unit: "MONTH",
    });
  });

  it("sends days alone as days", () => {
    expect(ageForApi(sheet({ ageYears: "", ageDays: "12" }), NOW)).toEqual({
      value: 12,
      unit: "DAY",
    });
  });

  it("keeps a newborn's stated zero rather than dropping it", () => {
    // "0 years" is somebody answering, and the request must carry an age.
    expect(ageForApi(sheet({ ageYears: "0" }), NOW)).toEqual({ value: 0, unit: "DAY" });
  });

  it("says nothing at all when no box was filled", () => {
    expect(ageForApi(sheet({ ageYears: "" }), NOW)).toBeNull();
  });

  it("carries every part of a mixed age, in days", () => {
    // 19 Dec 2026 less 7 months and 12 days is 7 May 2026 — 226 days.
    const age = ageForApi(sheet({ ageYears: "0", ageMonths: "7", ageDays: "12" }), NOW);
    expect(age).toEqual({ value: 226, unit: "DAY" });

    const born = new Date(Date.UTC(2026, 11, 19) - 226 * 86_400_000);
    expect(born.toISOString().slice(0, 10)).toBe("2026-05-07");
  });

  it("does not quietly discard the days beside a year", () => {
    // The whole reason an infant's age is three boxes: keeping only the
    // largest unit would report this child as exactly two.
    const age = ageForApi(sheet({ ageYears: "2", ageMonths: "0", ageDays: "20" }), NOW);
    expect(age?.unit).toBe("DAY");

    const born = new Date(Date.UTC(2026, 11, 19) - (age?.value ?? 0) * 86_400_000);
    expect(born.toISOString().slice(0, 10)).toBe("2024-11-29");
  });

  it("falls back to years rather than exceeding the server's day cap", () => {
    const age = ageForApi(sheet({ ageYears: "130", ageMonths: "6" }), NOW);
    expect(age).toEqual({ value: 130, unit: "YEAR" });
  });

  it("ignores a part that is not a number", () => {
    expect(ageForApi(sheet({ ageYears: "", ageMonths: "-4" }), NOW)).toEqual({
      value: 0,
      unit: "DAY",
    });
  });
});

describe("whether a sheet is ready to register someone", () => {
  it("is ready once the title, name, sex and age are there", () => {
    expect(patientReady(sheet())).toBe(true);
  });

  it("is not ready without a title, which is what fills the sex in", () => {
    expect(patientReady(sheet({ title: "" }))).toBe(false);
  });

  it("is not ready without a first name, which the API demands", () => {
    expect(patientReady(sheet({ firstName: "   " }))).toBe(false);
  });

  it("is not ready without a sex, which the API also demands", () => {
    expect(patientReady(sheet({ gender: "" }))).toBe(false);
  });

  it("is not ready without an age, which nobody can ask for later", () => {
    expect(patientReady(sheet({ ageYears: "" }))).toBe(false);
  });
});

describe("the body a quick-bill sheet posts", () => {
  it("sends the details that were filled in", () => {
    expect(createPatientBody(sheet({ lastName: "Kumar", phone: "9876543210" }))).toEqual({
      firstName: "Ramesh",
      lastName: "Kumar",
      gender: "MALE",
      phone: "9876543210",
      age: { value: 35, unit: "YEAR" },
    });
  });

  it("leaves an untouched optional detail out rather than sending it empty", () => {
    const body = createPatientBody(sheet({ email: "", address: "", aadhaar: "" }));
    expect(Object.keys(body).sort()).toEqual(["age", "firstName", "gender"]);
  });

  it("never sends the title, which has nowhere to be stored", () => {
    expect("title" in createPatientBody(sheet())).toBe(false);
  });

  it("asks for a duplicate only when somebody decided it is one", () => {
    expect(createPatientBody(sheet()).allowDuplicate).toBeUndefined();
    expect(createPatientBody(sheet(), { allowDuplicate: true }).allowDuplicate).toBe(true);
  });
});
