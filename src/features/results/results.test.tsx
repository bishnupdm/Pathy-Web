// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useCallback, useState } from "react";

import { useRowCursor } from "@/lib/use-row-cursor";
import { ROW_STATE_TONE, rowState } from "./types";
import type { Result, ResultStatus, SheetHeader, SheetRow } from "./types";
import type { Patient } from "@/features/patients/types";
import type { Sample } from "@/features/samples/types";
import { VerificationPanel } from "./verification-panel";

/**
 * The properties of the result screens that would regress silently.
 *
 * Not a rendering snapshot — a class changing is not a regression. These
 * are the three rules UI-8 must not break, and each of them is a
 * patient-safety rule rather than a visual one
 * (docs/UI_IMPLEMENTATION_PLAN.md UI-8, §F.14, §F.15):
 *
 * 1. A blank draft is a blank draft, never an error.
 * 2. No row is ever shown in a state the server did not report for it.
 * 3. Verification takes a deliberate confirmation, and `Enter` is not it.
 */

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), dismiss: vi.fn() };
vi.mock("@/lib/use-toast", () => ({ useToast: () => toast }));

const post = vi.fn();
/**
 * What a GET answers with, by path fragment.
 *
 * `BlockedNotice` reads the order's specimens, so the mock has to be able to
 * serve a real body rather than `{}`. A rejected answer is expressed as an
 * `Error`, which is how the component's own `catch` is exercised.
 */
const bodies = { current: {} as Record<string, unknown> };
vi.mock("@/lib/api-client", () => ({
  apiData: (path: string, options?: unknown) => {
    post(path, options);
    const key = Object.keys(bodies.current)
      .filter((candidate) => path.startsWith(candidate))
      .sort((a, b) => b.length - a.length)[0];
    const body = key === undefined ? {} : bodies.current[key];
    return body instanceof Error ? Promise.reject(body) : Promise.resolve(body);
  },
  apiRequest: () => Promise.resolve({ data: [] }),
  ApiError: class extends Error {},
}));

const permissions = { current: ["result:read", "result:enter", "result:verify"] };
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    can: (permission: string) => permissions.current.includes(permission),
  }),
}));

// jsdom has no layout engine, so `offsetParent` is null for everything and
// the dialog's tabbable filter would see an empty panel.
Object.defineProperty(HTMLElement.prototype, "offsetParent", {
  configurable: true,
  get() {
    return this.parentNode as HTMLElement | null;
  },
});

afterEach(() => {
  cleanup();
  bodies.current = {};
  post.mockReset();
  toast.success.mockReset();
  permissions.current = ["result:read", "result:enter", "result:verify"];
});

// ------------------------------------------------------------------ fixtures

function result(overrides: Partial<Result> = {}): Result {
  return {
    id: "r1",
    orderItemId: "oi1",
    testParameterId: "p1",
    sampleId: "s1",
    branchId: "b1",
    value: "13.2",
    unit: "g/dL",
    flag: null,
    status: "DRAFT",
    referenceRangeId: null,
    previousResultId: null,
    deltaPercent: null,
    enteredBy: "u1",
    verifiedBy: null,
    version: 1,
    createdAt: "2026-11-01T09:00:00.000Z",
    updatedAt: "2026-11-01T09:00:00.000Z",
    ...overrides,
  };
}

function row(overrides: Partial<SheetRow> = {}): SheetRow {
  return {
    parameter: {
      id: "p1",
      name: "Haemoglobin",
      code: "HB",
      dataType: "NUMERIC",
      unit: "g/dL",
      isCalculated: false,
      formula: null,
      displayOrder: 1,
    },
    options: [],
    result: result(),
    referenceRange: null,
    previous: null,
    criticalAcknowledged: false,
    returnedReason: null,
    ...overrides,
  };
}

// ------------------------------------------------------------------ rowState

describe("rowState", () => {
  it("reads a parameter with nothing stated as blank, not as an error", () => {
    // A calculated parameter whose inputs are incomplete: the ordinary
    // state of a partially reported panel (docs/UI_UX.md §11.5).
    const calculated = row({
      parameter: { ...row().parameter, isCalculated: true },
      result: result({ value: null }),
    });

    expect(rowState(calculated)).toBe("BLANK");
    expect(rowState(row({ result: null }))).toBe("BLANK");
    // Neutral, and in particular not the rejected tone the row would wear
    // if a blank draft were being presented as a problem.
    expect(ROW_STATE_TONE.BLANK).toBe("neutral");
  });

  it("reports a withdrawal while it stands, whatever the value says", () => {
    const sentBack = row({ returnedReason: "Repeat — haemolysed sample" });
    expect(rowState(sentBack)).toBe("RETURNED");

    // The server reports `returnedReason` only while the current version is
    // that withdrawal, so a re-stated value drops out of it by itself.
    expect(rowState(row({ returnedReason: null, result: result({ status: "SUBMITTED" }) }))).toBe(
      "SUBMITTED",
    );
  });

  it("never shows a row in a state the server did not report for it", () => {
    const statuses: ResultStatus[] = [
      "DRAFT",
      "SUBMITTED",
      "UNDER_VERIFICATION",
      "VERIFIED",
      "RELEASED",
    ];

    for (const status of statuses) {
      expect(rowState(row({ result: result({ status }) }))).toBe(status);
      // With no value there is nothing to be in that state — a verified
      // sheet must not make an unstated parameter look signed.
      expect(rowState(row({ result: result({ status, value: null }) }))).toBe("BLANK");
    }
  });
});

// ------------------------------------------------------------- useRowCursor

interface Line {
  id: string;
  label: string;
}

function CursorHarness({ lines, onOpen }: { lines: Line[]; onOpen: (line: Line) => void }) {
  const [rows, setRows] = useState(lines);
  const cursor = useRowCursor<Line>({
    rows,
    rowKey: useCallback((line: Line) => line.id, []),
    onOpen,
  });

  return (
    <div>
      <input aria-label="Search" />
      <ul>
        {rows.map((line) => (
          <li key={line.id} data-cursored={cursor.isCursor(line) ? "yes" : "no"}>
            <a href={`/lines/${line.id}`}>{line.label}</a>
          </li>
        ))}
      </ul>
      {/* Stands in for a page turn, which replaces the row array. */}
      <button type="button" onClick={() => setRows(lines.slice(1))}>
        Next page
      </button>
    </div>
  );
}

const LINES: Line[] = [
  { id: "a", label: "Haemoglobin" },
  { id: "b", label: "Urine culture" },
  { id: "c", label: "Biopsy" },
];

function cursored(): string | null {
  const marked = document.querySelector('[data-cursored="yes"]');
  return marked?.textContent ?? null;
}

describe("useRowCursor", () => {
  it("moves with j and k and opens with Enter", async () => {
    const onOpen = vi.fn();
    const user = userEvent.setup();
    render(<CursorHarness lines={LINES} onOpen={onOpen} />);

    expect(cursored()).toBeNull();

    await user.keyboard("j");
    expect(cursored()).toBe("Haemoglobin");

    await user.keyboard("jj");
    expect(cursored()).toBe("Biopsy");

    // Clamped at the ends rather than wrapping: a list of waiting work is
    // read top to bottom, and a cursor that jumped back to the first row
    // would look like it had moved nowhere.
    await user.keyboard("j");
    expect(cursored()).toBe("Biopsy");

    await user.keyboard("k");
    expect(cursored()).toBe("Urine culture");

    await user.keyboard("{Enter}");
    expect(onOpen).toHaveBeenCalledWith(LINES[1]);
  });

  it("leaves the keys alone while somebody is typing", async () => {
    const onOpen = vi.fn();
    const user = userEvent.setup();
    render(<CursorHarness lines={LINES} onOpen={onOpen} />);

    await user.keyboard("j");
    expect(cursored()).toBe("Haemoglobin");

    // A technician typing into the search box — or into the ⌘K palette —
    // means the letter, not the shortcut.
    const search = screen.getByLabelText("Search");
    await user.click(search);
    await user.keyboard("jjj");
    expect((search as HTMLInputElement).value).toBe("jjj");
    expect(cursored()).toBe("Haemoglobin");

    await user.keyboard("{Enter}");
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("gives Enter to a focused link rather than to the cursor", async () => {
    const onOpen = vi.fn();
    const user = userEvent.setup();
    render(<CursorHarness lines={LINES} onOpen={onOpen} />);

    await user.keyboard("j");
    screen.getByRole("link", { name: "Biopsy" }).focus();
    await user.keyboard("{Enter}");

    expect(onOpen).not.toHaveBeenCalled();
  });

  it("does nothing on Enter before anything is cursored", async () => {
    const onOpen = vi.fn();
    const user = userEvent.setup();
    render(<CursorHarness lines={LINES} onOpen={onOpen} />);

    await user.keyboard("{Enter}");
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("holds the cursor on a row, not on a position", async () => {
    const onOpen = vi.fn();
    const user = userEvent.setup();
    render(<CursorHarness lines={LINES} onOpen={onOpen} />);

    await user.keyboard("jj");
    expect(cursored()).toBe("Urine culture");

    // The page turns and the row array is replaced. An index would now
    // point at a different piece of work; the id does not.
    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(cursored()).toBe("Urine culture");

    // The click left focus on the button, and Enter belongs to a focused
    // button — as the test above pins. Take focus off it first.
    (document.activeElement as HTMLElement).blur();
    await user.keyboard("{Enter}");
    expect(onOpen).toHaveBeenCalledWith(LINES[1]);
  });
});

// -------------------------------------------------------- VerificationPanel

const WAITING = [
  { key: "p1", label: "Haemoglobin", summary: "13.2 g/dL", status: "SUBMITTED" as ResultStatus },
  { key: "p2", label: "Platelets", summary: "220000 /µL", status: "SUBMITTED" as ResultStatus },
];

describe("VerificationPanel", () => {
  it("confirms in a modal that names what is being signed", async () => {
    const user = userEvent.setup();
    render(
      <VerificationPanel
        orderItemId="oi1"
        resource="results"
        noun="parameter"
        waiting={WAITING}
        onChanged={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Verify results" }));

    // A modal — a decision — rather than the drawer this used to be, which
    // read as a form (docs/DESIGN.md §43, §94.3).
    const dialog = screen.getByRole("dialog", { name: "Confirm verification" });
    expect(dialog).toBeTruthy();
    // §35's own wording: the count, not "are you sure".
    expect(dialog.textContent).toContain("You are verifying 2 parameters.");
    expect(dialog.textContent).toContain("Haemoglobin — 13.2 g/dL");
    expect(dialog.textContent).toContain("Platelets — 220000 /µL");
  });

  it("does not verify on a stray Enter", async () => {
    const user = userEvent.setup();
    render(
      <VerificationPanel
        orderItemId="oi1"
        resource="results"
        noun="parameter"
        waiting={WAITING}
        onChanged={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Verify results" }));

    // Focus opens on Cancel, so somebody who has hit Enter twice too fast
    // dismisses the dialog instead of signing two results.
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));

    await user.keyboard("{Enter}");
    expect(post).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("requires a reason before a result can be sent back", async () => {
    const user = userEvent.setup();
    render(
      <VerificationPanel
        orderItemId="oi1"
        resource="results"
        noun="parameter"
        waiting={WAITING}
        onChanged={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Send back" }));

    const dialog = screen.getByRole("alertdialog", { name: "Send back to the technician" });
    const confirm = within(dialog).getByRole("button", { name: "Send back" });
    expect(confirm.hasAttribute("disabled")).toBe(true);

    await user.type(within(dialog).getByLabelText(/Reason/), "Repeat — haemolysed sample");
    await user.click(within(dialog).getByRole("button", { name: "Send back" }));

    expect(post).toHaveBeenCalledWith("/api/v1/order-items/oi1/results/reject", {
      method: "POST",
      body: { reason: "Repeat — haemolysed sample" },
    });
  });

  it("stays out of the way of somebody who cannot verify", () => {
    permissions.current = ["result:read", "result:enter"];
    render(
      <VerificationPanel
        orderItemId="oi1"
        resource="results"
        noun="parameter"
        waiting={WAITING}
        onChanged={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: "Verify results" })).toBeNull();
  });
});

// ------------------------------------------------------- BlockedNotice

/**
 * Why a sheet is closed, and what has to happen before it opens —
 * §R.2 A-4 (UI-16 task 3).
 *
 * The rules:
 *
 * 1. The server's own sentence is always rendered, verbatim. It is the
 *    sentence `assertEnterable` refuses the write with, so the screen and
 *    the 409 cannot say different things.
 * 2. A rejected specimen is stated in the business-status palette. The
 *    feedback palette reads as a software fault, and the response to a
 *    software fault is to try again rather than to draw another tube.
 * 3. It names the tube, and whose move it is.
 * 4. Without `sample:read` it still says why the screen is closed.
 */
describe("BlockedNotice", () => {
  async function notice(
    blockedReason: string | null,
    over: Partial<SheetHeader["orderItem"]> = {},
  ) {
    const { BlockedNotice } = await import("./blocked-notice");
    const sheet: SheetHeader = {
      orderItem: {
        id: "oi-1",
        orderId: "o-1",
        status: "PENDING",
        test: { id: "t-1", name: "Serum sodium", code: "NA", method: null },
        order: {
          id: "o-1",
          orderNumber: "ORD-2026-00982",
          status: "IN_PROGRESS",
          priority: "ROUTINE",
          createdAt: "2026-12-01T08:30:00.000Z",
        },
        ...over,
      },
      sample: null,
      drawnAt: "2026-12-01T09:00:00.000Z",
      enterable: blockedReason === null,
      blockedReason,
      requiresVerification: false,
    };

    render(<BlockedNotice sheet={sheet} />);
  }

  /** A tube carrying `oi-1`, as `GET /orders/:id/samples` returns it. */
  const tube = (over: Partial<Sample>): Sample => ({
    id: "s-1",
    barcode: "SMP-00041",
    branchId: "b-1",
    orderId: "o-1",
    sampleTypeId: "st-1",
    containerId: null,
    status: "PENDING",
    collectedAt: null,
    receivedAt: null,
    rejectedAt: null,
    rejectionReason: null,
    replacesSampleId: null,
    version: 1,
    createdAt: "2026-12-01T09:00:00.000Z",
    items: [{ id: "si-1", orderItemId: "oi-1", orderItem: null }],
    ...over,
  });

  it("says nothing at all while the sheet is open for entry", async () => {
    await notice(null);
    expect(screen.queryByRole("status")).toBeNull();
    // And asks for nothing: there is no situation to elaborate on.
    expect(post.mock.calls).toEqual([]);
  });

  it("keeps the server's sentence verbatim", async () => {
    const reason =
      "The specimen has not reached the laboratory yet. Results can be entered once it has been received.";
    await notice(reason);
    expect(screen.getByText(new RegExp(reason.slice(0, 40)))).toBeTruthy();
  });

  it("names the rejected tube and asks for a recollection", async () => {
    permissions.current = ["result:read", "result:enter", "sample:read"];
    bodies.current = {
      "/api/v1/orders/o-1/samples": [
        tube({
          status: "REJECTED",
          rejectionReason: "Haemolysed",
          rejectedAt: "2026-12-01T10:00:00.000Z",
        }),
      ],
    };

    await notice("The specimen for this test was rejected.");

    const link = await screen.findByRole("link", { name: "SMP-00041" });
    expect(link.getAttribute("href")).toBe("/samples/s-1");
    expect(screen.getByText(/no replacement has been drawn yet/)).toBeTruthy();
    // Whose move it is — the gap A-4 names is refusing without saying.
    expect(screen.getByText(/Somebody has to draw one/)).toBeTruthy();
  });

  it("states a rejection in the business-status palette, never the feedback one", async () => {
    permissions.current = ["result:read", "result:enter", "sample:read"];
    bodies.current = {
      "/api/v1/orders/o-1/samples": [tube({ status: "REJECTED", rejectionReason: "Clotted" })],
    };

    await notice("The specimen for this test was rejected.");
    await screen.findByRole("link", { name: "SMP-00041" });

    const block = screen.getByRole("status");
    expect(block.className).toContain("bg-status-rejected-bg");
    expect(block.className).not.toContain("bg-error-soft");
    expect(block.className).not.toContain("bg-info-soft");
  });

  it("says the replacement is on its way rather than asking for another", async () => {
    permissions.current = ["result:read", "result:enter", "sample:read"];
    bodies.current = {
      "/api/v1/orders/o-1/samples": [
        tube({ id: "s-1", status: "REJECTED", rejectionReason: "Haemolysed" }),
        tube({ id: "s-2", barcode: "SMP-00042", status: "COLLECTED", replacesSampleId: "s-1" }),
      ],
    };

    await notice("The specimen has not reached the laboratory yet.");

    await screen.findByText(/has been redrawn as/);
    // The useful half: nobody has to do anything, so it does not ask.
    expect(screen.queryByText(/Somebody has to draw one/)).toBeNull();
    expect(screen.getByRole("link", { name: "SMP-00042" })).toBeTruthy();
    expect(screen.getByText(/once that tube has been received/)).toBeTruthy();
  });

  it("promises nothing about a withdrawn order", async () => {
    bodies.current = {
      "/api/v1/orders/o-1/samples": [tube({ status: "REJECTED", rejectionReason: "Haemolysed" })],
    };

    await notice("This order has been cancelled, so its tests are no longer to be reported.", {
      order: {
        id: "o-1",
        orderNumber: "ORD-2026-00982",
        status: "CANCELLED",
        priority: "ROUTINE",
        createdAt: "2026-12-01T08:30:00.000Z",
      },
    });

    expect(screen.getByText(/no longer to be reported/)).toBeTruthy();
    // "Draw a replacement" on an order nobody will work is a false errand.
    expect(screen.queryByText(/Somebody has to draw one/)).toBeNull();
    expect(screen.getByRole("status").className).toContain("bg-status-cancelled-bg");
  });

  it("still says why the screen is closed without sample:read", async () => {
    permissions.current = ["result:read", "result:enter"];
    bodies.current = {
      "/api/v1/orders/o-1/samples": [tube({ status: "REJECTED", rejectionReason: "Haemolysed" })],
    };

    await notice("The specimen for this test was rejected.");

    expect(screen.getByText(/The specimen for this test was rejected/)).toBeTruthy();
    // Never requested and then hidden — the grant is AND-ed, so it is not asked for.
    expect(post.mock.calls.filter((call) => String(call[0]).includes("/samples"))).toEqual([]);
  });

  it("falls back to the server's sentence when the specimens cannot be read", async () => {
    bodies.current = { "/api/v1/orders/o-1/samples": new Error("boom") };

    await notice("The specimen for this test was rejected.");

    expect(screen.getByText(/The specimen for this test was rejected/)).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

// ------------------------------------------------------------ SheetContext

/**
 * The context rail beside a result sheet.
 *
 * Three properties, and each of them is a clinical statement rather than a
 * layout one (docs/UI_IMPLEMENTATION_PLAN.md §Z):
 *
 * 1. The age is the one the reference range was resolved for — the age on
 *    the **draw date**, not the age today.
 * 2. A date of birth derived from a stated age is marked as such, because
 *    the band that interpreted the result was chosen from it either way.
 * 3. "Self" and "unknown" are different answers to who referred the
 *    patient, and the rail does not collapse them into one.
 */
describe("SheetContext", () => {
  function header(
    over: Partial<SheetHeader> = {},
    patient: Partial<Patient> = {},
    order: Partial<SheetHeader["orderItem"]["order"]> = {},
  ): SheetHeader {
    return {
      orderItem: {
        id: "oi-1",
        orderId: "o-1",
        status: "PENDING",
        test: { id: "t-1", name: "Haemoglobin", code: "HB", method: null },
        order: {
          id: "o-1",
          orderNumber: "ORD-2026-00982",
          status: "IN_PROGRESS",
          priority: "ROUTINE",
          createdAt: "2026-12-01T08:30:00.000Z",
          patient: {
            id: "p-1",
            patientCode: "PAT-00017",
            firstName: "Asha",
            lastName: "Rao",
            dateOfBirth: "2026-06-01",
            dobIsEstimated: false,
            gender: "FEMALE",
            phone: null,
            email: null,
            address: null,
            bloodGroup: null,
            version: 1,
            createdAt: "2026-06-02T00:00:00.000Z",
            ...patient,
          },
          ...order,
        },
      },
      sample: null,
      drawnAt: "2026-12-01T09:00:00.000Z",
      enterable: true,
      blockedReason: null,
      requiresVerification: false,
      ...over,
    };
  }

  /**
   * The open rail.
   *
   * `SheetContextPanel` rather than `SheetContext`: the exported wrapper
   * portals itself into the shell's right-panel slot and reads a remembered
   * preference, and neither is what these assertions are about.
   */
  async function rail(sheet: SheetHeader, referenceRanges = false, collapsed = false) {
    const { SheetContextPanel } = await import("./sheet-context");
    render(
      <SheetContextPanel
        sheet={sheet}
        referenceRanges={referenceRanges}
        collapsed={collapsed}
        onToggleCollapsed={vi.fn()}
      />,
    );
    return screen.getByRole("complementary", { name: "About this result" });
  }

  it("states the age the reference range was resolved for, not today's", async () => {
    // Born 1 June 2026, drawn 1 December 2026: six months old then. Today
    // is later than the draw date in every run of this suite, so an age
    // computed from `new Date()` could only be larger.
    const panel = await rail(header());

    expect(within(panel).getByText("6 m / Female")).toBeTruthy();
    // And in particular not years, which is what a whole-year age would
    // report a six-month-old as.
    expect(panel.textContent).not.toContain("0 y");
  });

  it("marks a date of birth that was derived from a stated age", async () => {
    const panel = await rail(header({}, { dobIsEstimated: true }));

    expect(within(panel).getByText("Date of birth (estimated)")).toBeTruthy();
    expect(panel.textContent).toContain("The age was stated");
  });

  it("separates a self-referred patient from one whose visit was not read", async () => {
    const referred = await rail(
      header(
        {},
        {},
        { visit: { id: "v-1", visitNumber: "VIS-1", doctor: { id: "d-1", name: "Dr Mehta" } } },
      ),
    );
    expect(within(referred).getByText("Dr Mehta")).toBeTruthy();

    cleanup();

    // A visit carrying no doctor is a walk-in: "Self" is the answer, not a
    // missing value.
    const walkIn = await rail(
      header({}, {}, { visit: { id: "v-1", visitNumber: "VIS-1", doctor: null } }),
    );
    expect(within(walkIn).getByText("Self")).toBeTruthy();

    cleanup();

    // No visit on the response at all — an older server. The rail does not
    // claim the patient referred themselves.
    const unknown = await rail(header());
    expect(within(unknown).queryByText("Self")).toBeNull();
  });

  it("states when ranges were resolved only where values are read against them", async () => {
    const quantitative = await rail(header(), true);
    expect(within(quantitative).getByText("Reference ranges")).toBeTruthy();
    expect(quantitative.textContent).toContain("when the test was registered");

    cleanup();

    // A culture and a narrative are not interpreted against a band, so the
    // rail says nothing about one.
    const culture = await rail(header());
    expect(within(culture).queryByText("Reference ranges")).toBeNull();
  });

  it("keeps every section named while it is minimised", async () => {
    const toggle = vi.fn();
    const { SheetContextPanel } = await import("./sheet-context");
    const user = userEvent.setup();

    render(<SheetContextPanel sheet={header()} collapsed onToggleCollapsed={toggle} />);

    const strip = screen.getByRole("complementary", { name: "About this result" });

    // Minimised is not gone: the strip still says what the rail holds, so
    // nothing here is reachable only by remembering it is there.
    for (const label of ["patient", "registration", "specimen"]) {
      expect(within(strip).getByRole("button", { name: `Show ${label} details` })).toBeTruthy();
    }

    // And the facts themselves are not in the DOM twice — a minimised rail
    // that still rendered its values would be a second copy of them.
    expect(strip.textContent).not.toContain("Asha Rao");

    await user.click(within(strip).getByRole("button", { name: "Show details" }));
    expect(toggle).toHaveBeenCalled();
  });
});
