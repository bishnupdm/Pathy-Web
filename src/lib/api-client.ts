import { env } from "@/config/env";
import {
  connection,
  requestStarted,
  serverAnswered,
  serverSilent,
  setHealthCheck,
} from "./connection";
import { answeredWith } from "./faults";
import { answersChanged, forgetAnswers } from "./query-client";

/** Error envelope from the API (docs/API.md §4). */
export interface ApiErrorBody {
  code: string;
  message: string;
  details?: string[];
  requestId: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: ApiErrorBody,
  ) {
    super(body.message);
    this.name = "ApiError";
  }

  /** Field-level validation failures, ready to show under a form. */
  get details(): string[] {
    return this.body.details ?? [];
  }
}

/**
 * No reply at all: the server never said yes or no.
 *
 * Kept apart from `ApiError` because the two mean different things to whoever
 * is saving. A refusal is final; this might even have gone through.
 */
export class UnreachableError extends Error {
  constructor() {
    super("Could not reach the server. Check the internet connection and try again.");
    this.name = "UnreachableError";
  }
}

setHealthCheck(
  async () =>
    (
      await fetch(`${env.apiBaseUrl}/health`, {
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      })
    ).ok,
);

/** How long to wait for a whole answer before calling it none. */
const READ_LIMIT_MS = 30_000;
const SAVE_LIMIT_MS = 60_000;
/** Files are large, and a PDF is drawn while the reader waits. */
const FILE_LIMIT_MS = 180_000;

/**
 * Every request goes through here, so the connection state is always known.
 *
 * The body is read here too: on a weak connection an answer can start and never
 * finish, and that is no answer.
 */
async function reach<T>(
  url: URL | string,
  init: RequestInit,
  limitMs: number,
  read: (response: Response) => Promise<T>,
): Promise<{ response: Response; body: T }> {
  const asked = init.signal ?? null;
  const stop = new AbortController();
  const giveUp = () => stop.abort();
  const timer = setTimeout(giveUp, limitMs);
  asked?.addEventListener("abort", giveUp);
  if (asked?.aborted) giveUp();

  const ended = requestStarted();
  let answered = false;
  try {
    const response = await fetch(url, { ...init, signal: stop.signal });
    const body = await read(response);
    serverAnswered();
    answered = true;
    return { response, body };
  } catch (caught) {
    // Given up on by the screen, which says nothing about the server.
    if (asked?.aborted) throw caught;
    throw new UnreachableError();
  } finally {
    clearTimeout(timer);
    asked?.removeEventListener("abort", giveUp);
    ended(answered);
  }
}

/**
 * The answer, if it came from the API at all.
 *
 * Whatever stands in front of it answers for it when it is down, with an error
 * page of its own. That is the API not answering, however it is dressed.
 */
async function asText(answer: Response): Promise<string> {
  const text = await answer.text();
  const ours = (parsed(text) as { error?: { code?: unknown } } | null)?.error?.code !== undefined;
  if (answer.status >= 500 && !ours) throw new UnreachableError();
  return text;
}

/** Pauses before asking again. A dropped packet is over in less. */
const PAUSES_MS = [500, 2_000];

/**
 * Asks again when there was no answer, for a request that is safe to repeat.
 *
 * Only a quick failure is repeated: one that used up its whole limit has
 * already kept somebody waiting. The connection is called lost at the end, so
 * a single dropped request never raises the banner.
 */
async function persist<T>(
  repeatable: boolean,
  signal: AbortSignal | undefined,
  work: () => Promise<T>,
): Promise<T> {
  const started = Date.now();
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await work();
    } catch (caught) {
      if (!(caught instanceof UnreachableError)) throw caught;
      const pause = PAUSES_MS[attempt];
      const patience = Date.now() - started < READ_LIMIT_MS;
      if (!repeatable || pause === undefined || !patience || connection() !== "online") {
        serverSilent();
        throw caught;
      }
      await new Promise((resolve) => setTimeout(resolve, pause));
      if (signal?.aborted) throw caught;
    }
  }
}

/**
 * Records the server keeps once however often they are sent, because the browser
 * names them (docs/API.md §13): sending the same id again returns the first.
 */
const NAMED_BY_US = /^\/api\/v1\/(patients|visits|orders|invoices|payments)$/;
/** The bill that takes the old one's place. With no bill, nothing marks a repeat. */
const CASE_TESTS = /^\/api\/v1\/orders\/[^/]+\/tests$/;
const SAMPLE_EVENT = /^\/api\/v1\/samples\/[^/]+\/(collect|receive)$/;

/**
 * Ids given to records whose answer never came.
 *
 * Pressing Save again has to send the same id, or a payment that did go through
 * would be taken twice. Changing anything first makes it a different record.
 */
const unanswered = new Map<string, string>();

function named(path: string, body: unknown): { body: unknown; settle: () => void } | null {
  if (typeof body !== "object" || body === null) return null;
  const hasId = "id" in body && typeof body.id === "string";
  const nameable = NAMED_BY_US.test(path) || (CASE_TESTS.test(path) && "replaces" in body);
  if (SAMPLE_EVENT.test(path) || (hasId && nameable)) {
    return hasId ? { body, settle: () => undefined } : null;
  }
  // Missing on a page served without HTTPS.
  if (!nameable || typeof crypto.randomUUID !== "function") return null;

  const key = path + JSON.stringify(body);
  const id = unanswered.get(key) ?? crypto.randomUUID();
  unanswered.set(key, id);
  return { body: { id, ...body }, settle: () => unanswered.delete(key) };
}

export interface ApiMeta {
  page?: number;
  pageSize?: number;
  total?: number;
  hasMore?: boolean;
}

export interface ApiResult<T> {
  data: T;
  meta?: ApiMeta;
}

/**
 * The access token lives in a module variable, never in `localStorage`.
 *
 * Anything readable from JavaScript storage is readable by injected script.
 * The refresh token is an httpOnly cookie the browser holds and this code
 * cannot see, so a page reload recovers the session through `/auth/refresh`
 * rather than by persisting a credential where script can reach it
 * (docs/API.md §9).
 */
let accessToken: string | null = null;
let onUnauthenticated: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
  forgetAnswers();
  unanswered.clear();
}

/** Whether a request made now would say who is asking. */
export const signedIn = (): boolean => accessToken !== null;

export function setUnauthenticatedHandler(handler: (() => void) | null): void {
  onUnauthenticated = handler;
}

/**
 * `refused` ends the session. `unreachable` says nothing about it: there was
 * no answer, or the server was too broken to give one, and signing somebody
 * out for that would lose their place over a dropped connection.
 */
export type Renewal = "renewed" | "refused" | "unreachable";

/** The application waits on this to open, and it can open without it. */
const RENEWAL_WAIT_MS = 10_000;

/** Deduplicates concurrent refreshes so a burst of 401s triggers one call. */
let refreshInFlight: Promise<Renewal> | null = null;

async function refreshSession(): Promise<Renewal> {
  refreshInFlight ??= oneTabAtATime(renew).finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

async function renew(): Promise<Renewal> {
  try {
    // Safe to repeat: a renewal whose answer was lost is given again
    // (docs/API.md §9).
    const { response, body } = await persist(true, undefined, () =>
      reach(
        `${env.apiBaseUrl}/api/v1/auth/refresh`,
        { method: "POST", credentials: "include" },
        RENEWAL_WAIT_MS,
        asText,
      ),
    );
    if (response.status === 429 || response.status >= 500) {
      // Asked again once the server says it is well, not straight away.
      serverSilent();
      return "unreachable";
    }
    if (!response.ok) return "refused";

    accessToken = (JSON.parse(body) as ApiResult<{ accessToken: string }>).data.accessToken;
    return "renewed";
  } catch {
    return "unreachable";
  }
}

/**
 * Tabs share one refresh cookie and each renewal replaces it, so two tabs
 * renewing together would present the same one twice.
 */
function oneTabAtATime(work: () => Promise<Renewal>): Promise<Renewal> {
  // Missing on a page served without HTTPS, and in the test environment.
  const locks = (navigator as { locks?: LockManager }).locks;
  return locks ? locks.request("labman-session", work) : work();
}

interface RequestOptions {
  method?: string;
  /**
   * JSON by default. A `FormData` body is passed through untouched — the
   * browser has to set `Content-Type` itself, because only it knows the
   * multipart boundary it generated (docs/API.md §18).
   */
  body?: unknown;
  query?: Record<string, string | number | undefined>;
  /**
   * Cancels the request.
   *
   * Added for the command palette, which fans one keystroke out to six list
   * endpoints: without cancellation a fast typist leaves a queue of
   * superseded requests in flight, and the slowest of them can resolve last
   * and overwrite the newest results. An aborted fetch rejects with an
   * `AbortError`, which callers are expected to ignore rather than show.
   */
  signal?: AbortSignal;
  /** Sent, and nothing any screen shows is different for it. */
  changesNothing?: boolean;
  /** Internal: prevents a refresh loop when the retry also fails. */
  retrying?: boolean;
}

/**
 * One call to the API.
 *
 * On a 401 it attempts a single silent refresh and replays the request, so a
 * fifteen-minute access token expiring mid-session is invisible to the user.
 * If that fails, the session is genuinely over and the handler set by the
 * auth provider sends them to the sign-in screen.
 */
export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<ApiResult<T>> {
  const url = new URL(`${env.apiBaseUrl}${path}`);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }

  const method = options.method ?? "GET";
  const multipart = options.body instanceof FormData;
  const record = method === "POST" ? named(path, options.body) : null;
  const sent = record?.body ?? options.body;

  // Opening the application: the page asks while the session is still being
  // renewed. Sent now it would only be refused and sent again.
  if (accessToken === null && refreshInFlight && !path.startsWith("/api/v1/auth/")) {
    const renewal = await refreshInFlight;
    if (renewal === "unreachable") throw new UnreachableError();
  }

  const init: RequestInit = {
    method,
    credentials: "include",
    signal: options.signal,
    headers: {
      // Deliberately unset for multipart: setting it by hand loses the
      // boundary and the server parses nothing.
      ...(options.body === undefined || multipart ? {} : { "Content-Type": "application/json" }),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: multipart
      ? (options.body as FormData)
      : sent === undefined
        ? undefined
        : JSON.stringify(sent),
  };
  const limit = multipart ? FILE_LIMIT_MS : method === "GET" ? READ_LIMIT_MS : SAVE_LIMIT_MS;
  const { response, body: text } = await persist(
    method === "GET" || record !== null,
    options.signal,
    () => reach(url, init, limit, asText),
  );

  // A refused sign-in is an answer, not an expired session. Replaying it
  // would spend two of the few tries somebody has.
  const signingIn = path === "/api/v1/auth/login";

  if (response.status === 401 && !options.retrying && !signingIn) {
    const renewal = await refreshSession();
    if (renewal === "renewed") return apiRequest<T>(path, { ...options, retrying: true });
    if (renewal === "unreachable") throw new UnreachableError();
    accessToken = null;
    onUnauthenticated?.();
  }

  // A gateway that gave up says nothing about what the server went on to do.
  if (response.status < 500) record?.settle();
  const payload = parsed(text);

  if (!response.ok) {
    const body = (payload as { error?: ApiErrorBody } | null)?.error ?? {
      code: "INTERNAL_ERROR",
      message: "Something went wrong.",
      requestId: "unknown",
    };
    answeredWith(response.status, { method, path, requestId: body.requestId });
    throw new ApiError(response.status, body);
  }

  if (method !== "GET" && !options.changesNothing) answersChanged();
  return (payload ?? { data: null }) as ApiResult<T>;
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * A response that is bytes rather than an envelope — a rendered PDF, an
 * uploaded image.
 *
 * Its own function rather than a flag on `apiRequest`, because everything
 * after the fetch differs: there is no `{ data }` to unwrap, and a failure
 * still arrives as the ordinary JSON error envelope which has to be read
 * out of a response whose success shape is binary.
 *
 * The retry-once-after-refresh behaviour is deliberately not repeated here.
 * A download is always user-initiated and follows a screen that has just
 * made an ordinary call, so the token is fresh; duplicating the refresh
 * dance would be a second place for it to drift.
 */
export async function apiBlob(path: string, options: { signal?: AbortSignal } = {}): Promise<Blob> {
  const { response, body } = await persist(true, options.signal, () =>
    reach(
      `${env.apiBaseUrl}${path}`,
      {
        credentials: "include",
        signal: options.signal,
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      },
      FILE_LIMIT_MS,
      async (answer) => (answer.status >= 500 ? new Blob([await asText(answer)]) : answer.blob()),
    ),
  );

  if (!response.ok) {
    const payload = parsed(await body.text()) as { error?: ApiErrorBody } | null;

    if (response.status === 401) {
      accessToken = null;
      onUnauthenticated?.();
    }

    const error = payload?.error ?? {
      code: "INTERNAL_ERROR",
      message: "Something went wrong.",
      requestId: "unknown",
    };
    answeredWith(response.status, { method: "GET", path, requestId: error.requestId });
    throw new ApiError(response.status, error);
  }

  return body;
}

/** Convenience for the common case of wanting only the payload. */
export async function apiData<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return (await apiRequest<T>(path, options)).data;
}

export { refreshSession };
