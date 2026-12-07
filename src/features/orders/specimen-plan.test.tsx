// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { planSpecimens, specimenKey } from "./specimen-plan";
import type { OrderableTest } from "./types";

/**
 * The specimen plan and the grouped catalogue — Phase UI-15 acceptance 4, 5
 * and 7, docs/UI_IMPLEMENTATION_PLAN.md §R.2 A-9, §S.9 D-3.
 *
 * The grouping is the part that has to be right: it mirrors
 * `SamplesService.planForOrder`, and a preview that disagreed with it would
 * have a receptionist tell a patient about a tube the laboratory will not
 * draw. Those cases are asserted against `planSpecimens` directly; the rest
 * check that the screen says what the plan computed, and that a category
 * filter is still not offered.
 */

const test = (overrides: Partial<OrderableTest> & { id: string; name: string }): OrderableTest => ({
  code: overrides.id.toUpperCase(),
  price: "100.00",
  departmentId: null,
  // `true` is the column's own default, so a fixture that names no sample
  // type is **unconfigured** rather than specimen-free. That is the whole
  // point of the split: a test says it needs no specimen, it is never
  // inferred from the absence of one.
  requiresSpecimen: true,
  sampleTypeId: null,
  containerId: null,
  resultType: "QUANTITATIVE",
  turnaroundTime: null,
  ...overrides,
});

// ------------------------------------------------------------ the grouping

describe("planSpecimens", () => {
  it("plans one specimen per distinct sample type", () => {
    const plan = planSpecimens([
      test({ id: "t1", name: "Haemoglobin", sampleTypeId: "edta" }),
      test({ id: "t2", name: "Platelet count", sampleTypeId: "edta" }),
      test({ id: "t3", name: "Lipid profile", sampleTypeId: "serum" }),
    ]);

    expect(plan.specimens).toHaveLength(2);
    expect(plan.specimens[0]?.tests).toEqual(["Haemoglobin", "Platelet count"]);
    expect(plan.specimens[1]?.tests).toEqual(["Lipid profile"]);
  });

  it("lets a test naming no container join the one its type does name", () => {
    // A null container is "unspecified", not "a different tube" — keying
    // strictly on the pair would over-draw in the ordinary case, where only
    // some of a laboratory's tests have had a container configured.
    const plan = planSpecimens([
      test({ id: "t1", name: "Haemoglobin", sampleTypeId: "edta", containerId: null }),
      test({ id: "t2", name: "ESR", sampleTypeId: "edta", containerId: "lavender" }),
    ]);

    expect(plan.specimens).toHaveLength(1);
    expect(plan.specimens[0]?.containerId).toBe("lavender");
    expect(plan.specimens[0]?.tests).toEqual(["Haemoglobin", "ESR"]);
  });

  it("plans a tube each when one sample type names two different containers", () => {
    // The defect this rule exists to fix. `??=` on a single
    // sample-type-keyed group merged these into one tube carrying
    // whichever container came first, and one of the two tests then could
    // not be run — with nothing downstream saying so.
    const plan = planSpecimens([
      test({ id: "t1", name: "Haemoglobin", sampleTypeId: "edta", containerId: "lavender" }),
      test({ id: "t2", name: "Prothrombin Time", sampleTypeId: "edta", containerId: "citrate" }),
    ]);

    expect(plan.specimens).toHaveLength(2);
    expect(plan.specimens.map((specimen) => specimen.containerId)).toEqual(["lavender", "citrate"]);
    expect(plan.specimens.map((specimen) => specimen.tests)).toEqual([
      ["Haemoglobin"],
      ["Prothrombin Time"],
    ]);
  });

  it("gives an unspecified test its own tube when its type names two containers", () => {
    // With two candidates there is no obvious tube to absorb it into, so it
    // is drawn separately rather than guessed at.
    const plan = planSpecimens([
      test({ id: "t1", name: "Haemoglobin", sampleTypeId: "edta", containerId: "lavender" }),
      test({ id: "t2", name: "Prothrombin Time", sampleTypeId: "edta", containerId: "citrate" }),
      test({ id: "t3", name: "Reticulocytes", sampleTypeId: "edta", containerId: null }),
    ]);

    expect(plan.specimens).toHaveLength(3);
    expect(plan.specimens[2]?.containerId).toBeNull();
    expect(plan.specimens[2]?.tests).toEqual(["Reticulocytes"]);
  });

  it("keeps two sample types apart even when their containers agree", () => {
    const plan = planSpecimens([
      test({ id: "t1", name: "Haemoglobin", sampleTypeId: "edta", containerId: "lavender" }),
      test({ id: "t2", name: "HBV DNA", sampleTypeId: "edta-plasma", containerId: "lavender" }),
    ]);

    expect(plan.specimens).toHaveLength(2);
  });

  it("lists the tubes in the order the tests were chosen", () => {
    const plan = planSpecimens([
      test({ id: "t1", name: "Prothrombin Time", sampleTypeId: "edta", containerId: "citrate" }),
      test({ id: "t2", name: "Lipid profile", sampleTypeId: "serum", containerId: "gold" }),
      test({ id: "t3", name: "Haemoglobin", sampleTypeId: "edta", containerId: "lavender" }),
    ]);

    expect(plan.specimens.map((specimen) => specimen.containerId)).toEqual([
      "citrate",
      "gold",
      "lavender",
    ]);
  });

  it("gives each tube a key of its own, so one type needing two does not collapse", () => {
    const plan = planSpecimens([
      test({ id: "t1", name: "Haemoglobin", sampleTypeId: "edta", containerId: "lavender" }),
      test({ id: "t2", name: "Prothrombin Time", sampleTypeId: "edta", containerId: "citrate" }),
    ]);

    const keys = plan.specimens.map((specimen) => specimenKey(specimen));
    expect(new Set(keys).size).toBe(2);
  });

  it("plans nothing for a test configured as needing no specimen, and says so", () => {
    const plan = planSpecimens([
      // Declared, not inferred: `requiresSpecimen: false` is somebody's
      // statement that this line needs no tube.
      test({ id: "t1", name: "Consultation", requiresSpecimen: false, sampleTypeId: null }),
      test({ id: "t2", name: "Lipid profile", sampleTypeId: "serum" }),
    ]);

    expect(plan.specimens).toHaveLength(1);
    expect(plan.noSpecimen).toEqual(["Consultation"]);
    expect(plan.unconfigured).toEqual([]);
  });

  it("calls a test that needs a specimen and names none unconfigured, never specimen-free", () => {
    // The defect this split exists to fix. Before it, this test was reported
    // as needing no specimen — so nothing was drawn, nothing was received,
    // and a result could be entered against a patient from whom nothing was
    // taken.
    const plan = planSpecimens([
      test({ id: "t1", name: "CPK", requiresSpecimen: true, sampleTypeId: null }),
      test({ id: "t2", name: "Lipid profile", sampleTypeId: "serum" }),
    ]);

    expect(plan.unconfigured).toEqual(["CPK"]);
    expect(plan.noSpecimen).toEqual([]);
    // And it is not silently folded into a tube with the configured test.
    expect(plan.specimens).toHaveLength(1);
    expect(plan.specimens[0]?.tests).toEqual(["Lipid profile"]);
  });

  it("treats an absent requiresSpecimen as true", () => {
    // A server predating the column. The absence must not read as
    // "needs no specimen", which would restore the silent skip.
    const plan = planSpecimens([
      { ...test({ id: "t1", name: "APTT" }), requiresSpecimen: undefined },
    ]);

    expect(plan.unconfigured).toEqual(["APTT"]);
    expect(plan.noSpecimen).toEqual([]);
  });

  it("keeps the three categories separate across a mixed order", () => {
    const plan = planSpecimens([
      test({ id: "t1", name: "Haemoglobin", sampleTypeId: "edta" }),
      test({ id: "t2", name: "ESR", sampleTypeId: "edta" }),
      test({ id: "t3", name: "Lipid profile", sampleTypeId: "serum" }),
      test({ id: "t4", name: "Consultation", requiresSpecimen: false }),
      test({ id: "t5", name: "CPK" }),
      test({ id: "t6", name: "APTT" }),
    ]);

    expect(plan.specimens.map((s) => s.sampleTypeId)).toEqual(["edta", "serum"]);
    expect(plan.noSpecimen).toEqual(["Consultation"]);
    expect(plan.unconfigured).toEqual(["CPK", "APTT"]);
  });

  it("plans nothing at all for an empty order", () => {
    expect(planSpecimens([])).toEqual({ specimens: [], noSpecimen: [], unconfigured: [] });
  });
});

// --------------------------------------------------------------- the screen

const calls: string[] = [];
const answers: { current: Record<string, unknown> } = { current: {} };
const held: { current: Promise<void> | null } = { current: null };

function answerFor(path: string): unknown {
  const keys = Object.keys(answers.current);
  const key =
    keys.find((candidate) => candidate === path) ??
    keys.filter((candidate) => path.startsWith(candidate)).sort((a, b) => b.length - a.length)[0];
  return key === undefined ? null : answers.current[key];
}

vi.mock("@/lib/api-client", () => ({
  apiRequest: (path: string, options?: { query?: Record<string, unknown> }) => {
    const query = Object.entries(options?.query ?? {})
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => `${key}=${String(value)}`)
      .join("&");
    calls.push(`GET ${path}${query === "" ? "" : `?${query}`}`);
    const answer = answerFor(path);
    return Promise.resolve(answer === null ? { data: [] } : { data: answer });
  },
  apiData: async (path: string) => {
    calls.push(`GET ${path}`);
    // `/packages/:id` can be held open, so "still reading" is observable.
    if (held.current !== null && path.startsWith("/api/v1/packages/")) await held.current;
    return answerFor(path);
  },
  ApiError: class extends Error {},
}));

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), dismiss: vi.fn() };
vi.mock("@/lib/use-toast", () => ({ useToast: () => toast }));

afterEach(() => {
  cleanup();
  calls.length = 0;
  answers.current = {};
  held.current = null;
});

const patient = {
  id: "p-1",
  patientCode: "P-2026-004821",
  firstName: "Ramesh",
  lastName: "Kulkarni",
  gender: "MALE" as const,
  dateOfBirth: "1984-02-01",
  dobIsEstimated: false,
};

const visit = { id: "v-1", visitNumber: "V-2026-00412", branch: { id: "b-1", name: "Andheri" } };

async function renderBuilder() {
  const { OrderBuilder } = await import("./order-builder");
  return render(
    <OrderBuilder
      // The builder reads only the identifying fields of each.
      patient={patient as unknown as Parameters<typeof OrderBuilder>[0]["patient"]}
      visit={visit as unknown as Parameters<typeof OrderBuilder>[0]["visit"]}
      onPlaced={vi.fn()}
    />,
  );
}

describe("the order builder", () => {
  function seedCatalogue(tests: readonly OrderableTest[]) {
    answers.current["/api/v1/tests"] = tests;
    answers.current["/api/v1/packages"] = [];
    answers.current["/api/v1/departments"] = [
      { id: "d-bio", name: "Biochemistry", code: "BIO" },
      { id: "d-haem", name: "Haematology", code: "HAEM" },
    ];
    answers.current["/api/v1/sample-types"] = [
      { id: "serum", name: "Serum", code: "SER" },
      { id: "edta", name: "EDTA Whole Blood", code: "EDTA" },
    ];
    answers.current["/api/v1/containers"] = [{ id: "gold", name: "Gold-top SST", code: "SST" }];
  }

  it("groups the tests it already fetched by department, and offers no category filter", async () => {
    seedCatalogue([
      test({ id: "t1", name: "Glucose", departmentId: "d-bio", sampleTypeId: "serum" }),
      test({ id: "t2", name: "Haemoglobin", departmentId: "d-haem", sampleTypeId: "edta" }),
      test({ id: "t3", name: "Consultation", departmentId: null }),
    ]);

    await renderBuilder();

    await waitFor(() => {
      expect(screen.getByText("Biochemistry (BIO)")).toBeTruthy();
    });
    expect(screen.getByText("Haematology (HAEM)")).toBeTruthy();
    // A department is not a thing a test must have, and the group says so
    // rather than hiding those rows (acceptance 7).
    expect(screen.getByText("No department")).toBeTruthy();

    // Grouping, not filtering: `GET /tests` takes no department parameter,
    // and nothing here pretends otherwise (D-3, B-20).
    expect(screen.queryByLabelText("Department")).toBeNull();
    for (const call of calls) expect(call).not.toContain("departmentId");
  });

  it("names a department that has since been retired rather than calling it none", async () => {
    seedCatalogue([test({ id: "t1", name: "Old assay", departmentId: "d-gone" })]);
    await renderBuilder();

    await waitFor(() => {
      expect(screen.getByText("Retired department")).toBeTruthy();
    });
    expect(screen.queryByText("No department")).toBeNull();
  });

  it("says which tubes the order will need, before it is placed", async () => {
    seedCatalogue([
      test({
        id: "t1",
        name: "Glucose",
        departmentId: "d-bio",
        sampleTypeId: "serum",
        containerId: "gold",
      }),
      test({ id: "t2", name: "Haemoglobin", departmentId: "d-haem", sampleTypeId: "edta" }),
    ]);

    await renderBuilder();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Glucose/ })).toBeTruthy();
    });

    // Nothing chosen: no plan, rather than a plan saying zero.
    expect(screen.queryByText(/specimen(s)? will be planned/)).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: /Glucose/ }));

    const plan = await screen.findByRole("region", { name: /specimen/i });
    expect(within(plan).getByText("1 specimen will be planned")).toBeTruthy();
    // Named from the catalogues, not from an id (acceptance 4).
    expect(within(plan).getByText("Serum (SER)")).toBeTruthy();
    expect(within(plan).getByText("Gold-top SST (SST)")).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: /Haemoglobin/ }));
    expect(within(plan).getByText("2 specimens will be planned")).toBeTruthy();
    // A tube whose tests name no container says so rather than showing an id.
    expect(within(plan).getByText("no container named")).toBeTruthy();
  });

  it("refuses to place an order whose test has no specimen type configured", async () => {
    seedCatalogue([
      test({ id: "t1", name: "CPK", departmentId: "d-bio" }),
      test({ id: "t2", name: "Glucose", departmentId: "d-bio", sampleTypeId: "serum" }),
    ]);

    await renderBuilder();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /CPK/ })).toBeTruthy();
    });

    await userEvent.click(screen.getByRole("button", { name: /CPK/ }));

    // Named, and said to be unorderable — not reported as needing no tube.
    const plan = await screen.findByRole("region", { name: /specimen/i });
    expect(within(plan).getByText("1 test cannot be ordered yet")).toBeTruthy();
    expect(within(plan).getByText(/No specimen type is configured for CPK/)).toBeTruthy();
    expect(within(plan).queryByText(/No specimen needed/)).toBeNull();

    // And the order cannot be submitted, so the refusal does not arrive
    // after the receptionist has committed in front of the patient.
    const place = screen.getByRole("button", { name: "Place order" });
    expect(place.hasAttribute("disabled")).toBe(true);
    expect(calls.filter((call) => call.startsWith("POST"))).toEqual([]);

    // A configured test alongside it does not rescue the order.
    await userEvent.click(screen.getByRole("button", { name: /Glucose/ }));
    expect(screen.getByRole("button", { name: "Place order" }).hasAttribute("disabled")).toBe(true);
    expect(within(plan).getByText("1 specimen will be planned")).toBeTruthy();
  });

  it("places an order once every test is configured", async () => {
    seedCatalogue([
      test({ id: "t1", name: "Glucose", departmentId: "d-bio", sampleTypeId: "serum" }),
      test({ id: "t2", name: "Consultation", departmentId: "d-bio", requiresSpecimen: false }),
    ]);

    await renderBuilder();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Glucose/ })).toBeTruthy();
    });

    await userEvent.click(screen.getByRole("button", { name: /Glucose/ }));
    // A declared specimen-free test is not an obstacle.
    await userEvent.click(screen.getByRole("button", { name: /Consultation/ }));

    const plan = await screen.findByRole("region", { name: /specimen/i });
    expect(within(plan).getByText(/No specimen needed: Consultation/)).toBeTruthy();
    expect(within(plan).queryByText(/cannot be ordered yet/)).toBeNull();
    expect(screen.getByRole("button", { name: "Place order" }).hasAttribute("disabled")).toBe(
      false,
    );
  });

  it("names which tests share a tube, and splits a type whose containers differ", async () => {
    answers.current["/api/v1/containers"] = [
      { id: "gold", name: "Gold-top SST", code: "SST" },
      { id: "lavender", name: "Lavender-top", code: "LAV" },
      { id: "citrate", name: "Blue-top", code: "BLUE" },
    ];
    answers.current["/api/v1/tests"] = [
      test({
        id: "t1",
        name: "Haemoglobin",
        departmentId: "d-haem",
        sampleTypeId: "edta",
        containerId: "lavender",
      }),
      test({
        id: "t2",
        name: "Platelet count",
        departmentId: "d-haem",
        sampleTypeId: "edta",
        containerId: "lavender",
      }),
      test({
        id: "t3",
        name: "Prothrombin Time",
        departmentId: "d-haem",
        sampleTypeId: "edta",
        containerId: "citrate",
      }),
    ];
    answers.current["/api/v1/packages"] = [];
    answers.current["/api/v1/departments"] = [{ id: "d-haem", name: "Haematology", code: "HAEM" }];
    answers.current["/api/v1/sample-types"] = [
      { id: "edta", name: "EDTA Whole Blood", code: "EDTA" },
    ];

    await renderBuilder();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Haemoglobin/ })).toBeTruthy();
    });

    await userEvent.click(screen.getByRole("button", { name: /Haemoglobin/ }));
    await userEvent.click(screen.getByRole("button", { name: /Platelet count/ }));

    const plan = await screen.findByRole("region", { name: /specimen/i });
    expect(within(plan).getByText("1 specimen will be planned")).toBeTruthy();
    // Which tests share it, named rather than counted.
    expect(within(plan).getByText("Shared by 2: Haemoglobin, Platelet count")).toBeTruthy();

    // Same specimen type, different container: a second tube, not a merge.
    await userEvent.click(screen.getByRole("button", { name: /Prothrombin Time/ }));
    expect(within(plan).getByText("2 specimens will be planned")).toBeTruthy();
    expect(within(plan).getByText("Blue-top (BLUE)")).toBeTruthy();
    expect(within(plan).getByText("Lavender-top (LAV)")).toBeTruthy();
  });

  it("counts a package's tests, from the package's own detail", async () => {
    seedCatalogue([]);
    answers.current["/api/v1/packages"] = [
      { id: "pk-1", name: "Health check", code: "HC", price: "900.00" },
    ];
    answers.current["/api/v1/packages/pk-1"] = {
      id: "pk-1",
      name: "Health check",
      code: "HC",
      price: "900.00",
      tests: [
        test({ id: "t1", name: "Glucose", sampleTypeId: "serum", containerId: "gold" }),
        test({ id: "t2", name: "Haemoglobin", sampleTypeId: "edta" }),
        test({ id: "t3", name: "Cholesterol", sampleTypeId: "serum" }),
      ],
    };

    await renderBuilder();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Health check/ })).toBeTruthy();
    });

    await userEvent.click(screen.getByRole("button", { name: /Health check/ }));

    // Two tubes for three tests: two of them share a specimen type
    // (acceptance 5).
    const plan = await screen.findByRole("region", { name: /specimen/i });
    await waitFor(() => {
      expect(within(plan).getByText("2 specimens will be planned")).toBeTruthy();
    });
    expect(calls.filter((call) => call === "GET /api/v1/packages/pk-1")).toHaveLength(1);
  });

  it("says it is still reading a package rather than under-counting the tubes", async () => {
    seedCatalogue([]);
    answers.current["/api/v1/packages"] = [
      { id: "pk-1", name: "Health check", code: "HC", price: "900.00" },
    ];
    answers.current["/api/v1/packages/pk-1"] = { id: "pk-1", tests: [] };

    let release = () => {};
    held.current = new Promise<void>((resolve) => {
      release = resolve;
    });

    await renderBuilder();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Health check/ })).toBeTruthy();
    });
    await userEvent.click(screen.getByRole("button", { name: /Health check/ }));

    const plan = await screen.findByRole("region", { name: /specimen/i });
    expect(within(plan).getByText(/Still reading the tests in Health check/)).toBeTruthy();

    release();
    await waitFor(() => {
      expect(within(plan).queryByText(/Still reading/)).toBeNull();
    });
  });
});
