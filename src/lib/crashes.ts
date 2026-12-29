import { apiData, signedIn } from "./api-client";

/**
 * A screen that stopped working, told to the people who run this
 * (docs/API.md §26.7). They see it whether or not anybody reports it.
 *
 * **Never what the error said**, because it can quote a patient's name: the
 * page, the kind of error and the place in the code.
 */

/** Nothing is broken: the server refused, was not there, or a file did not arrive. */
const NOT_OURS = new Set(["ApiError", "UnreachableError", "AbortError", "ChunkLoadError"]);
/** React drawing a page again because an extension had changed it. Nobody saw anything. */
const DRAWN_AGAIN = /hydrat|Minified React error #(418|419|421|422|423|425)\b/i;
/** The file and the line, as every browser writes it. */
const PLACE = /\/_next\/(?:static\/)?([\w./()[\]~@%-]+:\d+:\d+)/;

const sent = new WeakMap<Error, Promise<string | null>>();
/** Until the page is loaded again. One that breaks for ever says so five times. */
let left = 5;

/** What to quote about it, or null when nobody could be told. Never throws. */
export function recordCrash(error: Error & { digest?: string }): Promise<string | null> {
  const already = sent.get(error);
  if (already) return already;
  const sending = send(error);
  sent.set(error, sending);
  return sending;
}

/** The same for one that no screen caught. Only our own: a page holds other people's scripts too. */
export function recordUncaught(error: unknown): void {
  if (error instanceof Error && placeOf(error) !== "" && !DRAWN_AGAIN.test(error.message)) {
    void recordCrash(error);
  }
}

async function send(error: Error & { digest?: string }): Promise<string | null> {
  if (NOT_OURS.has(error.name) || left === 0 || !signedIn()) return null;
  left -= 1;
  try {
    const { reference } = await apiData<{ reference: string }>("/api/v1/account/crashes", {
      method: "POST",
      body: {
        page: window.location.pathname,
        kind: /^[A-Za-z][A-Za-z0-9]{0,59}$/.test(error.name) ? error.name : "Error",
        place: placeOf(error),
      },
      changesNothing: true,
    });
    return reference;
  } catch {
    return null;
  }
}

function placeOf({ stack, digest }: Error & { digest?: string }): string {
  // Broken on the way here: the web server logged it under this number.
  const number = /^\d+/.exec(digest ?? "")?.[0];
  if (number) return `digest:${number}`;
  return (PLACE.exec(stack ?? "")?.[1] ?? "").slice(-200);
}
