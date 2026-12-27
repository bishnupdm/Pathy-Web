"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";

import {
  UnreachableError,
  apiData,
  refreshSession,
  setAccessToken,
  setUnauthenticatedHandler,
} from "./api-client";
import { connection as currentConnection, useConnection } from "./connection";
import {
  clearSignOut,
  forgetSession,
  noteSignOut,
  rememberSession,
  savedSession,
  signOutWaiting,
} from "./saved-session";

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
  /**
   * Whose account the laboratory is. Not a permission: the plan, the agreements
   * and leaving belong to one person, and the server asks the same column.
   * Absent from a session this computer saved before it was sent.
   */
  isOwner?: boolean;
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
  /** With no active laboratory: theirs that nobody can work in just now. */
  closedLaboratories?: { name: string; status: string }[];
}

interface AuthState {
  user: CurrentUser | null;
  /** True until the initial session recovery finishes. */
  loading: boolean;
  /**
   * The session could not be checked, because the server did not answer.
   *
   * Not signed out: nobody has said so. It is checked again as soon as the
   * server replies.
   */
  unreachable: boolean;
  /** Offline for longer than this computer may work without the server. */
  expired: boolean;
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

const MINUTE_MS = 60_000;
/** How old the server's word may grow, on a screen nobody is using. */
const CONFIRM_EVERY_MS = 60 * MINUTE_MS;

/** A server that answered with an error is asked next time, not in a loop. */
const stillWaiting = (told: boolean): boolean => !told && currentConnection() !== "online";

let finishing: Promise<boolean> | null = null;

/** Tells the server about a sign-out made offline. False while it cannot be. */
function finishSignOut(): Promise<boolean> {
  finishing ??= (async () => {
    if (!(await signOutWaiting())) return true;
    try {
      await apiData("/api/v1/auth/logout", { method: "POST" });
    } catch {
      return false;
    }
    await clearSignOut();
    return true;
  })().finally(() => {
    finishing = null;
  });
  return finishing;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [unreachable, setUnreachable] = useState(false);
  const [expired, setExpired] = useState(false);
  /** Signed out here, and the server has not heard. */
  const [leaving, setLeaving] = useState(false);
  const connection = useConnection();
  /** Counts the checks, so the server coming back starts another. */
  const [attempt, setAttempt] = useState(0);
  const router = useRouter();

  const loadUser = useCallback(async () => {
    const next = await apiData<CurrentUser>("/api/v1/auth/me");
    // The same person as before is the same object, so nothing redraws.
    setUser((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    await rememberSession(next);
  }, []);

  // On first load the access token is gone — it only ever lived in memory —
  // so the session is recovered from the httpOnly refresh cookie.
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const told = await finishSignOut();
      if (cancelled) return;
      setLeaving(stillWaiting(told));
      if (!told) {
        setLoading(false);
        return;
      }

      let unanswered = false;
      const renewing = refreshSession();
      // Opened straight away as the person last confirmed here, while the server
      // is asked. Only the menu and their name: every record waits for it.
      const last = await savedSession();
      if (cancelled) return;
      if (last !== null && last !== "expired") {
        setUser((current) => current ?? last.user);
        setLoading(false);
      }
      const renewal = await renewing;
      if (cancelled) return;

      if (renewal === "renewed") {
        try {
          await loadUser();
        } catch (caught) {
          unanswered = caught instanceof UnreachableError;
          if (!unanswered) setUser(null);
        }
      } else {
        unanswered = renewal === "unreachable";
        if (!unanswered) {
          setUser(null);
          await forgetSession();
        }
      }

      // Nobody could say, so this computer goes by what it was last told.
      const saved = unanswered ? await savedSession() : null;
      if (cancelled) return;
      if (saved === "expired") setUser(null);
      else if (saved) setUser(saved.user);
      setExpired(saved === "expired");
      setUnreachable(unanswered);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [loadUser, attempt]);

  // Adjusted while rendering rather than in an effect, so the screen goes
  // straight from "cannot reach" to "signing you in". Somebody already working
  // is checked quietly, with their page left as it is.
  if ((unreachable || leaving) && connection === "online") {
    setUnreachable(false);
    setLeaving(false);
    if (unreachable && !user) setLoading(true);
    setAttempt(attempt + 1);
  }

  // Once a minute: offline, whether the time has run out; online, whether the
  // server's word is old enough to ask again, so a screen left open all night
  // still has its full day when the internet drops in the morning.
  const signedIn = user !== null;
  useEffect(() => {
    if (!signedIn) return;
    const timer = setInterval(() => {
      void (async () => {
        const saved = await savedSession();
        if (saved === null) return;
        if (connection === "online") {
          if (saved === "expired" || Date.now() - saved.confirmedAt > CONFIRM_EVERY_MS) {
            await loadUser().catch(() => undefined);
          }
        } else if (saved === "expired") {
          setAccessToken(null);
          setUser(null);
          setExpired(true);
          setUnreachable(true);
        }
      })();
    }, MINUTE_MS);
    return () => clearInterval(timer);
  }, [signedIn, connection, loadUser]);

  // A refresh that fails mid-session means the session is genuinely over.
  useEffect(() => {
    setUnauthenticatedHandler(() => {
      setUser(null);
      void forgetSession();
      router.replace("/login");
    });
    return () => setUnauthenticatedHandler(null);
  }, [router]);

  const signIn = useCallback(
    async (email: string, password: string, code?: string) => {
      // Before, never after: it would end the session about to be made.
      await finishSignOut();
      const result = await apiData<{ accessToken: string }>("/api/v1/auth/login", {
        method: "POST",
        body: { email, password, ...(code === undefined ? {} : { code }) },
      });
      setAccessToken(result.accessToken);
      setLeaving(false);
      await clearSignOut();
      await loadUser();
    },
    [loadUser],
  );

  const signOut = useCallback(async () => {
    // Noted first, so closing the browser before the answer still counts.
    await noteSignOut();
    const told = await finishSignOut();
    await forgetSession();
    setAccessToken(null);
    setLeaving(stillWaiting(told));
    setUnreachable(false);
    setUser(null);
    router.replace("/login");
  }, [router]);

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      unreachable,
      expired,
      signIn,
      signOut,
      can: (permission) => user?.activeTenant?.permissions.includes(permission) ?? false,
      applyUser: (next) => {
        setUser(next);
        void rememberSession(next);
      },
    }),
    [user, loading, unreachable, expired, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside <AuthProvider>");
  return context;
}
