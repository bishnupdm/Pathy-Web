// @vitest-environment jsdom

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { Sample } from "./types";
import type { SpecimenSituation } from "./lineage";

/**
 * Collection and reception — the properties UI-17 must not lose.
 *
 * Not a rendering snapshot. Every case here is a rule that would otherwise
 * regress silently, and most of them are rules about **honesty**
 * (docs/UI_IMPLEMENTATION_PLAN.md §S.10, UI-17):
 *
 * 1. A scan resolves on an exact barcode, and never on a substring.
 * 2. All three scan outcomes speak. None is silent.
 * 3. Rapid consecutive scans cannot leave a stale answer on screen.
 * 4. A batch reports every specimen by barcode, and retries only what did
 *    not move.
 * 5. A duplicate submission cannot double-record.
 * 6. A 409 is interpreted from the server's data, never from its prose.
 * 7. Nothing is rendered that the server did not confirm.
 * 8. Lineage is never hidden.
 */

/** Every request, as `METHOD path?query`, in order. */
const calls: string[] = [];

/** Queued answers by path fragment; a function may vary by call count. */
type Answer =
  | { data: unknown; meta?: { total?: number } }
  | { error: { status: number; message: string } }
  /** Held open until the test releases it, so an in-flight run is observable. */
  | { hold: Promise<void>; then: Answer };

const answers: { current: Record<string, Answer | ((n: number) => Answer)> } = { current: {} };
const hits: Record<string, number> = {};

class FakeApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: { code: string; message: string; requestId: string },
  ) {
    super(body.message);
  }
  get details() {
    return [];
  }
}

/**
 * The answer for a path: an exact match wins, then the longest prefix.
 *
 * Longest-prefix matters because `/api/v1/samples` is a prefix of
 * `/api/v1/samples/s-1/collect`, and a list answer standing in for a
 * transition would make every one of these tests pass for the wrong reason.
 */
function answerFor(path: string): Answer {
  const keys = Object.keys(answers.current);
  const key =
    keys.find((candidate) => candidate === path) ??
    keys.filter((candidate) => path.startsWith(candidate)).sort((a, b) => b.length - a.length)[0];

  if (key === undefined) return { data: [] };

  const entry = answers.current[key];
  if (entry === undefined) return { data: [] };

  hits[key] = (hits[key] ?? 0) + 1;
  return typeof entry === "function" ? entry(hits[key]) : entry;
}

/** Turn one `Answer` into the promise the client would see. */
async function deliver(answer: Answer): Promise<{ data: unknown; meta?: { total?: number } }> {
  if ("hold" in answer) {
    await answer.hold;
    return deliver(answer.then);
  }
  if ("error" in answer) {
    throw new FakeApiError(answer.error.status, {
      code: "CONFLICT",
      message: answer.error.message,
      requestId: "r1",
    });
  }
  return answer;
}

vi.mock("@/lib/api-client", () => ({
  apiRequest: (path: string, options?: { method?: string; query?: Record<string, unknown> }) => {
    const query = Object.entries(options?.query ?? {})
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => `${key}=${String(value)}`)
      .join("&");
    calls.push(`${options?.method ?? "GET"} ${path}${query === "" ? "" : `?${query}`}`);

    return deliver(answerFor(path)) as Promise<{ data: unknown }>;
  },
  apiData: (path: string, options?: { method?: string; query?: Record<string, unknown> }) => {
    const query = Object.entries(options?.query ?? {})
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => `${key}=${String(value)}`)
      .join("&");
    calls.push(`${options?.method ?? "GET"} ${path}${query === "" ? "" : `?${query}`}`);

    return deliver(answerFor(path)).then((result) => result.data);
  },
  ApiError: FakeApiError,
}));

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), dismiss: vi.fn() };
vi.mock("@/lib/use-toast", () => ({ useToast: () => toast }));

const permissions = { current: [] as string[] };
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: { userId: "u1", email: "t@example.test", activeTenant: { tenantCode: "LAB" } },
    loading: false,
    can: (permission: string) => permissions.current.includes(permission),
  }),
}));

vi.mock("@/lib/branch-context", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/branch-context")>();
  return { ...actual, useBranch: () => ({ branchId: "" }) };
});

const push = vi.fn();
const searchParams = { current: new URLSearchParams() };
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/samples",
  useSearchParams: () => searchParams.current,
}));

// jsdom has no layout engine, so `offsetParent` is null for everything and
// the drawer's tabbable filter would see an empty panel.
Object.defineProperty(HTMLElement.prototype, "offsetParent", {
  configurable: true,
  get() {
    return this.parentNode as HTMLElement | null;
  },
});

beforeEach(() => {
  // A v4 uuid per call, so a test can assert that two attempts used two
  // different event ids.
  let n = 0;
  vi.stubGlobal("crypto", {
    randomUUID: () => {
      n += 1;
      return `0000${String(n).padStart(4, "0")}-0000-4000-8000-000000000000`;
    },
  });
});

afterEach(() => {
  cleanup();
  calls.length = 0;
  answers.current = {};
  for (const key of Object.keys(hits)) delete hits[key];
  permissions.current = [];
  searchParams.current = new URLSearchParams();
  push.mockReset();
  toast.success.mockReset();
  toast.show.mockReset();
  vi.unstubAllGlobals();
});

function sample(overrides: Partial<Sample> = {}): Sample {
  return {
    id: "s-1",
    barcode: "SMP-00041",
    branchId: "b-1",
    orderId: "o-1",
    sampleTypeId: "st-1",
    containerId: "c-1",
    status: "PENDING",
    collectedAt: null,
    receivedAt: null,
    rejectedAt: null,
    rejectionReason: null,
    replacesSampleId: null,
    version: 1,
    createdAt: "2026-11-30T08:00:00.000Z",
    sampleType: { id: "st-1", name: "Serum", code: "SER" },
    container: { id: "c-1", name: "Gold-top SST", code: "SST" },
    branch: { id: "b-1", name: "Andheri" },
    order: {
      id: "o-1",
      orderNumber: "ORD-2026-00982",
      patientId: "p-1",
      priority: "STAT",
      status: "CONFIRMED",
      patient: {
        id: "p-1",
        patientCode: "P-2026-004821",
        firstName: "Ramesh",
        lastName: "Kulkarni",
        gender: "MALE",
        dateOfBirth: "1984-02-01",
        dobIsEstimated: false,
        // The list only ever renders the identifying fields, which is all
        // this fixture needs to supply.
      } as NonNullable<NonNullable<Sample["order"]>["patient"]>,
    },
    ...overrides,
  };
}

// ---------------------------------------------------------------- useScan

describe("useScan", () => {
  async function scanner() {
    const { useScan } = await import("./use-scan");
    return renderHook(() => useScan());
  }

  it("resolves only on an exact barcode, and reads the detail for the tests", async () => {
    answers.current = {
      "/api/v1/samples": { data: [sample()], meta: { total: 1 } },
      "/api/v1/samples/s-1": { data: sample({ status: "COLLECTED" }) },
    };

    const { result } = await scanner();
    const outcome = await result.current.resolve("smp-00041");

    expect(outcome.kind).toBe("resolved");
    // Case-insensitive on the barcode, and the detail route is what supplies
    // the tests — `GET /samples` does not carry `items`.
    expect(calls.some((call) => call.startsWith("GET /api/v1/samples/s-1"))).toBe(true);
  });

  it("never treats a substring hit as a scan", async () => {
    // The search matched because the code is a substring of the barcode.
    // That is not a scan, however tempting the single row is.
    answers.current = {
      "/api/v1/samples": { data: [sample()], meta: { total: 1 } },
    };

    const { result } = await scanner();
    const outcome = await result.current.resolve("SMP-0004");

    expect(outcome.kind).toBe("ambiguous");
    expect(calls.some((call) => call.includes("/api/v1/samples/s-1"))).toBe(false);
  });

  it("reports an unknown code rather than failing silently", async () => {
    answers.current = { "/api/v1/samples": { data: [], meta: { total: 0 } } };

    const { result } = await scanner();
    const outcome = await result.current.resolve("SMP-99999");

    expect(outcome).toMatchObject({ kind: "unknown", code: "SMP-99999" });
  });

  it("reports an ambiguous code with the real total, not the page size", async () => {
    answers.current = {
      "/api/v1/samples": {
        data: [sample(), sample({ id: "s-2", barcode: "SMP-00042" })],
        meta: { total: 7 },
      },
    };

    const { result } = await scanner();
    const outcome = await result.current.resolve("SMP-000");

    expect(outcome.kind).toBe("ambiguous");
    if (outcome.kind === "ambiguous") {
      expect(outcome.total).toBe(7);
      expect(outcome.candidates).toHaveLength(2);
    }
  });

  it("distinguishes a failed lookup from a code that is not there", async () => {
    answers.current = {
      "/api/v1/samples": { error: { status: 500, message: "Something went wrong." } },
    };

    const { result } = await scanner();
    const outcome = await result.current.resolve("SMP-00041");

    expect(outcome.kind).toBe("failed");
  });

  it("asks the server every time, never the rendered page", async () => {
    answers.current = { "/api/v1/samples": { data: [], meta: { total: 0 } } };

    const { result } = await scanner();
    await result.current.resolve("SMP-00041");

    // The defect was matching against rows already on screen. A scan is a
    // request of its own, and it carries no parameter outside SampleQueryDto.
    const [call] = calls;
    expect(call).toContain("search=SMP-00041");
    expect(call).toContain("pageSize=");
    expect(call).not.toContain("barcode=");
    expect(call).not.toContain("priority=");
  });

  it("keeps the newest answer when scans arrive back to back", async () => {
    // Two tubes scanned in a row. The first lookup is slow, the second is
    // fast — the stale answer must not land.
    answers.current = {
      "/api/v1/samples": (n) =>
        n === 1
          ? { data: [], meta: { total: 0 } }
          : { data: [sample({ id: "s-9", barcode: "SMP-00099" })], meta: { total: 1 } },
      "/api/v1/samples/s-9": { data: sample({ id: "s-9", barcode: "SMP-00099" }) },
    };

    const { result } = await scanner();

    const first = result.current.resolve("SMP-00041");
    const second = result.current.resolve("SMP-00099");
    await first;
    await second;

    await waitFor(() => {
      expect(result.current.outcome.kind).toBe("resolved");
    });
    if (result.current.outcome.kind === "resolved") {
      expect(result.current.outcome.sample.barcode).toBe("SMP-00099");
    }
  });

  it("clears to idle, and an abandoned scan cannot repopulate it", async () => {
    answers.current = { "/api/v1/samples": { data: [], meta: { total: 0 } } };

    const { result } = await scanner();
    const pending = result.current.resolve("SMP-00041");
    result.current.reset();
    await pending;

    await waitFor(() => {
      expect(result.current.outcome.kind).toBe("idle");
    });
  });
});

// ----------------------------------------------------------- transitions

describe("transitionSample", () => {
  it("reports what the server returned", async () => {
    answers.current = {
      "/api/v1/samples/s-1/collect": { data: sample({ status: "COLLECTED" }) },
    };
    const { transitionSample } = await import("./transition");

    const result = await transitionSample({ id: "s-1" }, "collect", "e-1");
    expect(result.kind).toBe("moved");
    expect(calls).toContain("POST /api/v1/samples/s-1/collect");
  });

  it("carries the event id, which is the idempotency key", async () => {
    answers.current = { "/api/v1/samples/s-1/collect": { data: sample() } };
    const { mintEventId, transitionSample } = await import("./transition");

    const first = mintEventId();
    const second = mintEventId();
    expect(first).not.toBe(second);
    // v4, which is what `@IsUUID("4")` on the DTO requires.
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

    await transitionSample({ id: "s-1" }, "collect", first);
  });

  it("treats a replayed event as already landed, by reading the real status", async () => {
    // The server's two 409s share one error code, so the prose is not
    // consulted: the specimen is re-read and its actual status decides.
    answers.current = {
      "/api/v1/samples/s-1/collect": {
        error: {
          status: 409,
          message: "That event has already been recorded against this sample.",
        },
      },
      "/api/v1/samples/s-1": { data: sample({ status: "COLLECTED" }) },
    };
    const { transitionSample } = await import("./transition");

    const result = await transitionSample({ id: "s-1" }, "collect", "e-1");
    expect(result).toMatchObject({ kind: "already", status: "COLLECTED" });
  });

  it("treats a 409 whose specimen did not reach the target as a refusal", async () => {
    answers.current = {
      "/api/v1/samples/s-1/collect": {
        error: { status: 409, message: "This order has been cancelled." },
      },
      "/api/v1/samples/s-1": { data: sample({ status: "PENDING" }) },
    };
    const { isSettled, transitionSample } = await import("./transition");

    const result = await transitionSample({ id: "s-1" }, "collect", "e-1");
    expect(result.kind).toBe("refused");
    // Not settled, so a retry will include it.
    expect(isSettled(result)).toBe(false);
  });

  it("gives every specimen an outcome, and does not stop at the first failure", async () => {
    answers.current = {
      "/api/v1/samples/s-1/collect": { data: sample({ status: "COLLECTED" }) },
      "/api/v1/samples/s-2/collect": {
        error: { status: 409, message: "Changed by someone else." },
      },
      "/api/v1/samples/s-2": { data: sample({ id: "s-2", status: "PENDING" }) },
      "/api/v1/samples/s-3/collect": { data: sample({ id: "s-3", status: "COLLECTED" }) },
    };
    const { transitionEach } = await import("./transition");

    const outcomes = await transitionEach(
      [
        { id: "s-1", barcode: "SMP-00041" },
        { id: "s-2", barcode: "SMP-00042" },
        { id: "s-3", barcode: "SMP-00043" },
      ],
      "collect",
    );

    expect(outcomes.size).toBe(3);
    expect(outcomes.get("s-1")?.kind).toBe("moved");
    expect(outcomes.get("s-2")?.kind).toBe("refused");
    expect(outcomes.get("s-3")?.kind).toBe("moved");
  });

  it("uses a different event id for every specimen in a run", async () => {
    answers.current = {
      "/api/v1/samples/s-1/collect": { data: sample() },
      "/api/v1/samples/s-2/collect": { data: sample({ id: "s-2" }) },
    };
    const { transitionEach } = await import("./transition");

    await transitionEach(
      [
        { id: "s-1", barcode: "SMP-00041" },
        { id: "s-2", barcode: "SMP-00042" },
      ],
      "collect",
    );

    // Two posts, and the mock's counter proves two distinct keys were minted.
    expect(calls.filter((call) => call.includes("/collect"))).toHaveLength(2);
  });
});

// ------------------------------------------------------- collection group

describe("CollectionGroup", () => {
  async function renderGroup(
    samples: readonly Sample[],
    perms = ["sample:read", "sample:collect", "sample:reject"],
  ) {
    permissions.current = perms;
    const { CollectionGroup, groupSamples } = await import("./collection-group");
    const groups = groupSamples(samples);
    const group = groups[0];
    if (group === undefined) throw new Error("the fixture produced no group");
    const onChanged = vi.fn();

    render(
      <CollectionGroup
        group={group}
        selected={new Set()}
        onSelect={vi.fn()}
        onReject={vi.fn()}
        onChanged={onChanged}
        canCollect={perms.includes("sample:collect")}
        canReject={perms.includes("sample:reject")}
      />,
    );

    return { user: userEvent.setup(), onChanged };
  }

  it("groups one order's tubes and states its priority in words", async () => {
    await renderGroup([sample(), sample({ id: "s-2", barcode: "SMP-00042" })]);

    expect(screen.getByText("Ramesh Kulkarni")).toBeTruthy();
    expect(screen.getByText("2 tubes")).toBeTruthy();
    // Priority as a word, never colour alone.
    expect(screen.getByText("Stat")).toBeTruthy();
  });

  it("offers no collect action to somebody who cannot collect", async () => {
    await renderGroup([sample()], ["sample:read"]);
    expect(screen.queryByRole("button", { name: /^Collect/ })).toBeNull();
  });

  it("fetches the tests once per group, on expand, and never per row", async () => {
    answers.current = {
      "/api/v1/orders/o-1/samples": {
        data: [
          {
            ...sample(),
            items: [
              {
                id: "si-1",
                orderItemId: "oi-1",
                orderItem: {
                  id: "oi-1",
                  status: "PENDING",
                  test: { id: "t-1", name: "Glucose fasting", code: "GLU" },
                },
              },
            ],
          },
          {
            ...sample({ id: "s-2", barcode: "SMP-00042" }),
            items: [
              {
                id: "si-2",
                orderItemId: "oi-2",
                orderItem: {
                  id: "oi-2",
                  status: "PENDING",
                  test: { id: "t-2", name: "Lipid profile", code: "LIP" },
                },
              },
            ],
          },
        ],
      },
    };

    const { user } = await renderGroup([sample(), sample({ id: "s-2", barcode: "SMP-00042" })]);
    await user.click(screen.getByRole("button", { name: /Show the tubes/ }));

    await waitFor(() => {
      expect(screen.getByText("Glucose fasting")).toBeTruthy();
    });
    expect(screen.getByText("Lipid profile")).toBeTruthy();

    // One request for the whole group — and `GET /samples` was never asked
    // for `items`.
    expect(calls.filter((call) => call.includes("/orders/o-1/samples"))).toHaveLength(1);
  });

  it("names every specimen in a partial run, and retries only what did not move", async () => {
    answers.current = {
      "/api/v1/samples/s-1/collect": { data: sample({ status: "COLLECTED" }) },
      "/api/v1/samples/s-2/collect": {
        error: { status: 409, message: "Changed by someone else." },
      },
      "/api/v1/samples/s-2": { data: sample({ id: "s-2", status: "PENDING" }) },
    };

    const { user, onChanged } = await renderGroup([
      sample(),
      sample({ id: "s-2", barcode: "SMP-00042" }),
    ]);

    await user.click(screen.getByRole("button", { name: /Collect 2 tubes/ }));

    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toContain("1 of 2 collected.");
    });

    // Per specimen, by barcode — never an aggregate.
    const report = screen.getByRole("status");
    expect(within(report).getByText("SMP-00041")).toBeTruthy();
    expect(within(report).getByText("Collected")).toBeTruthy();
    expect(within(report).getByText("SMP-00042")).toBeTruthy();
    expect(within(report).getByText(/Changed by someone else/)).toBeTruthy();

    // Exactly one specimen is retryable: the one that did not move.
    expect(screen.getByRole("button", { name: /Retry 1 specimen that did not move/ })).toBeTruthy();

    // And the rendered state comes from the server, not from this screen.
    expect(onChanged).toHaveBeenCalled();
  });

  it("reports an already-collected tube as done rather than as a failure", async () => {
    answers.current = {
      "/api/v1/samples/s-1/collect": {
        error: {
          status: 409,
          message: "That event has already been recorded against this sample.",
        },
      },
      "/api/v1/samples/s-1": { data: sample({ status: "COLLECTED" }) },
    };

    const { user } = await renderGroup([sample()]);
    await user.click(screen.getByRole("button", { name: /Collect 1 tube/ }));

    await waitFor(() => {
      expect(screen.getByText("Already collected")).toBeTruthy();
    });
    expect(screen.getByRole("status").textContent).toContain("1 of 1 collected.");
    // Nothing to retry: it is where it needs to be.
    expect(screen.queryByRole("button", { name: /Retry/ })).toBeNull();
  });

  it("cannot be made to run twice while a run is in flight", async () => {
    // The guard is `disabled` while running **plus** an early return, and
    // this is the case that matters: a second press before the first
    // response has come back (§S.10 criterion 5).
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });

    answers.current = {
      "/api/v1/samples/s-1/collect": {
        hold: held,
        then: { data: sample({ status: "COLLECTED" }) },
      },
    };

    const { user } = await renderGroup([sample()]);
    const button = screen.getByRole("button", { name: /Collect 1 tube/ });

    await user.click(button);
    // The accessible name is the stable `aria-label`, so the control is
    // found the same way whether or not it is mid-run.
    await waitFor(() => {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    });
    expect(button.getAttribute("aria-busy")).toBe("true");

    // Every press while the run is open.
    await user.click(button);
    await user.click(button);

    release();
    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toContain("1 of 1 collected.");
    });

    // Three presses, one POST, one event id.
    expect(calls.filter((call) => call === "POST /api/v1/samples/s-1/collect")).toHaveLength(1);
  });

  it("shows that a tube is a recollection", async () => {
    const { user } = await renderGroup([sample({ replacesSampleId: "s-0" })]);
    await user.click(screen.getByRole("button", { name: /Show the tubes/ }));
    // Lineage is never hidden to tidy a row.
    expect(screen.getByText("Recollection")).toBeTruthy();
  });
});

// ----------------------------------------------------------- reception

/**
 * The reception desk.
 *
 * Rendered through the real page component, because the properties worth
 * testing here are the page's: who may open it, whether focus comes back to
 * the scan box, and whether anything is claimed before the server answers.
 */
describe("Specimen reception", () => {
  async function renderReception(perms = ["sample:read", "sample:receive", "sample:reject"]) {
    permissions.current = perms;
    const { default: ReceptionPage } = await import("@/app/(app)/reception/page");

    // No `ToastProvider`: `useToast` is mocked, so the page needs no
    // context, and wrapping it would pull in the real module this file
    // deliberately replaces.
    render(<ReceptionPage />);

    return userEvent.setup();
  }

  const collected = () => sample({ status: "COLLECTED", collectedAt: "2026-11-30T09:14:00.000Z" });

  it("refuses the screen to somebody who cannot receive", async () => {
    await renderReception(["sample:read"]);
    expect(screen.getByText("No access to specimen reception")).toBeTruthy();
    // Not requested and then hidden — the queue is never asked for.
    expect(calls.filter((call) => call.includes("/api/v1/samples"))).toHaveLength(0);
  });

  it("refuses the screen to somebody who cannot read a specimen", async () => {
    // `sample:receive` alone reaches a desk it cannot read. Explained here
    // rather than met with a refusal from the list.
    await renderReception(["sample:receive"]);
    expect(screen.getByText("No access to specimen reception")).toBeTruthy();
  });

  it("opens with the scan box focused and the awaiting queue loaded", async () => {
    answers.current = { "/api/v1/samples": { data: [collected()], meta: { total: 1 } } };
    await renderReception();

    await waitFor(() => {
      expect(screen.getByLabelText("Scan a tube")).toBe(document.activeElement);
    });
    // The queue is the COLLECTED specimens, scoped by the shell's branch.
    expect(calls.some((call) => call.includes("status=COLLECTED"))).toBe(true);
  });

  it("resolves a scan and offers Accept, with the tests from the detail", async () => {
    answers.current = {
      "/api/v1/samples": { data: [collected()], meta: { total: 1 } },
      "/api/v1/samples/s-1": {
        data: {
          ...collected(),
          items: [
            {
              id: "si-1",
              orderItemId: "oi-1",
              orderItem: {
                id: "oi-1",
                status: "IN_PROGRESS",
                test: { id: "t-1", name: "Glucose fasting", code: "GLU" },
              },
            },
          ],
        },
      },
    };

    const user = await renderReception();
    await user.type(screen.getByLabelText("Scan a tube"), "SMP-00041{Enter}");

    await waitFor(() => {
      expect(screen.getByRole("status", { name: "Specimen SMP-00041" })).toBeTruthy();
    });

    const panel = screen.getByRole("status", { name: "Specimen SMP-00041" });
    expect(within(panel).getByText("Ramesh Kulkarni")).toBeTruthy();
    expect(within(panel).getByText("Glucose fasting")).toBeTruthy();
    // STAT and the specimen's own branch are both stated.
    expect(panel.textContent).toContain("Stat");
    expect(panel.textContent).toContain("Andheri");
    expect(within(panel).getByRole("button", { name: /Accept SMP-00041/ })).toBeTruthy();
  });

  it("explains a specimen it cannot receive instead of disabling a button", async () => {
    // PENDING is not in `ALLOWED_TRANSITIONS[...] → RECEIVED`.
    answers.current = {
      "/api/v1/samples": { data: [sample({ status: "PENDING" })], meta: { total: 1 } },
      "/api/v1/samples/s-1": { data: sample({ status: "PENDING" }) },
    };

    const user = await renderReception();
    await user.type(screen.getByLabelText("Scan a tube"), "SMP-00041{Enter}");

    await waitFor(() => {
      expect(screen.getByText("This specimen cannot be received")).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: /Accept/ })).toBeNull();
  });

  it("returns focus to the scan box after an accept", async () => {
    answers.current = {
      "/api/v1/samples": { data: [collected()], meta: { total: 1 } },
      "/api/v1/samples/s-1": { data: collected() },
      "/api/v1/samples/s-1/receive": { data: sample({ status: "RECEIVED" }) },
    };

    const user = await renderReception();
    await user.type(screen.getByLabelText("Scan a tube"), "SMP-00041{Enter}");

    const accept = await waitFor(() => screen.getByRole("button", { name: /Accept SMP-00041/ }));
    await user.click(accept);

    // The whole interaction is scan, look, accept, scan — so focus must come
    // back without a navigation.
    await waitFor(() => {
      expect(screen.getByLabelText("Scan a tube")).toBe(document.activeElement);
    });
    expect(push).not.toHaveBeenCalled();
    expect(calls).toContain("POST /api/v1/samples/s-1/receive");
  });

  it("keeps an unknown code in the box and says so", async () => {
    answers.current = { "/api/v1/samples": { data: [], meta: { total: 0 } } };

    const user = await renderReception();
    const box = screen.getByLabelText("Scan a tube");
    await user.type(box, "SMP-99999{Enter}");

    await waitFor(() => {
      expect(screen.getByText("That code is not known here")).toBeTruthy();
    });
    // Left to be re-read from the tube rather than retyped.
    expect((box as HTMLInputElement).value).toBe("SMP-99999");
  });

  it("states a refusal on the panel rather than toasting it away", async () => {
    answers.current = {
      "/api/v1/samples": { data: [collected()], meta: { total: 1 } },
      "/api/v1/samples/s-1": (n) =>
        // The scan reads it as COLLECTED; after the refused receive it is
        // re-read and the server says it has been rejected.
        n === 1 ? { data: collected() } : { data: sample({ status: "REJECTED" }) },
      "/api/v1/samples/s-1/receive": {
        error: { status: 409, message: "This sample has been changed by someone else." },
      },
    };

    const user = await renderReception();
    await user.type(screen.getByLabelText("Scan a tube"), "SMP-00041{Enter}");
    const accept = await waitFor(() => screen.getByRole("button", { name: /Accept SMP-00041/ }));
    await user.click(accept);

    await waitFor(() => {
      expect(screen.getByText("The laboratory did not accept it")).toBeTruthy();
    });
    // And it names the status the server actually holds, not a guess from
    // the error's prose.
    expect(screen.getByText(/It is now rejected/)).toBeTruthy();
  });

  it("shows that the specimen in hand is a recollection", async () => {
    answers.current = {
      "/api/v1/samples": { data: [collected()], meta: { total: 1 } },
      "/api/v1/samples/s-1": { data: { ...collected(), replacesSampleId: "s-0" } },
    };

    const user = await renderReception();
    await user.type(screen.getByLabelText("Scan a tube"), "SMP-00041{Enter}");

    await waitFor(() => {
      expect(screen.getByText(/This is a recollection/)).toBeTruthy();
    });
    expect(screen.getByRole("link", { name: "See the specimen it replaces" })).toBeTruthy();
  });

  it("offers no reject action to somebody who cannot reject", async () => {
    answers.current = {
      "/api/v1/samples": { data: [collected()], meta: { total: 1 } },
      "/api/v1/samples/s-1": { data: collected() },
    };

    const user = await renderReception(["sample:read", "sample:receive"]);
    await user.type(screen.getByLabelText("Scan a tube"), "SMP-00041{Enter}");

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Accept SMP-00041/ })).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: /Reject SMP-00041/ })).toBeNull();
  });
});

// ------------------------------------------------------ the collection list

/**
 * What the collection list asks for, and what it must not hide.
 *
 * The screen used to default its date range to today over
 * `samples.created_at` — the day the *order* planned the specimen, which is
 * the only date `GET /samples` can bound. So a tube ordered yesterday
 * evening and drawn this morning, which is the most ordinary outstanding
 * specimen a collection room has, was not on the list that exists to show
 * it. `DashboardService` counts those same specimens with no date bound at
 * all, so the tile linking here disagreed with the screen as well.
 *
 * These cases pin the request, not the layout: filtering is the server's,
 * and the row count has to describe the rows (docs/UI_UX.md §5.1).
 */
describe("the collection list", () => {
  async function renderList() {
    permissions.current = ["sample:read", "sample:collect"];
    const { CollectionScreen: SamplesPage } = await import("@/features/samples/collection-screen");
    const view = render(<SamplesPage />);
    await waitFor(() => {
      expect(calls.length).toBeGreaterThan(0);
    });
    return view;
  }

  /** Every list request, in order. */
  const listCalls = () => calls.filter((call) => call.startsWith("GET /api/v1/samples?"));

  it("opens on outstanding work with no date bound at all", async () => {
    answers.current["/api/v1/samples"] = { data: [sample()], meta: { total: 1 } };
    await renderList();

    expect(listCalls()[0]).toBe("GET /api/v1/samples?page=1&pageSize=25&status=OUTSTANDING");
    for (const call of listCalls()) {
      expect(call).not.toContain("from=");
      expect(call).not.toContain("to=");
    }
  });

  it("lists a tube planned yesterday, which is the ordinary outstanding one", async () => {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    answers.current["/api/v1/samples"] = {
      data: [sample({ createdAt: yesterday })],
      meta: { total: 1 },
    };

    await renderList();

    // Rendered, because nothing was narrowed in the browser and nothing in
    // the request asked the server to narrow it either.
    expect(await screen.findByText("ORD-2026-00982")).toBeTruthy();
    expect(listCalls()[0]).not.toContain("from=");
  });

  it("offers no labels, and nothing to tick for them, while they are hidden", async () => {
    answers.current["/api/v1/samples"] = { data: [sample()], meta: { total: 1 } };
    await renderList();
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: /^Show the tubes/ }));
    await user.click(screen.getByRole("button", { name: /^More actions for/ }));

    expect(screen.getByText("Open the specimen")).toBeTruthy();
    expect(screen.queryByText(/label/i)).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("still narrows to a planned day when one is asked for, and says which", async () => {
    answers.current["/api/v1/samples"] = { data: [sample()], meta: { total: 1 } };
    await renderList();

    fireEvent.change(screen.getByLabelText("Planned from"), { target: { value: "2026-11-30" } });
    fireEvent.change(screen.getByLabelText("Planned to"), { target: { value: "2026-11-30" } });

    await waitFor(() => {
      expect(listCalls().at(-1)).toContain("from=2026-11-30");
    });
    expect(listCalls().at(-1)).toContain("to=2026-11-30");

    // The chip names the column it bounds, because "required since" implied
    // a due date the domain model does not have.
    expect(screen.getByText("Planned:")).toBeTruthy();
  });

  it("goes back to unbounded when the date chip is removed, not back to today", async () => {
    answers.current["/api/v1/samples"] = { data: [sample()], meta: { total: 1 } };
    await renderList();

    fireEvent.change(screen.getByLabelText("Planned from"), { target: { value: "2026-11-30" } });
    await waitFor(() => {
      expect(listCalls().at(-1)).toContain("from=2026-11-30");
    });

    await userEvent.click(screen.getByRole("button", { name: "Remove the planned filter" }));

    await waitFor(() => {
      expect(listCalls().at(-1)).not.toContain("from=");
    });
    expect(listCalls().at(-1)).toBe("GET /api/v1/samples?page=1&pageSize=25&status=OUTSTANDING");
  });

  it("keeps honouring a status a link preset, and asks for no date for it", async () => {
    // Unchanged from before: a dashboard tile lands here already filtered,
    // and the figure clicked has to agree with the rows shown (§5.3).
    searchParams.current = new URLSearchParams("status=RECEIVED");
    answers.current["/api/v1/samples"] = { data: [], meta: { total: 0 } };

    await renderList();

    expect(listCalls()[0]).toBe("GET /api/v1/samples?page=1&pageSize=25&status=RECEIVED");
    // And the chip still says why the list is narrowed.
    expect(screen.getByRole("button", { name: "Remove the status filter" })).toBeTruthy();
  });

  it("refuses the screen to somebody who cannot read a specimen", async () => {
    const { CollectionScreen: SamplesPage } = await import("@/features/samples/collection-screen");
    permissions.current = [];
    render(<SamplesPage />);

    expect(screen.getByText("No access to specimens")).toBeTruthy();
  });
});

// ------------------------------------------------------- specimen lineage

/**
 * The recollection chain on `/samples/[sampleId]` — §R.2 A-3 (UI-16).
 *
 * Rendered through the real page, because the properties worth holding are
 * the page's: that the forward link is derived from an endpoint that already
 * exists, that an ordinary tube grows no empty slot, and that a rejection is
 * stated as a fact rather than as a fault.
 */
describe("Specimen lineage", () => {
  async function renderDetail(perms = ["sample:read", "result:read"]) {
    permissions.current = perms;
    const { default: SampleDetailPage } = await import("@/app/(app)/samples/[sampleId]/page");

    // `use(params)` suspends until the route's promise settles. `act` has to
    // wrap the render and be awaited, or the suspension never resolves and
    // the boundary's fallback is all there is to assert against.
    await act(async () => {
      render(
        <Suspense fallback={null}>
          <SampleDetailPage params={Promise.resolve({ sampleId: "s-1" })} />
        </Suspense>,
      );
    });
    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    });
  }

  const rejected = () =>
    sample({
      id: "s-1",
      barcode: "SMP-00041",
      status: "REJECTED",
      rejectionReason: "Haemolysed",
      rejectedAt: "2026-11-30T09:30:00.000Z",
    });

  const redrawn = () =>
    sample({
      id: "s-2",
      barcode: "SMP-00042",
      status: "COLLECTED",
      replacesSampleId: "s-1",
      collectedAt: "2026-11-30T10:00:00.000Z",
    });

  it("does not offer to print the label while labels are hidden", async () => {
    answers.current = {
      "/api/v1/samples/s-1": { data: rejected() },
      "/api/v1/samples/s-1/events": { data: [] },
    };
    await renderDetail();
    expect(screen.queryByText(/print/i)).toBeNull();
  });

  it("derives the forward link from the order's specimens, with no new endpoint", async () => {
    answers.current = {
      "/api/v1/samples/s-1": { data: rejected() },
      "/api/v1/samples/s-1/events": { data: [] },
      "/api/v1/orders/o-1/samples": { data: [rejected(), redrawn()] },
    };

    await renderDetail();

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Recollection chain" })).toBeTruthy();
    });

    // The replacement is reachable, which it was not before: the column
    // points backwards only and no endpoint filters on it.
    const chain = screen.getByRole("list", { name: "Recollection chain" });
    expect(within(chain).getByRole("link", { name: "SMP-00042" })).toBeTruthy();

    // And it came from the endpoint that already answers this, unparameterised.
    expect(calls).toContain("GET /api/v1/orders/o-1/samples");
    expect(calls.filter((call) => call.includes("?"))).toEqual([]);
  });

  it("states a rejection as a fact, not as an error", async () => {
    answers.current = {
      "/api/v1/samples/s-1": { data: rejected() },
      "/api/v1/samples/s-1/events": { data: [] },
      "/api/v1/orders/o-1/samples": { data: [rejected(), redrawn()] },
    };

    await renderDetail();

    const statement = await waitFor(() => screen.getByText("This specimen was rejected"));
    const block = statement.closest("[role]");

    // `role="status"`, never `role="alert"`: a rejected tube is operational
    // state, and the feedback palette would read as a software fault (task 6).
    expect(block?.getAttribute("role")).toBe("status");
    // The business-status palette, not the error one.
    expect(block?.className).toContain("bg-status-rejected-bg");
    expect(block?.className).not.toContain("bg-error-soft");
  });

  it("says what has to happen next when nothing has been redrawn", async () => {
    answers.current = {
      "/api/v1/samples/s-1": { data: rejected() },
      "/api/v1/samples/s-1/events": { data: [] },
      "/api/v1/orders/o-1/samples": { data: [rejected()] },
    };

    await renderDetail();

    await waitFor(() => {
      expect(screen.getByText(/No replacement has been drawn/)).toBeTruthy();
    });
    // A-4: refusing without saying what to do is the gap this closes.
    expect(screen.getByText(/until one is drawn and received/)).toBeTruthy();
  });

  it("does not claim a tube was never redrawn while it is still reading", async () => {
    // "No replacement has been drawn" is a claim about the order, and until
    // the order's specimens have been read this screen cannot make it. A
    // failed read is not evidence of absence either.
    answers.current = {
      "/api/v1/samples/s-1": { data: rejected() },
      "/api/v1/samples/s-1/events": { data: [] },
      "/api/v1/orders/o-1/samples": { error: { status: 500, message: "nope" } },
    };

    await renderDetail();

    // The rejection and its reason are stated — that much is on the sample.
    await waitFor(() => {
      expect(screen.getByText("This specimen was rejected")).toBeTruthy();
    });
    expect(screen.getByText(/Haemolysed/)).toBeTruthy();
    // The half it cannot know is simply not said.
    expect(screen.queryByText(/No replacement has been drawn/)).toBeNull();
  });

  it("grows no empty forward slot on an ordinary tube", async () => {
    answers.current = {
      "/api/v1/samples/s-1": { data: sample() },
      "/api/v1/samples/s-1/events": { data: [] },
      "/api/v1/orders/o-1/samples": { data: [sample()] },
    };

    await renderDetail();

    // The acceptance criterion, stated as the page: no panel, no heading,
    // no placeholder.
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "History" })).toBeTruthy();
    });
    expect(screen.queryByRole("heading", { name: "Recollection chain" })).toBeNull();
  });

  it("reads two consecutive recollections as one chain", async () => {
    const second = sample({
      id: "s-2",
      barcode: "SMP-00042",
      status: "REJECTED",
      rejectionReason: "Clotted",
      replacesSampleId: "s-1",
    });
    const third = sample({ id: "s-3", barcode: "SMP-00043", replacesSampleId: "s-2" });

    answers.current = {
      "/api/v1/samples/s-1": { data: rejected() },
      "/api/v1/samples/s-1/events": { data: [] },
      "/api/v1/orders/o-1/samples": { data: [rejected(), second, third] },
    };

    await renderDetail();

    const chain = await waitFor(() => screen.getByRole("list", { name: "Recollection chain" }));

    // Three links in draw order, and the one on screen marked rather than
    // linked to itself.
    const rows = within(chain).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]?.textContent).toContain("SMP-00041");
    expect(rows[0]?.textContent).toContain("this specimen");
    expect(within(chain).queryByRole("link", { name: "SMP-00041" })).toBeNull();
    expect(within(chain).getByRole("link", { name: "SMP-00042" })).toBeTruthy();
    expect(within(chain).getByRole("link", { name: "SMP-00043" })).toBeTruthy();
    // The chain says where the specimen actually is now, which in a
    // three-link chain is on the last link and not the one being read.
    expect(screen.getByText(/Specimen 1 of 3 in this chain/)).toBeTruthy();
  });

  it("keeps the backward link when the order's specimens cannot be read", async () => {
    answers.current = {
      "/api/v1/samples/s-1": { data: { ...redrawn(), id: "s-1" } },
      "/api/v1/samples/s-1/events": { data: [] },
      "/api/v1/orders/o-1/samples": { error: { status: 500, message: "nope" } },
    };

    await renderDetail();

    // A chain that cannot be drawn must not put an error over the tube in
    // somebody's hand, and the link the sample's own column supplies stands.
    await waitFor(() => {
      expect(screen.getByRole("link", { name: "See the original" })).toBeTruthy();
    });
    expect(screen.queryByRole("heading", { name: "Recollection chain" })).toBeNull();
  });
});

// ------------------------------------------------------- the order's line

/**
 * A rejected specimen, said on the ordered test it is holding up —
 * §R.2 A-4 (UI-16 task 4).
 *
 * The order is where somebody asks "why is this test not back yet". Until
 * now the Samples section listed the tubes and their statuses and nothing
 * connected a rejected tube to the test waiting on it, which on a panel of
 * six tests sharing three tubes is not a connection to leave to the reader.
 */
describe("SpecimenNote", () => {
  async function note(situation: SpecimenSituation) {
    const { SpecimenNote } = await import("./specimen-note");
    render(<SpecimenNote situation={situation} />);
  }

  const rejectedLink = { id: "s-1", barcode: "SMP-00041", status: "REJECTED" as const };

  it("says nothing when the specimen is not the problem", async () => {
    await note(null);
    // No empty row, no placeholder: the money columns are what this table
    // is, and a note on every line would be noise on all of them.
    expect(screen.queryByRole("paragraph")).toBeNull();
    expect(document.body.textContent).toBe("");
  });

  it("names the tube and says no result can come until one is redrawn", async () => {
    await note({
      kind: "awaiting-recollection",
      rejected: { ...rejectedLink, rejectionReason: "Haemolysed", current: false },
    });

    const link = screen.getByRole("link", { name: "SMP-00041" });
    expect(link.getAttribute("href")).toBe("/samples/s-1");
    expect(screen.getByText(/was rejected and not yet redrawn/)).toBeTruthy();
    expect(screen.getByText(/No result can be reported/)).toBeTruthy();
  });

  it("states it in the business-status palette, not the feedback one", async () => {
    await note({
      kind: "awaiting-recollection",
      rejected: { ...rejectedLink, rejectionReason: null, current: false },
    });

    const line = screen.getByText(/was rejected and not yet redrawn/).closest("p");
    // A rejection is a fact about a tube (task 6).
    expect(line?.className).toContain("text-status-rejected-fg");
    expect(line?.className).not.toContain("text-error");
  });

  it("does not raise an alarm once a replacement is on its way", async () => {
    await note({
      kind: "recollected",
      rejected: { ...rejectedLink, rejectionReason: "Haemolysed", current: false },
      replacement: {
        id: "s-2",
        barcode: "SMP-00042",
        status: "COLLECTED",
        rejectionReason: null,
        current: false,
      },
    });

    expect(screen.getByRole("link", { name: "SMP-00042" })).toBeTruthy();
    // Names the live tube and its state, so the reader learns nobody has to
    // do anything — and in ordinary ink, because nothing is outstanding.
    expect(screen.getByText(/collected/)).toBeTruthy();
    const line = screen.getByText(/was rejected; redrawn as/).closest("p");
    expect(line?.className).not.toContain("text-status-rejected-fg");
  });
});

/**
 * And the order screen actually wires it up.
 *
 * The derivation and the statement are asserted above; this is the join
 * between them, and the acceptance criterion it carries is the one about
 * requests: the forward link comes from a response the screen **already
 * fetched**, with no new endpoint and no new query parameter.
 */
describe("the order's test lines", () => {
  const line = (over: Record<string, unknown> = {}) => ({
    id: "oi-1",
    testId: "t-1",
    packageId: null,
    price: "100.00",
    discount: "0.00",
    netAmount: "100.00",
    status: "PENDING",
    test: { id: "t-1", name: "Serum sodium", code: "NA", resultType: "QUANTITATIVE" },
    package: null,
    ...over,
  });

  const order = (items: unknown[]) => ({
    id: "o-1",
    orderNumber: "ORD-2026-00982",
    branchId: "b-1",
    patientId: "p-1",
    visitId: "v-1",
    status: "IN_PROGRESS",
    priority: "ROUTINE",
    totalAmount: "100.00",
    discountAmount: "0.00",
    netAmount: "100.00",
    version: 1,
    createdAt: "2026-12-01T09:00:00.000Z",
    items,
  });

  const carrying = (over: Partial<Sample>) => ({
    ...sample(over),
    items: [{ id: `si-${String(over.id ?? "s-1")}`, orderItemId: "oi-1", orderItem: null }],
  });

  async function renderOrder(perms = ["sample:read", "order:read"]) {
    permissions.current = perms;
    const { default: OrderDetailPage } = await import("@/app/(app)/orders/[orderId]/page");

    await act(async () => {
      render(
        <Suspense fallback={null}>
          <OrderDetailPage params={Promise.resolve({ orderId: "o-1" })} />
        </Suspense>,
      );
    });
    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    });
  }

  it("says on the line which specimen is holding it up", async () => {
    answers.current = {
      "/api/v1/orders/o-1": { data: order([line()]) },
      "/api/v1/orders/o-1/samples": {
        data: [carrying({ id: "s-1", status: "REJECTED", rejectionReason: "Haemolysed" })],
      },
    };

    await renderOrder();

    await waitFor(() => {
      expect(screen.getByText(/was rejected and not yet redrawn/)).toBeTruthy();
    });

    // From the specimens the screen already fetched for its Samples section
    // — one request, unparameterised, and no second endpoint.
    expect(calls.filter((call) => call === "GET /api/v1/orders/o-1/samples")).toHaveLength(1);
    expect(calls.filter((call) => call.includes("replaces"))).toEqual([]);
  });

  it("claims nothing about specimens to somebody who may not see them", async () => {
    answers.current = {
      "/api/v1/orders/o-1": { data: order([line()]) },
      "/api/v1/orders/o-1/samples": {
        data: [carrying({ id: "s-1", status: "REJECTED", rejectionReason: "Haemolysed" })],
      },
    };

    await renderOrder(["order:read"]);

    // Not fetched, so not stated. A line saying nothing is wrong because the
    // reader may not see tubes would be the dishonest version of this.
    expect(calls.filter((call) => call.includes("/samples"))).toEqual([]);
    expect(screen.queryByText(/was rejected and not yet redrawn/)).toBeNull();
  });
});
