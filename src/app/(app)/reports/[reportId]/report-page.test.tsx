// @vitest-environment jsdom

import { Suspense, act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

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
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ can: () => true }) }));
vi.mock("@/features/case-context/case-context", () => ({ CaseContext: () => null }));

const asked: string[] = [];
let status = "RELEASED";

vi.mock("@/lib/api-client", () => ({
  ApiError: class extends Error {},
  apiBlob: (path: string) => {
    asked.push(path);
    return Promise.resolve(new Blob());
  },
  apiData: () => Promise.resolve({}),
  apiRequest: (path: string) => {
    asked.push(path);
    if (path === "/api/v1/reports/r1") {
      const releasedAt = status === "RELEASED" ? "2026-12-20T12:00:00.000Z" : null;
      return Promise.resolve({
        data: {
          report: {
            id: "r1",
            reportNumber: "R2600006",
            orderId: "o1",
            patientId: "p1",
            status,
            currentVersionId: "v1",
            currentVersionNumber: 1,
            releasedAt,
            patient: { id: "p1", patientCode: "P10007", firstName: "Diya", lastName: null },
          },
          versions: [
            {
              id: "v1",
              reportId: "r1",
              versionNumber: 1,
              generatedAt: "2026-12-20T11:00:00.000Z",
              releasedAt,
              releaseReason: null,
            },
          ],
        },
      });
    }
    if (path === "/api/v1/orders/o1") return Promise.resolve({ data: { id: "o1", items: [] } });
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

beforeEach(() => {
  asked.length = 0;
  status = "RELEASED";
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
      expect(asked).toContain("/api/v1/reports/r1/versions/v1/pdf");
    });
    expect(asked.some((path) => path.endsWith("/report/preview"))).toBe(false);
  });

  it("leaves the PDF alone until the document is looked at", async () => {
    window.history.replaceState(null, "", "/reports/r1?tab=history");
    await open();
    await screen.findByText("This report has not been sent yet.");
    expect(asked.some((path) => path.endsWith("/pdf"))).toBe(false);
  });

  it("offers sending once it is released, from the header", async () => {
    await open();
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
  });
});
