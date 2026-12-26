import { readLocal, removeLocal, writeLocal } from "./local-store";
import type { CurrentUser } from "./auth-context";

/**
 * Who was signed in on this computer, so it opens with no internet
 * (docs/OFFLINE_PLAN.md §2, decided 2026-12-26: 24 hours).
 *
 * It says who they are and which screens to show. It is **not** a credential:
 * no token is stored, and the server still decides every request.
 */
export const OFFLINE_LIMIT_MS = 24 * 60 * 60 * 1000;
/** A clock may be corrected a little. Further back than this is not a correction. */
const CLOCK_SLACK_MS = 5 * 60 * 1000;

const SESSION = "session";
const LEAVING = "signing-out";

interface Stored {
  /** Null once the time ran out: that it did is worth keeping, who it was is not. */
  user: CurrentUser | null;
  confirmedAt: number;
}

export type SavedSession = { user: CurrentUser; confirmedAt: number } | "expired" | null;

/** The server has just said this person is signed in. */
export const rememberSession = (user: CurrentUser): Promise<void> =>
  writeLocal(SESSION, { user, confirmedAt: Date.now() } satisfies Stored);

export const forgetSession = (): Promise<void> => removeLocal(SESSION);

export async function savedSession(): Promise<SavedSession> {
  const stored = await readLocal<Stored>(SESSION);
  if (!stored) return null;
  const age = Date.now() - stored.confirmedAt;
  if (stored.user && age <= OFFLINE_LIMIT_MS && age >= -CLOCK_SLACK_MS) {
    return { user: stored.user, confirmedAt: stored.confirmedAt };
  }
  if (stored.user) await writeLocal(SESSION, { ...stored, user: null } satisfies Stored);
  return "expired";
}

/**
 * Somebody signed out while the server could not be told.
 *
 * The cookie that renews the session is one script cannot delete, so without
 * this the next person to open the computer online would be signed in as the
 * last.
 */
export const noteSignOut = (): Promise<void> => writeLocal(LEAVING, true);
export const clearSignOut = (): Promise<void> => removeLocal(LEAVING);
export const signOutWaiting = async (): Promise<boolean> =>
  (await readLocal<boolean>(LEAVING)) === true;
