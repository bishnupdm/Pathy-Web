"use client";

import { useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Which records the workspace is working on, and which step is open.
 *
 * Every one of them lives in the URL — `/registration?patient=…&visit=…` —
 * because **no step's state may exist only in memory** (Phase UI-13
 * acceptance 3, §S.6.1). A reload in the middle of a registration resumes
 * exactly where it was, and the link can be handed to a colleague at the
 * next counter.
 */
export interface WorkspaceParams {
  patient: string;
  visit: string;
  order: string;
  invoice: string;
  /** Unvalidated here — `resolveStep` decides what it means. */
  step: string;
}

const KEYS = ["patient", "visit", "order", "invoice", "step"] as const;

function read(params: URLSearchParams): WorkspaceParams {
  return {
    patient: params.get("patient") ?? "",
    visit: params.get("visit") ?? "",
    order: params.get("order") ?? "",
    invoice: params.get("invoice") ?? "",
    step: params.get("step") ?? "",
  };
}

const same = (a: WorkspaceParams, b: WorkspaceParams) => KEYS.every((key) => a[key] === b[key]);

/**
 * The URL as the workspace's only state, with one atomic writer.
 *
 * ## Why this is not five `useUrlFilter`s
 *
 * Placing an order sets **two** keys at once — the order id and the step —
 * and each write builds its new query string from the `useSearchParams`
 * value of the render it was called in. Two separate writes in one handler
 * would therefore both build on the same pre-write URL, and the second
 * would silently drop the first. One patch, one `replaceState`.
 *
 * ## Why `replaceState`
 *
 * Moving between steps of one registration is not navigation — it is the
 * same task — so it leaves no history entry to go back through, and the
 * screen is not remounted (which would discard the records it has fetched).
 * Next supports `replaceState` directly and syncs `useSearchParams` with it
 * (`node_modules/next/dist/docs/01-app/01-getting-started/04-linking-and-navigating.md`).
 *
 * Local state mirrors the URL so a click is answered immediately, and is
 * reconciled during render whenever the URL changes — the pattern
 * `usePaginatedList` and `useUrlFilter` both use, for the same reason: an
 * effect would render once with the stale value first.
 */
export function useWorkspaceParams(): [WorkspaceParams, (patch: Partial<WorkspaceParams>) => void] {
  const pathname = usePathname();
  const search = useSearchParams();

  const fromUrl = read(search);

  const [value, setValue] = useState<WorkspaceParams>(fromUrl);
  const [seen, setSeen] = useState<WorkspaceParams>(fromUrl);

  if (!same(seen, fromUrl)) {
    setSeen(fromUrl);
    setValue(fromUrl);
  }

  function update(patch: Partial<WorkspaceParams>): void {
    const next = { ...value, ...patch };
    setValue(next);

    const params = new URLSearchParams(search.toString());
    for (const key of KEYS) {
      // An empty value is absence, not an empty parameter: clearing the
      // workspace for the next patient leaves `/registration`.
      if (next[key] === "") params.delete(key);
      else params.set(key, next[key]);
    }

    const query = params.toString();
    window.history.replaceState(null, "", query === "" ? pathname : `${pathname}?${query}`);
  }

  return [value, update];
}
