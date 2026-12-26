// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/config/env", () => ({ env: { apiBaseUrl: "http://api.test" } }));

const reply = (status: number, body: unknown = { data: null }) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const noReply = () => Promise.reject(new TypeError("Failed to fetch"));

/** What each path answers, in turn; the last answer repeats. */
let answers: Record<string, (() => Promise<Response>)[]>;
let calls: string[];

async function fresh() {
  vi.resetModules();
  const client = await import("./api-client");
  const { connection } = await import("./connection");
  const signedOut = vi.fn();
  client.setUnauthenticatedHandler(signedOut);
  return { ...client, connection, signedOut };
}

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  answers = {};
  vi.stubGlobal("fetch", (url: URL | string) => {
    const path = new URL(url).pathname;
    calls.push(path);
    const queue = answers[path] ?? [];
    return ((queue.length > 1 ? queue.shift() : queue[0]) ?? noReply)();
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const REFRESH = "/api/v1/auth/refresh";

describe("renewing a session", () => {
  it("tells a refusal from no answer", async () => {
    const { refreshSession } = await fresh();
    answers[REFRESH] = [
      noReply,
      () => reply(500),
      () => reply(401),
      () => reply(200, { data: { accessToken: "t" } }),
    ];
    expect(await refreshSession()).toBe("unreachable");
    expect(await refreshSession()).toBe("unreachable");
    expect(await refreshSession()).toBe("refused");
    expect(await refreshSession()).toBe("renewed");
  });

  it("signs nobody out when the connection drops during a renewal", async () => {
    const { apiData, UnreachableError, signedOut } = await fresh();
    answers["/x"] = [() => reply(401)];
    answers[REFRESH] = [noReply];
    await expect(apiData("/x")).rejects.toBeInstanceOf(UnreachableError);
    expect(signedOut).not.toHaveBeenCalled();
  });

  it("still signs out when the server refuses", async () => {
    const { apiData, signedOut } = await fresh();
    answers["/x"] = [() => reply(401)];
    answers[REFRESH] = [() => reply(401)];
    await expect(apiData("/x")).rejects.toThrow();
    expect(signedOut).toHaveBeenCalledOnce();
  });
});

describe("the connection", () => {
  it("is lost by silence, not by an error, and found again by asking", async () => {
    const { apiData, connection } = await fresh();
    answers["/x"] = [() => reply(500), noReply];
    answers["/health"] = [noReply, () => reply(503), () => reply(200)];

    await expect(apiData("/x")).rejects.toThrow();
    expect(connection()).toBe("online");
    expect(calls).not.toContain("/health");

    await expect(apiData("/x")).rejects.toThrow("Could not reach the server");
    expect(connection()).toBe("unreachable");

    // Asked again after 3, 6 and 12 seconds.
    await vi.advanceTimersByTimeAsync(9_000);
    expect(connection()).toBe("unreachable");
    await vi.advanceTimersByTimeAsync(12_000);
    expect(connection()).toBe("online");
    expect(calls.filter((path) => path === "/health")).toHaveLength(3);
  });

  it("is not blamed for a request the screen gave up on", async () => {
    const { apiData, connection } = await fresh();
    const given = new AbortController();
    given.abort();
    await expect(apiData("/x", { signal: given.signal })).rejects.toThrow("Failed to fetch");
    expect(connection()).toBe("online");
  });
});
