/**
 * The server breaking at something it was asked to do (docs/UI_UX.md §8.2).
 *
 * Every screen already says what the server answered, where somebody was
 * working. This is so that one place can also offer to report it, without each
 * screen having to know how (`features/support/faults.tsx`).
 *
 * A wrong value, no permission and no internet are not faults, and nothing here
 * hears of them. Neither is a 503: that is something this server is known not to
 * have, and its own words say what.
 */
type Listener = (reference: string) => void;

const listeners = new Set<Listener>();
/** Reads somebody was told about. A list asked for again says it once. */
const told = new Set<string>();

/** Where a report goes. Offering to report that would go round for ever. */
const REPORTING = /^\/api\/v1\/account\/(tickets|crashes)$/;

export function onFault(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function answeredWith(
  status: number,
  { method, path, requestId }: { method: string; path: string; requestId: string },
): void {
  if (status < 500 || status === 503 || REPORTING.test(path)) return;
  if (method === "GET") {
    if (told.has(path)) return;
    told.add(path);
  }
  for (const listener of listeners) listener(requestId);
}
