"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";

import { apiData, refreshSession, setAccessToken, setUnauthenticatedHandler } from "./api-client";

/** A branch this session may act in (docs/MULTI_TENANCY.md §11). */
export interface AuthorizedBranch {
  id: string;
  name: string;
  code: string;
}

/** A role this membership holds, named for display only. */
export interface MembershipRole {
  id: string;
  name: string;
}

export interface ActiveTenant {
  tenantId: string;
  tenantCode: string;
  membershipId: string;
  authorizedBranchIds: string[];
  /**
   * The same branches, named.
   *
   * Never a list of the laboratory's branches — only of this membership's
   * grant, which is a smaller and different thing. It is for offering a
   * choice, not for authorising one: the server checks the branch on every
   * request regardless of what the client sends.
   */
  branches: AuthorizedBranch[];
  /**
   * This membership's roles, named and nothing else — no permission list per
   * role (docs/API.md §9). A membership can hold more than one.
   *
   * Display only, same as the name itself: every role but the seeded
   * administrator is tenant-defined with an arbitrary name, which is exactly
   * why nothing in the application branches on one
   * (docs/UI_IMPLEMENTATION_PLAN.md §O.2). What a caller may *do* is still
   * `permissions`, below.
   */
  roles: MembershipRole[];
  permissions: string[];
}

export interface CurrentUser {
  userId: string;
  email: string;
  /**
   * Their own name and telephone number.
   *
   * Absent from `/auth/me` until 2026-12-25 — the gap
   * `docs/UI_IMPLEMENTATION_PLAN.md` §O.1 recorded, which is why this
   * application rendered an email address wherever a name belonged. The
   * person changes both themselves through `PATCH /auth/me`; an
   * administrator changes a *member's* through `PATCH /members/:id`, and
   * those are different resources with different rules.
   */
  name: string;
  phone: string | null;
  activeTenant: ActiveTenant | null;
}

interface AuthState {
  user: CurrentUser | null;
  /** True until the initial session recovery finishes. */
  loading: boolean;
  /** `code` is the second step, for an account that uses one. */
  signIn: (email: string, password: string, code?: string) => Promise<void>;
  signOut: () => Promise<void>;
  /**
   * Whether the signed-in user holds a permission.
   *
   * For rendering only — hiding an action the server would refuse anyway.
   * It never authorises anything: the server re-checks every request
   * (docs/PRD.md §12).
   */
  can: (permission: string) => boolean;
  /**
   * Replace the session snapshot with one the server just answered with.
   *
   * `PATCH /auth/me` returns the same shape as `GET /auth/me`, so the screen
   * that changed a name hands the row back rather than making this provider
   * re-read it: a second `GET` would be a round trip to learn what the
   * response already said, and a window in which the rail still greets
   * somebody by their old name.
   */
  applyUser: (user: CurrentUser) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  const loadUser = useCallback(async () => {
    setUser(await apiData<CurrentUser>("/api/v1/auth/me"));
  }, []);

  // On first load the access token is gone — it only ever lived in memory —
  // so the session is recovered from the httpOnly refresh cookie.
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const recovered = await refreshSession();
      if (cancelled) return;

      if (recovered) {
        try {
          await loadUser();
        } catch {
          setUser(null);
        }
      }
      if (!cancelled) setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [loadUser]);

  // A refresh that fails mid-session means the session is genuinely over.
  useEffect(() => {
    setUnauthenticatedHandler(() => {
      setUser(null);
      router.replace("/login");
    });
    return () => setUnauthenticatedHandler(null);
  }, [router]);

  const signIn = useCallback(
    async (email: string, password: string, code?: string) => {
      const result = await apiData<{ accessToken: string }>("/api/v1/auth/login", {
        method: "POST",
        body: { email, password, ...(code === undefined ? {} : { code }) },
      });
      setAccessToken(result.accessToken);
      await loadUser();
    },
    [loadUser],
  );

  const signOut = useCallback(async () => {
    try {
      await apiData("/api/v1/auth/logout", { method: "POST" });
    } finally {
      setAccessToken(null);
      setUser(null);
      router.replace("/login");
    }
  }, [router]);

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      signIn,
      signOut,
      can: (permission) => user?.activeTenant?.permissions.includes(permission) ?? false,
      applyUser: setUser,
    }),
    [user, loading, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside <AuthProvider>");
  return context;
}
