// @vitest-environment jsdom

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AuthProvider, useAuth } from "./auth-context";
import type { CurrentUser } from "./auth-context";
import { serverAnswered, serverSilent } from "./connection";
import { OFFLINE_LIMIT_MS } from "./saved-session";

const { kept, api, router } = vi.hoisted(() => ({
  kept: new Map<string, unknown>(),
  api: { up: true, cookie: true, calls: [] as string[], hold: Promise.resolve() },
  router: { replace: vi.fn() },
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("./local-store", () => ({
  readLocal: (key: string) => Promise.resolve(kept.get(key)),
  writeLocal: (key: string, value: unknown) => Promise.resolve(void kept.set(key, value)),
  removeLocal: (key: string) => Promise.resolve(void kept.delete(key)),
}));

const asha = { userId: "u", name: "Asha", activeTenant: null } as unknown as CurrentUser;

vi.mock("./api-client", () => {
  class UnreachableError extends Error {}
  return {
    UnreachableError,
    setAccessToken: vi.fn(),
    setUnauthenticatedHandler: vi.fn(),
    refreshSession: async () => {
      api.calls.push("refresh");
      await api.hold;
      return !api.up ? "unreachable" : api.cookie ? "renewed" : "refused";
    },
    apiData: (path: string) => {
      api.calls.push(path.split("/").at(-1) ?? "");
      if (!api.up) return Promise.reject(new UnreachableError());
      if (path.endsWith("/logout")) api.cookie = false;
      if (path.endsWith("/login")) api.cookie = true;
      return Promise.resolve(path.endsWith("/me") ? { ...asha } : { accessToken: "t" });
    },
  };
});

function Who() {
  const { user, loading, unreachable, expired, signOut, signIn } = useAuth();
  return (
    <>
      <p>{loading ? "loading" : (user?.name ?? "nobody")}</p>
      <p>{expired ? "locked" : unreachable ? "waiting" : "settled"}</p>
      <button onClick={() => void signOut()}>out</button>
      <button onClick={() => void signIn("a", "b")}>in</button>
    </>
  );
}

const open = () =>
  render(
    <AuthProvider>
      <Who />
    </AuthProvider>,
  );
const drop = () => {
  api.up = false;
  act(() => serverSilent());
};
const comeBack = () => {
  api.up = true;
  act(() => serverAnswered());
};
const press = (name: string) => act(() => Promise.resolve(screen.getByText(name).click()));

beforeEach(() => {
  api.up = true;
  api.cookie = true;
  api.calls = [];
  api.hold = Promise.resolve();
  kept.clear();
  serverAnswered();
});
afterEach(cleanup);

describe("opening with no internet", () => {
  it("opens as the person who was signed in, and checks quietly when it is back", async () => {
    open();
    await screen.findByText("Asha");
    cleanup();

    drop();
    open();
    await screen.findByText("Asha");
    screen.getByText("waiting");

    api.calls = [];
    comeBack();
    // Never back to "loading": that would throw away the page they are on.
    screen.getByText("Asha");
    await screen.findByText("settled");
    await waitFor(() => expect(api.calls).toEqual(["refresh", "me"]));
  });

  it("opens at once on a slow connection, before the server has answered", async () => {
    kept.set("session", { user: asha, confirmedAt: Date.now() });
    api.hold = new Promise(() => undefined);
    open();
    await screen.findByText("Asha");
    expect(api.calls).toEqual(["refresh"]);
  });

  it("opens for nobody after 24 hours", async () => {
    kept.set("session", { user: asha, confirmedAt: Date.now() - OFFLINE_LIMIT_MS - 1 });
    drop();
    open();
    await screen.findByText("locked");
    screen.getByText("nobody");

    comeBack();
    await screen.findByText("Asha");
    screen.getByText("settled");
  });

  it("forgets the person when the server refuses the session", async () => {
    kept.set("session", { user: asha, confirmedAt: Date.now() });
    api.cookie = false;
    open();
    await screen.findByText("nobody");
    await waitFor(() => expect(kept.has("session")).toBe(false));
  });
});

describe("signing out with no internet", () => {
  async function leaveOffline() {
    open();
    await screen.findByText("Asha");
    drop();
    await press("out");
    await screen.findByText("nobody");
    expect(kept.has("session")).toBe(false);
  }

  it("stays signed out after a restart, and tells the server when it can", async () => {
    await leaveOffline();
    cleanup();
    open();
    await screen.findByText("nobody");

    comeBack();
    await waitFor(() => expect(api.cookie).toBe(false));
    await waitFor(() => expect(kept.has("signing-out")).toBe(false));
    screen.getByText("nobody");
  });

  it("ends the old session before the next person signs in, never after", async () => {
    await leaveOffline();
    api.up = true;
    api.calls = [];
    await press("in");
    await screen.findByText("Asha");
    expect(api.calls.slice(0, 2)).toEqual(["logout", "login"]);
    expect(api.calls.filter((call) => call === "logout")).toHaveLength(1);
    expect(api.cookie).toBe(true);
  });
});
