// @vitest-environment jsdom

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import RetiredReportIdentityRoute from "@/app/(app)/settings/report-identity/page";
import DocumentTemplatePage from "@/app/(app)/settings/document-templates/[document]/page";
import { DOCUMENT_TYPES } from "./types";
import { documentTypeOf, templateHref } from "./routes";
import { TemplateCards } from "./template-cards";
import { DocumentTemplatesWorkspace } from "./workspace";

/**
 * Three cards, and an editor behind each (docs/UI_IMPLEMENTATION_PLAN.md §BP).
 */

const { grants, answer, workspace, replace, redirect, address } = vi.hoisted(() => ({
  grants: new Set<string>(),
  answer: vi.fn(),
  workspace: vi.fn(),
  replace: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`redirected to ${to}`);
  }),
  address: { query: "" },
}));
const BRANCHES = [
  { id: "b1", name: "Main branch" },
  { id: "b2", name: "Station Road" },
];

vi.mock("next/navigation", () => ({
  redirect,
  usePathname: () => "/settings/document-templates/report",
  useRouter: () => ({ replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(address.query),
}));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    can: (code: string) => grants.has(code),
    user: { activeTenant: { branches: BRANCHES } },
  }),
}));
vi.mock("@/lib/api-client", () => ({
  apiData: vi.fn(),
  ApiError: class ApiError extends Error {},
}));
vi.mock("@/lib/use-api", () => ({ useApi: answer }));
vi.mock("./use-workspace", () => ({ useWorkspace: workspace }));
vi.mock("./sample-sheet", () => ({
  useSheetFit: () => 0.4,
  SampleSheet: ({ documentType }: { documentType: string }) => <h1>{`${documentType} drawn`}</h1>,
}));

const drawn = { data: { chrome: { page: { size: "A5" } }, document: {} }, loading: false };
const idle = {
  branding: null,
  template: null,
  preview: null,
  loading: true,
  refreshing: true,
  error: null,
  failed: false,
  dirty: false,
  saving: false,
  editTemplate: vi.fn(),
  editBranding: vi.fn(),
  discard: vi.fn(),
};

beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
  grants.add("tenant:read").add("tenant:manage");
  answer.mockReturnValue(drawn);
  workspace.mockReturnValue(idle);
  address.query = "";
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  grants.clear();
});

describe("the cards", () => {
  it("shows one for each document, each leading to its own editor", () => {
    render(<TemplateCards />);
    expect(
      screen.getAllByRole("link").map((card) => [card.ariaLabel, card.getAttribute("href")]),
    ).toEqual([
      ["Configure report", "/settings/document-templates/report"],
      ["Configure bill", "/settings/document-templates/bill"],
      ["Configure receipt", "/settings/document-templates/receipt"],
    ]);
  });

  it("says Configure under the picture as well, because a phone has no hover", () => {
    render(<TemplateCards />);
    const card = screen.getByRole("link", { name: "Configure bill" });
    const [onHover, always] = within(card).getAllByText("Configure");
    expect(onHover?.closest("[aria-hidden]")).not.toBeNull();
    expect(always?.closest("[aria-hidden]")).toBeNull();
  });

  it("draws each in the laboratory's own template, and reads none of it out", () => {
    render(<TemplateCards />);
    expect(answer.mock.calls.map(([path]) => path as string)).toEqual(
      DOCUMENT_TYPES.map((type) => `/api/v1/document-templates/${type}/preview`),
    );
    expect(screen.getByText("RECEIPT drawn")).toBeTruthy();
    expect(screen.getAllByRole("heading").map((each) => each.textContent)).toEqual([
      "Document templates",
    ]);
  });

  it("still leads to the editor when a picture could not be drawn", () => {
    answer.mockReturnValue({ data: undefined, loading: false });
    render(<TemplateCards />);
    expect(screen.getAllByRole("link")).toHaveLength(3);
  });

  it("offers a look to somebody who may not change them", () => {
    grants.delete("tenant:manage");
    render(<TemplateCards />);
    expect(screen.getByRole("link", { name: "View report" })).toBeTruthy();
    expect(screen.queryByText("Configure")).toBeNull();
  });

  it("asks the server for nothing without the permission", () => {
    grants.clear();
    render(<TemplateCards />);
    expect(screen.getByText("No access to laboratory settings")).toBeTruthy();
    expect(answer).not.toHaveBeenCalled();
  });
});

describe("the addresses", () => {
  it("names each document in the words staff use, and back again", () => {
    for (const type of DOCUMENT_TYPES) {
      expect(documentTypeOf(templateHref(type).split("/").at(-1) ?? "")).toBe(type);
    }
    expect(templateHref("INVOICE", "b2")).toBe("/settings/document-templates/bill?branch=b2");
  });

  it("goes to the cards for anything else", async () => {
    await expect(
      DocumentTemplatePage({ params: Promise.resolve({ document: "INVOICE" }) }),
    ).rejects.toThrow("redirected to /settings/document-templates");
  });

  it("takes the retired report identity page to the report's editor", () => {
    expect(() => RetiredReportIdentityRoute()).toThrow(
      "redirected to /settings/document-templates/report",
    );
  });
});

describe("the editor", () => {
  it.each([
    ["REPORT", "Reports you already released change too. What they say does not."],
    ["INVOICE", "Bills you already made keep the design they have."],
    ["RECEIPT", "Receipts you already gave keep the design they have."],
  ] as const)("says what becomes of the ones given out already: %s", (type, words) => {
    render(<DocumentTemplatesWorkspace documentType={type} />);
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Document templates" }).getAttribute("href")).toBe(
      "/settings/document-templates",
    );
  });

  it("opens another document on the same branch, in place of this one", async () => {
    address.query = "branch=b2";
    render(<DocumentTemplatesWorkspace documentType="REPORT" />);
    expect(workspace).toHaveBeenLastCalledWith("REPORT", "b2");

    await userEvent.click(screen.getByRole("radio", { name: "Receipt" }));
    expect(replace).toHaveBeenCalledWith("/settings/document-templates/receipt?branch=b2");
  });

  it("asks first when something is not saved", async () => {
    workspace.mockReturnValue({ ...idle, dirty: true });
    render(<DocumentTemplatesWorkspace documentType="REPORT" />);
    await userEvent.click(screen.getByRole("radio", { name: "Bill" }));
    expect(replace).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(replace).toHaveBeenCalledWith("/settings/document-templates/bill");
  });

  it("shows the whole laboratory for a branch it does not know", () => {
    address.query = "branch=somebody-elses";
    render(<DocumentTemplatesWorkspace documentType="REPORT" />);
    expect(workspace).toHaveBeenLastCalledWith("REPORT", null);
  });
});
