// @vitest-environment jsdom

import { useState } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-client";
import { CriticalCallForm } from "./critical-call-form";
import { ResultEntry } from "./result-entry";
import type { EntrySheet, SheetRow } from "./types";
import { AmendForm } from "./verification-panel";

const { apiData, toast, permissions } = vi.hoisted(() => ({
  apiData: vi.fn<(path: string, options?: { body?: unknown }) => Promise<unknown>>(),
  toast: { success: vi.fn(), error: vi.fn() },
  permissions: { current: ["result:enter", "result:submit"] },
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/use-toast", () => ({ useToast: () => toast }));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (code: string) => permissions.current.includes(code) }),
}));
vi.mock("@/lib/api-client", () => ({
  apiData,
  ApiError: class extends Error {
    constructor(
      readonly status: number,
      readonly body: { message: string },
    ) {
      super(body.message);
    }
  },
}));

// jsdom has no layout, and the dialog looks for what can be reached with Tab.
Object.defineProperty(HTMLElement.prototype, "offsetParent", {
  configurable: true,
  get() {
    return this.parentNode as HTMLElement | null;
  },
});

afterEach(() => {
  cleanup();
  apiData.mockReset();
  toast.success.mockReset();
  permissions.current = ["result:enter", "result:submit"];
});

const range = (lowValue: string, highValue: string) => ({ id: lowValue, lowValue, highValue });

/** Haematocrit, in one unit or the other, beside a test that has no choice. */
const sheetIn = (
  unit: "%" | "L/L",
  hct: { value: string; status: string; unit: string; referenceRange?: unknown } | null = null,
  more: Partial<EntrySheet> = {},
) => {
  const row = (id: string, name: string, own: string, choices: string[]) => ({
    parameter: {
      id,
      name,
      code: id.toUpperCase(),
      dataType: "NUMERIC",
      unit: own,
      isCalculated: false,
      formula: null,
      displayOrder: 1,
    },
    unitChoices: choices,
    options: [],
    result: null as unknown,
    referenceRange: null as unknown,
    previous: null,
    criticalAcknowledged: false,
    returnedReason: null,
  });

  return {
    orderItem: {
      id: "line",
      orderId: "o",
      status: "PENDING",
      test: { id: "t", name: "CBC", code: "CBC", method: null },
      order: { id: "o", orderNumber: "2600001", status: "IN_PROGRESS", createdAt: "2026-12-26" },
    },
    sample: null,
    drawnAt: "2026-12-26T05:00:00Z",
    enterable: true,
    blockedReason: null,
    requiresVerification: false,
    rows: [
      {
        ...row("hct", "Haematocrit", unit, ["%", "L/L"]),
        referenceRange: unit === "%" ? range("40.0000", "50.0000") : range("0.4000", "0.5000"),
        result: hct && { id: "r", flag: null, deltaPercent: null, ...hct },
      },
      row("rbc", "RBC Count", "10^6/uL", []),
    ],
    ...more,
  } as unknown as EntrySheet;
};

function Sheet({ start }: { start: EntrySheet }) {
  const [sheet, setSheet] = useState(start);
  return (
    <ResultEntry
      sheet={sheet}
      onSaved={setSheet}
      onReleased={vi.fn()}
      onAcknowledge={vi.fn()}
      onAmend={vi.fn()}
    />
  );
}

const box = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Haematocrit result" });
const unit = () => screen.getByRole("combobox", { name: "Haematocrit unit" });

async function choose(name: string) {
  await userEvent.click(unit());
  await userEvent.click(screen.getByRole("option", { name }));
}

describe("the unit on the result sheet", () => {
  it("is a choice where there is one, and plain text everywhere else", () => {
    render(<Sheet start={sheetIn("%")} />);
    expect(unit().textContent).toContain("%");
    expect(screen.getAllByRole("combobox")).toHaveLength(1);
    expect(screen.getByRole("cell", { name: "10^6/uL" })).toBeTruthy();
  });

  it("asks first, then shows the range in the new unit", async () => {
    render(<Sheet start={sheetIn("%")} />);
    await choose("L/L");

    const dialog = screen.getByRole("dialog", {
      name: "Use L/L for Haematocrit from now on?",
    });
    expect(dialog.textContent).toMatch(/every patient/);
    expect(apiData).not.toHaveBeenCalled();
    expect(unit().textContent).toContain("%");

    apiData.mockResolvedValueOnce(sheetIn("L/L"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Use L/L" }));
    expect(apiData).toHaveBeenCalledWith("/api/v1/order-items/line/results/unit", {
      method: "POST",
      body: { parameter: "HCT", unit: "L/L" },
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("0.4 – 0.5")).toBeTruthy();
    expect(toast.success).toHaveBeenCalledWith("Haematocrit is now in L/L");
  });

  it("changes nothing when it is cancelled", async () => {
    render(<Sheet start={sheetIn("%")} />);
    await choose("L/L");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(apiData).not.toHaveBeenCalled();
    expect(unit().textContent).toContain("%");
  });

  it("says why when the server refuses, and stays open", async () => {
    render(<Sheet start={sheetIn("%")} />);
    await choose("L/L");
    apiData.mockRejectedValueOnce(
      new ApiError(403, { code: "FORBIDDEN", message: "Not allowed.", requestId: "r" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Use L/L" }));
    expect(await screen.findByText("Not allowed.")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("takes a saved number in the new unit, and saves what is typed with its unit", async () => {
    render(<Sheet start={sheetIn("%", { value: "45.0000", status: "DRAFT", unit: "%" })} />);
    expect(box().value).toBe("45");
    await choose("L/L");
    apiData.mockResolvedValueOnce(
      sheetIn("L/L", { value: "0.4500", status: "DRAFT", unit: "L/L" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Use L/L" }));
    await waitFor(() => expect(box().value).toBe("0.45"));
    expect(screen.queryByText(/Typed for/)).toBeNull();

    apiData.mockResolvedValueOnce(sheetIn("L/L"));
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(apiData.mock.lastCall?.[1]?.body).toEqual({
      values: [
        { testParameterId: "hct", value: "0.45", was: "0.4500", unit: "L/L" },
        { testParameterId: "rbc", value: null, was: null },
      ],
    });
  });

  it("keeps a number not saved yet as it was typed, and says to check it", async () => {
    render(<Sheet start={sheetIn("%")} />);
    await userEvent.type(box(), "45");
    await choose("L/L");
    apiData.mockResolvedValueOnce(sheetIn("L/L"));
    await userEvent.click(screen.getByRole("button", { name: "Use L/L" }));

    expect(await screen.findByText("Typed for %. Check that it is in L/L.")).toBeTruthy();
    expect(box().value).toBe("45");

    await userEvent.clear(box());
    await userEvent.type(box(), "0.45");
    expect(screen.queryByText(/Typed for/)).toBeNull();
  });

  it("says the same after somebody else changed the unit under the sheet", async () => {
    render(<Sheet start={sheetIn("%")} />);
    await userEvent.type(box(), "45");
    apiData.mockRejectedValueOnce(
      new ApiError(409, {
        code: "CONFLICT",
        message: "Haematocrit is now entered in L/L, not %. Nothing was saved.",
        requestId: "r",
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    apiData.mockResolvedValueOnce(sheetIn("L/L"));
    await userEvent.click(await screen.findByRole("button", { name: "Keep what I typed" }));
    expect(await screen.findByText("Typed for %. Check that it is in L/L.")).toBeTruthy();
  });

  it("is plain text for whoever may not enter results, and where entry is closed", () => {
    permissions.current = [];
    render(<Sheet start={sheetIn("%")} />);
    expect(screen.queryByRole("combobox")).toBeNull();
    cleanup();

    permissions.current = ["result:enter"];
    render(<Sheet start={sheetIn("%", null, { enterable: false })} />);
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  describe("a value stated before the change", () => {
    const stated = sheetIn("L/L", {
      value: "45.0000",
      status: "VERIFIED",
      unit: "%",
      referenceRange: range("40.0000", "50.0000"),
    });

    it("keeps its own unit and range on the sheet", () => {
      render(<Sheet start={stated} />);
      expect(screen.queryByRole("combobox")).toBeNull();
      expect(screen.getByRole("cell", { name: "%" })).toBeTruthy();
      expect(screen.getByText("40 – 50")).toBeTruthy();
    });

    it("is amended in the new unit, with the old one named beside it", async () => {
      render(<AmendForm sheet={stated} open onClose={vi.fn()} onAmended={vi.fn()} />);
      const input = screen.getByRole<HTMLInputElement>("textbox", {
        name: /^Haematocrit ?\(L\/L\)$/,
      });
      expect(input.placeholder).toBe("");
      expect(screen.getByText("Currently 45.0000 %. Leave blank to keep it.")).toBeTruthy();

      await userEvent.type(input, "0.5");
      await userEvent.type(screen.getByRole("textbox", { name: /Reason/ }), "Misread");
      apiData.mockResolvedValueOnce(stated);
      await userEvent.click(screen.getByRole("button", { name: "Amend results" }));
      expect(apiData.mock.lastCall?.[1]?.body).toEqual({
        reason: "Misread",
        values: [{ testParameterId: "hct", value: "0.5", unit: "L/L" }],
      });
    });

    it("is read out to the clinician in its own unit", () => {
      const [row] = stated.rows;
      render(<CriticalCallForm row={row as SheetRow} onClose={vi.fn()} onRecorded={vi.fn()} />);
      expect(screen.getByText(/Haematocrit 45.0000 %/)).toBeTruthy();
      expect(screen.getByText(/Reference 40 – 50 %/)).toBeTruthy();
    });
  });
});
