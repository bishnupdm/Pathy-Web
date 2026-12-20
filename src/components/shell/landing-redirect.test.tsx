// @vitest-environment jsdom

import { useEffect, useReducer } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/**
 * The two screens that act on `landingPath` — docs/UI_UX.md §4.2.
 *
 * `landing.test.ts` pins *where* a given permission set should start. This
 * pins that the two places which send somebody there actually do, and the
 * three ways that used to go wrong:
 *
 * 1. `/login` sent everybody to `/patients`.
 * 2. `/dashboard` sent everybody without `dashboard:read` to `/patients`,
 *    which for a technician or a collector is a screen they open to look
 *    somebody up, and for a role without `patient:read` is a refusal.
 * 3. A destination decided *during* a submission reads the permissions of
 *    the session that is ending — which are none.
 */

/** The session under test, and a way to change it mid-render. */
interface Session {
  user: { userId: string; email: string; activeTenant: unknown } | null;
  loading: boolean;
  permissions: readonly string[];
}

const signedOut: Session = { user: null, loading: false, permissions: [] };

const store = { current: signedOut };
const listeners = new Set<() => void>();

function setSession(next: Session) {
  store.current = next;
  for (const notify of listeners) notify();
}

function signedInAs(permissions: readonly string[]): Session {
  return {
    user: { userId: "u1", email: "r.nair@example.test", activeTenant: { tenantCode: "LAB" } },
    loading: false,
    permissions,
  };
}

/**
 * A stand-in for `AuthProvider` that re-renders on a session change.
 *
 * The mocked `useAuth` has to be a real hook rather than a plain object, or
 * nothing re-renders when `signIn` resolves — and the third property above
 * is precisely about what the component sees *after* that.
 */
function useFakeAuth() {
  const [, force] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    listeners.add(force);
    return () => {
      listeners.delete(force);
    };
  }, [force]);

  return {
    user: store.current.user,
    loading: store.current.loading,
    can: (permission: string) => store.current.permissions.includes(permission),
    signIn,
    signOut: vi.fn(),
  };
}

/** Signing in replaces the whole session, exactly as the real one does. */
const signIn = vi.fn(async () => {
  await Promise.resolve();
  setSession(signedInAs(["masterdata:read", "result:read", "result:enter", "sample:read"]));
});

vi.mock("@/lib/auth-context", () => ({ useAuth: () => useFakeAuth() }));

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));

/** Every dashboard request, so "it did not even ask" is assertable. */
const requested: string[] = [];

vi.mock("@/lib/api-client", () => ({
  apiData: (path: string) => {
    requested.push(path);
    return Promise.resolve({ branchIds: ["b-1"] });
  },
  apiRequest: (path: string) => {
    requested.push(path);
    return Promise.resolve({ data: [] });
  },
  ApiError: class extends Error {},
}));

vi.mock("@/lib/branch-context", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/branch-context")>();
  return { ...actual, useBranch: () => ({ branchId: "" }) };
});

afterEach(() => {
  cleanup();
  listeners.clear();
  store.current = signedOut;
  requested.length = 0;
  replace.mockReset();
  signIn.mockClear();
});

describe("/login", () => {
  async function renderLogin() {
    const { default: LoginPage } = await import("@/app/login/page");
    return render(<LoginPage />);
  }

  it("sends a recovered session to the screen its permissions describe", async () => {
    store.current = signedInAs(["sample:read", "sample:collect", "patient:read"]);
    await renderLogin();

    // Would be `tabHref("collection")`, but `/operations` is pulled from the
    // rail for now (HIDDEN_PAGES.md) — `landingPath` falls through to the
    // next screen this grant actually opens.
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith("/patients");
    });
  });

  it("sends somebody who may read the dashboard to the dashboard", async () => {
    store.current = signedInAs(["dashboard:read", "patient:read", "user:manage"]);
    await renderLogin();

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith("/dashboard");
    });
  });

  it("decides from the session that arrived, not the one that was ending", async () => {
    // The bug this guards: `can` captured in the submit handler belongs to
    // the signed-out session, so a destination chosen there is the fallback
    // for everybody. The technician below must reach a screen their own
    // permissions actually open.
    await renderLogin();

    await userEvent.type(screen.getByLabelText(/Email/), "t@example.test");
    await userEvent.type(screen.getByLabelText(/Password/), "correct horse");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    // Would be `tabHref("laboratory")`, but `/operations` is hidden for now
    // (HIDDEN_PAGES.md); this grant's `masterdata:read` is what is left.
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith("/master-data/tests");
    });
    expect(replace).not.toHaveBeenCalledWith("/patients");
  });

  it("sends a session with no screens to the dashboard, which explains", async () => {
    store.current = signedInAs([]);
    await renderLogin();

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith("/dashboard");
    });
  });
});

describe("/dashboard", () => {
  async function renderDashboard() {
    const { default: DashboardPage } = await import("@/app/(app)/dashboard/page");
    return render(<DashboardPage />);
  }

  it("keeps whoever may read it", async () => {
    store.current = signedInAs(["dashboard:read"]);
    await renderDashboard();

    await waitFor(() => {
      expect(requested).toContain("/api/v1/dashboard");
    });
    expect(replace).not.toHaveBeenCalled();
  });

  it("sends a collector on to the patient list now that collection is hidden", async () => {
    // Would be `tabHref("collection")`, but `/operations` is pulled from the
    // rail for now (HIDDEN_PAGES.md) — `patient:read` is what is left.
    store.current = signedInAs(["sample:read", "sample:collect", "patient:read"]);
    await renderDashboard();

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith("/patients");
    });
    // A figure it may not read is never requested.
    expect(requested).not.toContain("/api/v1/dashboard");
  });

  it("has nowhere to send a technician once the worklist is hidden and tells them so", async () => {
    // This grant has neither `patient:read` nor `masterdata:read`, and its
    // one operational screen — `tabHref("laboratory")` — is pulled from the
    // rail for now (HIDDEN_PAGES.md). `landingPath` returns `null`, and the
    // guard at `onward !== null` means this does not bounce anywhere.
    store.current = signedInAs(["result:read", "result:enter", "sample:read"]);
    await renderDashboard();

    expect(await screen.findByText("No screens available")).toBeDefined();
    expect(replace).not.toHaveBeenCalled();
  });

  it("does not send a caller without patient:read to the patient list", async () => {
    // The old fallback's worst case: a verifier-like grant with no
    // `patient:read` landed on a screen that refuses them.
    //
    // It now lands on the reporting register, which is the right answer
    // rather than a lucky one: `/report-register` is gated on `report:read`
    // — exactly what this grant holds — and it is a screen about the work
    // this person does. `tabHref("laboratory")`, which this persona prefers,
    // is still hidden (HIDDEN_PAGES.md), so the register is reached through
    // the ordinary fallback over every visible entry.
    //
    // What the assertion is really about is unchanged: never `/patients`.
    store.current = signedInAs(["result:read", "result:verify", "report:read"]);
    await renderDashboard();

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith("/report-register");
    });
    expect(replace).not.toHaveBeenCalledWith("/patients");
  });

  it("says so rather than redirecting when there is nowhere to send them", async () => {
    store.current = signedInAs([]);
    await renderDashboard();

    expect(await screen.findByText("No screens available")).toBeDefined();
    // Not even to itself: that is the loop.
    expect(replace).not.toHaveBeenCalled();
  });
});
