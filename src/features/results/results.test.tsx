// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useCallback, useState } from "react";

import { useRowCursor } from "@/lib/use-row-cursor";
import { ROW_STATE_TONE, rowState } from "./types";
import type { Result, ResultStatus, SheetRow } from "./types";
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
vi.mock("@/lib/api-client", () => ({
  apiData: (path: string, options?: unknown) => {
    post(path, options);
    return Promise.resolve({});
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
