// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/config/env", () => ({ env: { apiBaseUrl: "http://api.test" } }));

const reply = (status: number, body: unknown = { data: null }) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
/** The API itself saying something went wrong. */
const broken = () => reply(500, { error: { code: "INTERNAL_ERROR", message: "Oops." } });
const noReply = () => Promise.reject(new TypeError("Failed to fetch"));

/** What each path answers, in turn; the last answer repeats. */
let answers: Record<string, (() => Promise<Response>)[]>;
let calls: string[];
let bodies: Record<string, unknown>[];

/** Lets the pauses between tries pass. */
async function patiently<T>(work: Promise<T>): Promise<T> {
  work.catch(() => undefined);
  await vi.advanceTimersByTimeAsync(3_000);
  return work;
}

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
  bodies = [];
  answers = {};
  vi.stubGlobal("fetch", (url: URL | string, init?: RequestInit) => {
    if (typeof init?.body === "string") {
      bodies.push(JSON.parse(init.body) as Record<string, unknown>);
    }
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
    answers[REFRESH] = [broken, () => reply(401), () => reply(200, { data: { accessToken: "t" } })];
    expect(await refreshSession()).toBe("unreachable");
    expect(await refreshSession()).toBe("refused");
    expect(await refreshSession()).toBe("renewed");
  });

  it("signs nobody out when the connection drops during a renewal", async () => {
    const { apiData, UnreachableError, signedOut } = await fresh();
    answers["/x"] = [() => reply(401)];
    answers[REFRESH] = [noReply];
    await expect(patiently(apiData("/x"))).rejects.toBeInstanceOf(UnreachableError);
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
    answers["/x"] = [broken, noReply];
    answers["/health"] = [noReply, () => reply(503), () => reply(200)];

    await expect(apiData("/x")).rejects.toThrow();
    expect(connection()).toBe("online");
    expect(calls).not.toContain("/health");

    await expect(patiently(apiData("/x"))).rejects.toThrow("Could not reach the server");
    expect(connection()).toBe("unreachable");

    // Asked again after 3, 6 and 12 seconds, the first half second gone already.
    await vi.advanceTimersByTimeAsync(8_500);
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
    expect(calls).toHaveLength(1);
  });
});

describe("a weak connection", () => {
  it("asks again before giving up on a page, and never raises the alarm", async () => {
    const { apiData, connection } = await fresh();
    answers["/x"] = [noReply, noReply, () => reply(200, { data: "here" })];
    expect(await patiently(apiData("/x"))).toBe("here");
    expect(connection()).toBe("online");
  });

  it("counts an answer that starts and never finishes as none", async () => {
    const { apiData } = await fresh();
    const cut = () =>
      Promise.resolve({
        ok: true,
        status: 200,
        text: () => Promise.reject(new TypeError("cut off")),
      } as unknown as Response);
    answers["/x"] = [cut, () => reply(200, { data: "whole" })];
    expect(await patiently(apiData("/x"))).toBe("whole");
  });

  it("is not fooled by whatever answers in place of the server", async () => {
    const { apiData, connection } = await fresh();
    const stand = () => Promise.resolve(new Response("Internal Server Error", { status: 500 }));
    answers["/x"] = [stand, () => reply(200, { data: "here" }), stand];
    expect(await patiently(apiData("/x"))).toBe("here");
    await expect(patiently(apiData("/x"))).rejects.toThrow("Could not reach");
    expect(connection()).toBe("unreachable");
  });

  it("stops waiting for a server that never answers", async () => {
    const { apiData, UnreachableError } = await fresh();
    vi.stubGlobal(
      "fetch",
      (_: unknown, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
    const asked = apiData("/x");
    asked.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(30_000);
    await expect(asked).rejects.toBeInstanceOf(UnreachableError);
  });

  it("takes a payment once, however often it is sent", async () => {
    const { apiData } = await fresh();
    const PAY = "/api/v1/payments";
    const pay = (amount: string) =>
      apiData(PAY, { method: "POST", body: { invoiceId: "i", amount } });

    // Three tries with no answer, then the cashier presses Save again.
    answers[PAY] = [noReply, noReply, noReply, () => reply(201)];
    await expect(patiently(pay("100.00"))).rejects.toThrow("Could not reach");
    await patiently(pay("100.00"));
    expect(bodies).toHaveLength(4);
    expect(new Set(bodies.map((body) => body.id)).size).toBe(1);

    // Answered, so the next one is another payment.
    await pay("100.00");
    expect(new Set(bodies.map((body) => body.id)).size).toBe(2);
  });

  it("does not repeat a save the server cannot recognise", async () => {
    const { apiData } = await fresh();
    answers["/api/v1/expenses"] = [noReply];
    await expect(
      patiently(apiData("/api/v1/expenses", { method: "POST", body: { amount: "5" } })),
    ).rejects.toThrow("Could not reach");
    expect(calls.filter((path) => path !== "/health")).toHaveLength(1);
    expect(bodies[0]).not.toHaveProperty("id");
  });

  it("holds a page's requests until the session is renewed", async () => {
    const { apiData, refreshSession } = await fresh();
    answers[REFRESH] = [() => reply(200, { data: { accessToken: "t" } })];
    answers["/x"] = [() => reply(200, { data: 1 })];
    const renewing = refreshSession();
    await apiData("/x");
    await renewing;
    expect(calls).toEqual([REFRESH, "/x"]);
  });
});

describe("the last answers", () => {
  it("are kept for the same question, and dropped by a save or a sign-out", async () => {
    const { apiData, setAccessToken } = await fresh();
    const { recallData } = await import("./last-answers");
    answers["/x"] = [() => reply(200, { data: "old" })];
    const ask = () => apiData("/x", { query: { page: 1, search: "" } });

    await ask();
    expect(recallData("/x", { page: 1 })).toBe("old");
    expect(recallData("/x", { page: 2 })).toBeUndefined();
    await apiData("/x", { method: "PATCH", body: {} });
    expect(recallData("/x", { page: 1 })).toBeUndefined();

    await ask();
    setAccessToken(null);
    expect(recallData("/x", { page: 1 })).toBeUndefined();

    await ask();
    vi.setSystemTime(Date.now() + 6 * 60_000);
    expect(recallData("/x", { page: 1 })).toBeUndefined();
  });
});
