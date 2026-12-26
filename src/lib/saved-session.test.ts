import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CurrentUser } from "./auth-context";
import { OFFLINE_LIMIT_MS, rememberSession, savedSession } from "./saved-session";

const { kept } = vi.hoisted(() => ({ kept: new Map<string, unknown>() }));

vi.mock("./local-store", () => ({
  readLocal: (key: string) => Promise.resolve(kept.get(key)),
  writeLocal: (key: string, value: unknown) => Promise.resolve(void kept.set(key, value)),
  removeLocal: (key: string) => Promise.resolve(void kept.delete(key)),
}));

const asha = { userId: "u", name: "Asha" } as CurrentUser;
const start = new Date("2026-12-26T09:00:00Z").getTime();

beforeEach(() => {
  vi.useFakeTimers({ now: start });
});
afterEach(() => {
  vi.useRealTimers();
  kept.clear();
});

describe("the saved session", () => {
  it("opens the application for 24 hours and no longer", async () => {
    await rememberSession(asha);

    vi.setSystemTime(start + OFFLINE_LIMIT_MS);
    expect(await savedSession()).toMatchObject({ user: { name: "Asha" } });

    vi.setSystemTime(start + OFFLINE_LIMIT_MS + 1);
    expect(await savedSession()).toBe("expired");
    // Who it was is gone, and putting the clock right again does not bring it back.
    expect(JSON.stringify([...kept.values()])).not.toContain("Asha");
    vi.setSystemTime(start);
    expect(await savedSession()).toBe("expired");
  });

  it("is not stretched by turning the clock back", async () => {
    await rememberSession(asha);
    vi.setSystemTime(start - OFFLINE_LIMIT_MS);
    expect(await savedSession()).toBe("expired");
  });
});
