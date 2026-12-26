import { env } from "@/config/env";
import { serverAnswered, serverSilent, setHealthCheck } from "./connection";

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

const timedOut = (signal: AbortSignal): boolean =>
  (signal.reason as { name?: string } | undefined)?.name === "TimeoutError";

/** Every request goes through here, so the connection state is always known. */
async function reach(url: URL | string, init: RequestInit): Promise<Response> {
  try {
    const response = await fetch(url, init);
    serverAnswered();
    return response;
  } catch (caught) {
    // Given up on by the screen, which says nothing about the server. Running
    // out of time does.
    if (init.signal?.aborted && !timedOut(init.signal)) throw caught;
    serverSilent();
    throw new UnreachableError();
  }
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
}

export function setUnauthenticatedHandler(handler: (() => void) | null): void {
  onUnauthenticated = handler;
}

/**
 * `refused` ends the session. `unreachable` says nothing about it: there was
 * no answer, or the server was too broken to give one, and signing somebody
 * out for that would lose their place over a dropped connection.
 */
export type Renewal = "renewed" | "refused" | "unreachable";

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
    const response = await reach(`${env.apiBaseUrl}/api/v1/auth/refresh`, {
      method: "POST",
      credentials: "include",
      // The application waits on this to open, and it can open without it.
      signal: AbortSignal.timeout(RENEWAL_WAIT_MS),
    });
    if (response.status === 429 || response.status >= 500) {
      // Asked again once the server says it is well, not straight away.
      serverSilent();
      return "unreachable";
    }
    if (!response.ok) return "refused";

    const body = (await response.json()) as ApiResult<{ accessToken: string }>;
    accessToken = body.data.accessToken;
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

  const multipart = options.body instanceof FormData;

  const response = await reach(url, {
    method: options.method ?? "GET",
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
      : options.body === undefined
        ? undefined
        : JSON.stringify(options.body),
  });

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

  const payload: unknown = response.status === 204 ? null : await response.json().catch(() => null);

  if (!response.ok) {
    const body = (payload as { error?: ApiErrorBody } | null)?.error;
    throw new ApiError(
      response.status,
      body ?? { code: "INTERNAL_ERROR", message: "Something went wrong.", requestId: "unknown" },
    );
  }

  return (payload ?? { data: null }) as ApiResult<T>;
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
  const response = await reach(`${env.apiBaseUrl}${path}`, {
    credentials: "include",
    signal: options.signal,
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: ApiErrorBody } | null;

    if (response.status === 401) {
      accessToken = null;
      onUnauthenticated?.();
    }

    throw new ApiError(
      response.status,
      payload?.error ?? {
        code: "INTERNAL_ERROR",
        message: "Something went wrong.",
        requestId: "unknown",
      },
    );
  }

  return response.blob();
}

/** Convenience for the common case of wanting only the payload. */
export async function apiData<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return (await apiRequest<T>(path, options)).data;
}

export { refreshSession };
