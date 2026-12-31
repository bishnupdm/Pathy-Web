// @vitest-environment jsdom

import { useState } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-client";
import { ResultEntry } from "./result-entry";
import type { EntrySheet } from "./types";

const { apiData } = vi.hoisted(() => ({
  apiData: vi.fn<(path: string, options?: { body?: unknown }) => Promise<unknown>>(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/use-toast", () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ can: () => true }) }));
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

afterEach(() => {
  cleanup();
  apiData.mockReset();
});

const row = (id: string, name: string, value: string | null) => ({
  parameter: {
    id,
    name,
    code: id,
    dataType: "NUMERIC",
    unit: null,
    isCalculated: false,
    formula: null,
    displayOrder: 1,
  },
  options: [],
  result: value === null ? null : { id: `r-${id}`, value, status: "DRAFT", flag: null },
  referenceRange: null,
  previous: null,
  criticalAcknowledged: false,
  returnedReason: null,
});

const sheetWith = (sugar: string | null, urea: string | null) =>
  ({
    orderItem: {
      id: "line",
      orderId: "o",
      status: "PENDING",
      test: { id: "t", name: "Panel", code: "P", method: null },
      order: { id: "o", orderNumber: "2600001", status: "IN_PROGRESS", createdAt: "2026-12-26" },
    },
    sample: null,
    drawnAt: "2026-12-26T05:00:00Z",
    enterable: true,
    blockedReason: null,
    requiresVerification: false,
    rows: [row("s", "Sugar", sugar), row("u", "Urea", urea)],
  }) as unknown as EntrySheet;

function Sheet() {
  const [sheet, setSheet] = useState(sheetWith(null, null));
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

const boxes = () => screen.getAllByRole<HTMLInputElement>("textbox");

async function collide() {
  render(<Sheet />);
  await userEvent.type(boxes()[0] as HTMLElement, "6.5");
  apiData.mockRejectedValueOnce(
    new ApiError(409, {
      code: "CONFLICT",
      message: "Somebody else has changed Sugar to 7.2.",
      requestId: "r",
    }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
  await screen.findByText(/changed Sugar to 7.2/);
  // Nothing typed is lost while they decide.
  expect(boxes()[0]?.value).toBe("6.5");
  apiData.mockResolvedValueOnce(sheetWith("7.2", "30"));
}

describe("a sheet somebody else changed first", () => {
  it("shows the saved version when asked to", async () => {
    await collide();
    await userEvent.click(screen.getByRole("button", { name: "Show the saved version" }));
    await waitFor(() => expect(boxes().map((box) => box.value)).toEqual(["7.2", "30"]));
    expect(screen.queryByText("Not saved")).toBeNull();
  });

  it("keeps what was typed, and takes the rest from the saved version", async () => {
    await collide();
    await userEvent.click(screen.getByRole("button", { name: "Keep what I typed" }));
    await waitFor(() => expect(boxes().map((box) => box.value)).toEqual(["6.5", "30"]));

    // Saving now says it knows what it is replacing.
    apiData.mockResolvedValueOnce(sheetWith("6.5", "30"));
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(apiData.mock.lastCall?.[1]?.body).toEqual({
      values: [
        { testParameterId: "s", value: "6.5", was: "7.2" },
        { testParameterId: "u", value: "30", was: "30" },
      ],
    });
  });
});
