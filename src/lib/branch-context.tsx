"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";

import { useAuth } from "./auth-context";
import type { AuthorizedBranch } from "./auth-context";

/**
 * Which branch the operator is working in — docs/DESIGN.md §15, §63,
 * docs/UI_UX.md §10.
 *
 * Six screens each declared their own `<select>` built from
 * `user.activeTenant.branches` and their own `branchId` state, so moving
 * between them silently reset the choice. This holds it once, for the shell.
 *
 * ## It is a convenience, never a control
 *
 * The server confines every result to the membership's authorised branches
 * regardless of what the client sends (docs/MULTI_TENANCY.md §11, §7). This
 * context narrows what is *asked for*; it does not and cannot widen what is
 * *allowed*. Nothing here may ever be treated as authorisation — if this
 * value were tampered with, the server would still refuse.
 *
 * ## The list is the grant, not the laboratory
 *
 * `user.activeTenant.branches` is the branches this membership may act in,
 * which is a smaller and different set from the laboratory's branch list at
 * `GET /branches`. Never substitute one for the other.
 *
 * ## Why localStorage
 *
 * A selected branch is a UI preference, like the sidebar's collapsed state —
 * not business data. It is explicitly **not** the offline database, which is
 * IndexedDB and arrives in Phase 13 (AGENTS.md).
 */
const STORAGE_KEY = "lms.branch.selected";

/** The empty string means "all branches this membership may act in". */
export const ALL_BRANCHES = "";

interface BranchState {
  /** The selected branch id, or `ALL_BRANCHES`. */
  branchId: string;
  setBranchId: (branchId: string) => void;
  /** This membership's authorised branches, named. */
  branches: readonly AuthorizedBranch[];
  /** The selected branch, or null when all are in scope. */
  selected: AuthorizedBranch | null;
  /**
   * Whether a choice is worth offering. A membership with one branch has
   * nothing to choose, which is what every screen already decided for
   * itself before this existed.
   */
  canChoose: boolean;
}

const BranchContext = createContext<BranchState | null>(null);

function readStored(): string {
  if (typeof window === "undefined") return ALL_BRANCHES;
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? ALL_BRANCHES;
  } catch {
    return ALL_BRANCHES;
  }
}

export function BranchProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const branches = useMemo(() => user?.activeTenant?.branches ?? [], [user]);

  // Read in a lazy initialiser rather than an effect: setting it afterwards
  // would render once with "all branches" and then again with the stored
  // one, so every screen would fire two requests on load.
  const [stored, setStored] = useState<string>(readStored);

  /**
   * A stored branch the membership no longer holds resolves to "all".
   *
   * Retiring a branch withdraws it from every member's authorised set on
   * their next request (AGENTS.md: `branches.status` is load-bearing). A
   * stale id would otherwise keep being sent, producing an empty list the
   * operator cannot explain.
   *
   * **Derived, not corrected.** Writing the correction back from an effect
   * would cascade a render; computing it here cannot go stale, and the
   * orphaned `localStorage` entry is harmless because nothing reads it
   * except through this expression. If the branch is restored to the
   * membership, the preference simply starts working again.
   */
  const branchId = useMemo(
    () => (branches.some((branch) => branch.id === stored) ? stored : ALL_BRANCHES),
    [branches, stored],
  );

  const setBranchId = useCallback((next: string) => {
    setStored(next);
    try {
      if (next === ALL_BRANCHES) window.localStorage.removeItem(STORAGE_KEY);
      else window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // As above.
    }
  }, []);

  const value = useMemo<BranchState>(
    () => ({
      branchId,
      setBranchId,
      branches,
      selected: branches.find((branch) => branch.id === branchId) ?? null,
      canChoose: branches.length > 1,
    }),
    [branchId, setBranchId, branches],
  );

  return <BranchContext.Provider value={value}>{children}</BranchContext.Provider>;
}

export function useBranch(): BranchState {
  const context = useContext(BranchContext);
  if (!context) throw new Error("useBranch must be used inside <BranchProvider>");
  return context;
}

/**
 * The value to put in a list query.
 *
 * `undefined` rather than an empty string, because `apiRequest` drops
 * undefined parameters and would otherwise send `branchId=`.
 */
export function branchFilter(branchId: string): string | undefined {
  return branchId === ALL_BRANCHES ? undefined : branchId;
}
