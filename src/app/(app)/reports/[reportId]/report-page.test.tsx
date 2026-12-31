// @vitest-environment jsdom

import { Suspense, act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { queryClient } from "@/lib/query-client";
import ReportPage from "./page";

/**
 * What the report screen asks for, and the one next step it offers — §BF.
 *
 * Neither shows when it breaks: a screen that fetches the whole live document
 * behind a version's PDF looks exactly like one that does not, only slower.
 */

vi.mock("next/navigation", () => ({
  usePathname: () => "/reports/r1",
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/lib/use-toast", () => ({ useToast: () => ({ success: vi.fn() }) }));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (code: string) => code !== refused }),
}));
vi.mock("@/features/case-context/case-context", () => ({ CaseContext: () => null }));

const { printed, shown } = vi.hoisted(() => ({
  printed: vi.fn(() => Promise.resolve()),
  shown: vi.fn(),
}));
vi.mock("@/lib/print-pdf", () => ({ printBlob: printed }));
vi.mock("@/lib/open-pdf", () => ({ showPdf: shown }));

const PDF = "/api/v1/reports/r1/versions/v1/pdf";
const asked: string[] = [];
let status = "RELEASED";
let refused = "";
/** When the copy was made, and whether a result has been signed since. */
let made = "2026-12-20T11:00:00.000Z";
let outOfDate = false;
/** It is version 2, and there was one before it. */
let corrected = false;
/** What was sent, and the case's tests. */
let deliveries: unknown[] = [];
let items: unknown[] = [];

const line = (status: string, name = "Fasting Blood Sugar") => ({
  id: `i-${name}`,
  testId: `t-${name}`,
  packageId: null,
  status,
  test: { id: `t-${name}`, name, code: "FBS", resultType: "QUANTITATIVE" },
});

const EARLIER = { id: "v0", reportId: "r1", versionNumber: 1, releaseReason: null };

function detail() {
  const releasedAt = status === "RELEASED" ? "2026-12-20T12:00:00.000Z" : null;
  return {
    report: {
      id: "r1",
      reportNumber: "R2600006",
      orderId: "o1",
      patientId: "p1",
      status,
      currentVersionId: "v1",
      currentVersionNumber: corrected ? 2 : 1,
      releasedAt,
      patient: { id: "p1", patientCode: "P10007", firstName: "Diya", lastName: null },
    },
    versions: [
      {
        id: "v1",
        reportId: "r1",
        versionNumber: corrected ? 2 : 1,
        generatedAt: made,
        releasedAt,
        releaseReason: null,
      },
      ...(corrected ? [{ ...EARLIER, generatedAt: made, releasedAt }] : []),
    ],
    outOfDate,
  };
}

vi.mock("@/lib/api-client", () => ({
  ApiError: class extends Error {},
  apiBlob: (path: string) => {
    asked.push(path);
    return Promise.resolve(new Blob());
  },
  apiData: (path: string) => {
    asked.push(path);
    if (path !== "/api/v1/orders/o1/report") return Promise.resolve({});
    made = "2026-12-20T11:30:00.000Z";
    outOfDate = false;
    return Promise.resolve(detail());
  },
  apiRequest: (path: string) => {
    asked.push(path);
    if (path === "/api/v1/reports/r1") return Promise.resolve({ data: detail() });
    if (path === "/api/v1/orders/o1") return Promise.resolve({ data: { id: "o1", items } });
    if (path.endsWith("/deliveries")) return Promise.resolve({ data: deliveries });
    if (path.endsWith("/preview")) return new Promise(() => undefined);
    return Promise.resolve({ data: [] });
  },
}));

async function open() {
  const params = Promise.resolve({ reportId: "r1" });
  await act(async () => {
    render(
      <Suspense>
        <ReportPage params={params} />
      </Suspense>,
    );
    await params;
  });
  await screen.findByRole("heading", { level: 1 });
}

const more = () => fireEvent.click(screen.getByRole("button", { name: "More actions" }));

beforeEach(() => {
  printed.mockClear();
  shown.mockClear();
  asked.length = 0;
  status = "RELEASED";
  refused = "";
  made = "2026-12-20T11:00:00.000Z";
  outOfDate = false;
  corrected = false;
  deliveries = [];
  items = [];
  window.history.replaceState(null, "", "/reports/r1");
  URL.createObjectURL = () => "blob:stored";
  URL.revokeObjectURL = () => undefined;
});

afterEach(() => {
  cleanup();
  queryClient.clear();
});

describe("the report screen", () => {
  it("shows a version without asking for the live document", async () => {
    await open();
    await waitFor(() => {
      expect(asked).toContain(PDF);
    });
    expect(asked.some((path) => path.endsWith("/report/preview"))).toBe(false);
  });

  it("lists the versions of one that was corrected, and leads back to the current one", async () => {
    corrected = true;
    await open();
    const first = PDF.replace("versions/v1", "versions/v0");
    await waitFor(() => expect(asked).toContain(PDF));
    expect(asked).not.toContain(first);

    more();
    expect(screen.getAllByRole("menuitemradio").map((one) => one.textContent)).toEqual([
      "Version 2 (current)",
      "Version 1",
    ]);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Version 1" }));
    await waitFor(() => expect(asked).toContain(first));
    fireEvent.click(await screen.findByRole("button", { name: "Show current report" }));
    expect(screen.queryByText(/an earlier one/)).toBeNull();
  });

  it("opens a version from the history", async () => {
    window.history.replaceState(null, "", "/reports/r1?tab=history");
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "View version 1" }));
    await waitFor(() => expect(asked).toContain(PDF));
  });

  it("has no list of versions where there is nothing to choose", async () => {
    items = [line("COMPLETED")];
    await open();
    await waitFor(() => expect(asked).toContain(PDF));
    more();
    expect(screen.queryByRole("menuitemradio")).toBeNull();
    expect(screen.queryByText(/Not on this report yet/)).toBeNull();
  });

  it("offers a preview while tests of the case are not on it yet", async () => {
    status = "GENERATED";
    items = [line("COMPLETED"), line("PENDING", "Urine Culture")];
    await open();
    expect(
      (await screen.findByText(/Not on this report yet/)).parentElement?.textContent,
    ).toContain("Urine Culture");
    more();
    expect(screen.getAllByRole("menuitemradio").map((one) => one.textContent)).toEqual([
      "Version 1",
      "Preview of current results",
    ]);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Preview of current results" }));
    await waitFor(() => {
      expect(asked.some((path) => path.endsWith("/report/preview"))).toBe(true);
    });
  });

  it("tucks the results away once they are all in, and not before", async () => {
    items = [line("COMPLETED")];
    await open();
    more();
    expect(await screen.findByRole("menuitem", { name: "View results" })).toBeDefined();
    expect(screen.getAllByRole("menuitem").map((one) => one.textContent)).toEqual([
      "View results",
      "Open PDF",
      "Amend report",
    ]);
    cleanup();
    queryClient.clear();

    items = [line("PENDING")];
    await open();
    expect(await screen.findByRole("link", { name: /Enter results/ })).toBeDefined();
  });

  it("says that it was sent, and nothing while it was not", async () => {
    await open();
    await waitFor(() => expect(asked).toContain("/api/v1/reports/r1/deliveries"));
    expect(screen.queryByText(/sent/i)).toBeNull();
    cleanup();
    queryClient.clear();

    deliveries = [
      { id: "d1", reportVersionId: "v1", channel: "WHATSAPP", status: "SENT", sentAt: made },
    ];
    await open();
    expect(await screen.findByText("Sent by WhatsApp")).toBeDefined();
    // Said once.
    expect(screen.queryByText("Released")).toBeNull();
    cleanup();
    queryClient.clear();

    // A second try that failed is work, though the first one worked.
    const one = { reportVersionId: "v1", channel: "WHATSAPP" };
    deliveries = [
      { ...one, id: "d1", status: "SENT", createdAt: "2026-12-20T12:10:00.000Z" },
      { ...one, id: "d2", status: "FAILED", createdAt: "2026-12-20T12:20:00.000Z" },
    ];
    await open();
    expect(await screen.findByRole("button", { name: /failed/ })).toBeDefined();
  });

  it("leaves the PDF alone until the document is looked at", async () => {
    window.history.replaceState(null, "", "/reports/r1?tab=history");
    await open();
    await screen.findByText("This report has not been sent yet.");
    expect(asked.some((path) => path.startsWith(PDF))).toBe(false);
  });

  it("prints and opens the copy on screen without fetching it again", async () => {
    await open();
    const button = screen.getByRole("button", { name: "Print report" });
    await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
    const before = asked.length;
    fireEvent.click(button);
    await waitFor(() => expect(printed).toHaveBeenCalledOnce());
    more();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Open PDF" }));
    await waitFor(() => expect(shown).toHaveBeenCalledOnce());
    expect(asked).toHaveLength(before);
  });

  it("fetches it to print from the history, where nothing has been shown", async () => {
    window.history.replaceState(null, "", "/reports/r1?tab=history");
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Print report" }));
    await waitFor(() => expect(printed).toHaveBeenCalledOnce());
    expect(asked.filter((path) => path.startsWith(PDF))).toEqual([PDF]);
  });

  it("offers printing and sending once it is released, from the header", async () => {
    await open();
    expect(screen.getByRole("button", { name: "Print report" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Release report" })).toBeNull();
    expect(screen.getByRole("button", { name: "Send report" })).toBeDefined();
    expect(screen.getByRole("button", { name: "WhatsApp" })).toBeDefined();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Document",
      "History",
    ]);
  });

  it("offers release and not sending before that", async () => {
    status = "GENERATED";
    await open();
    expect(screen.getByRole("button", { name: "Release report" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Send report" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Print report" })).toBeNull();
    more();
    expect(screen.getByRole("menuitem", { name: "Print report" })).toBeDefined();
    expect(screen.queryByText("Results have changed since this copy was made")).toBeNull();
  });

  it("says when results have changed since, and shows the new copy once it is made", async () => {
    status = "GENERATED";
    outOfDate = true;
    await open();
    await waitFor(() => expect(asked).toContain(PDF));

    fireEvent.click(screen.getByRole("button", { name: "Update this copy" }));
    await waitFor(() =>
      expect(screen.queryByText("Results have changed since this copy was made")).toBeNull(),
    );
    // The same address, and another document behind it.
    await waitFor(() => expect(asked.filter((path) => path === PDF)).toHaveLength(2));
  });

  it("says it without the button to somebody who may not make one", async () => {
    status = "GENERATED";
    outOfDate = true;
    refused = "report:generate";
    await open();
    expect(screen.getByText("Results have changed since this copy was made")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Update this copy" })).toBeNull();
  });
});
