// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import MemberAccessPage from "@/app/(app)/settings/members/[membershipId]/access/page";
import MembersPage from "@/app/(app)/settings/members/page";
import type { Member } from "./types";

const member = (id: string, over: Partial<Member> = {}): Member => ({
  membershipId: id,
  userId: `u-${id}`,
  email: `${id}@lab.test`,
  name: `Person ${id}`,
  phone: null,
  status: "ACTIVE",
  accountStatus: "ACTIVE",
  isOwner: false,
  permissions: ["patient:read"],
  branches: [],
  createdAt: "2026-12-26T04:00:00.000Z",
  ...over,
});

const { api, permissions, push } = vi.hoisted(() => ({
  api: { one: null as unknown, rows: [] as unknown[], put: [] as unknown[] },
  permissions: new Set<string>(),
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ membershipId: "m-2" }),
  usePathname: () => "/settings/members",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push }),
}));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    can: (code: string) => permissions.has(code),
    user: { activeTenant: { membershipId: "me" } },
  }),
}));
vi.mock("@/features/master-data/use-catalogue-options", () => ({ useCatalogueOptions: () => [] }));
vi.mock("@/lib/use-toast", () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/lib/api-client", () => ({
  ApiError: class extends Error {},
  apiRequest: (path: string) =>
    Promise.resolve(
      path.startsWith("/api/v1/members/")
        ? { data: api.one }
        : { data: api.rows, meta: { page: 1, pageSize: 25, total: 3 } },
    ),
  apiData: (path: string, options?: { method?: string; body?: unknown }) => {
    if (options?.method === "PUT") {
      api.put.push({ path, body: options.body });
      return Promise.resolve({});
    }
    return Promise.resolve(
      path.endsWith("/permissions")
        ? {
            permissions: [
              { code: "patient:read", description: "View patient records" },
              { code: "patient:create", description: "Register patients" },
              { code: "order:read", description: "View test orders" },
            ],
          }
        : api.one,
    );
  },
}));

beforeEach(() => {
  api.one = member("m-2");
  api.rows = [member("m-1", { isOwner: true }), member("m-2", { permissions: [] }), member("me")];
  api.put = [];
  push.mockClear();
  permissions.clear();
  ["user:read", "user:manage"].forEach((code) => permissions.add(code));
});
afterEach(cleanup);

describe("the members list", () => {
  it("offers Configure on everybody but the owner and yourself", async () => {
    render(<MembersPage />);

    const links = await screen.findAllByRole("link", { name: /^Configure access for/ });
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/settings/members/m-2/access",
    ]);
    expect(screen.getByText("Account owner")).toBeTruthy();
    // Said by the icon, so not repeated beside it.
    expect(links[0]?.getAttribute("aria-label")).toContain("Access not configured");
    expect(screen.queryByText("Not configured")).toBeNull();
  });

  it("offers it to nobody without user:manage", async () => {
    permissions.delete("user:manage");
    render(<MembersPage />);

    expect(await screen.findByText("Account owner")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /^Configure/ })).toBeNull();
    expect(screen.getByText("Not configured")).toBeTruthy();
    // They may still look.
    expect(screen.getByRole("button", { name: "View Person m-2" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Edit/ })).toBeNull();
  });
});

describe("configuring a member's access", () => {
  it("saves the whole set, then returns to the list", async () => {
    render(<MemberAccessPage />);

    const save = await screen.findByRole("button", { name: "Save access" });
    expect(save.hasAttribute("disabled")).toBe(true);
    fireEvent.click(await screen.findByLabelText("View cases"));
    fireEvent.click(screen.getByRole("button", { name: "Select all: Patients and visits" }));
    expect(screen.getByText("2 changes not saved")).toBeTruthy();
    fireEvent.click(save);

    await waitFor(() => expect(push).toHaveBeenCalledWith("/settings/members"));
    const [sent] = api.put as { path: string; body: { permissions: string[] } }[];
    expect(sent?.path).toBe("/api/v1/members/m-2/permissions");
    expect([...(sent?.body.permissions ?? [])].sort()).toEqual([
      "order:read",
      "patient:create",
      "patient:read",
    ]);
  });

  it("undoes what was ticked", async () => {
    render(<MemberAccessPage />);

    fireEvent.click(await screen.findByLabelText("View cases"));
    fireEvent.click(screen.getByRole("button", { name: "Undo changes" }));
    expect((screen.getByLabelText("View cases") as HTMLInputElement).checked).toBe(false);
  });

  it.each([
    ["the owner", member("m-2", { isOwner: true }), "The account owner can do everything"],
    ["yourself", member("me"), "You cannot change your own permissions"],
  ])("explains instead of offering controls for %s", async (_who, one, title) => {
    api.one = one;
    render(<MemberAccessPage />);

    expect(await screen.findByText(title)).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});
