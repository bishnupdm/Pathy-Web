"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * The shell's right sidebar — a slot, not a component
 * (docs/UI_IMPLEMENTATION_PLAN.md §T.11).
 *
 * ## Why it lives in the shell
 *
 * The bill's context rail began as a third grid column inside the page
 * (§T.8), which meant it scrolled away with the page, could never be taller
 * than its own content, and had to negotiate width with the two columns
 * beside it at every breakpoint. A sidebar does none of that: it is pinned
 * beside `main`, it is the full height of the content area, and it scrolls
 * on its own.
 *
 * It is a **slot** because only some screens have one. An outlet that
 * nothing has claimed renders nothing at all, so every other page in the
 * application is byte-for-byte unaffected — no empty column, no stray
 * border, no landmark announced to a screen reader.
 *
 * ## How it is claimed
 *
 * A screen calls `useRightPanel()`, which registers a claim for as long as
 * that screen is mounted and hands back the host element to render into.
 * The first pass returns null (the outlet is not in the DOM yet), the
 * claim mounts it, and the ref callback publishes the node — so a caller
 * renders its panel on the second pass. That is one extra pass on one
 * route, and it is what keeps the outlet absent everywhere else.
 *
 * The claim is a **count** rather than a flag: two screens overlapping for
 * a frame during a route change must not leave the outlet unmounted while
 * one of them still wants it.
 *
 * ## What it does not do
 *
 * It does not style, size or label the panel. The screen's own component
 * carries its width, its landmark and its collapse state — this is a place
 * to put one, and the width of the sidebar is simply the width of whatever
 * was put there.
 */

interface RightPanelSlot {
  host: HTMLElement | null;
  setHost: (element: HTMLElement | null) => void;
  claims: number;
  claim: () => () => void;
}

const RightPanelContext = createContext<RightPanelSlot | null>(null);

export function RightPanelProvider({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [claims, setClaims] = useState(0);

  const claim = useCallback(() => {
    setClaims((count) => count + 1);
    return () => setClaims((count) => count - 1);
  }, []);

  // `setHost` is a `useState` setter and `claim` is a `useCallback`, so the
  // only thing that moves this identity is a real change of state. The ref
  // callback below therefore keeps the same identity across renders and is
  // not detached and re-attached on every pass.
  const value = useMemo<RightPanelSlot>(
    () => ({ host, setHost, claims, claim }),
    [host, claims, claim],
  );

  return <RightPanelContext.Provider value={value}>{children}</RightPanelContext.Provider>;
}

/**
 * Where the panel is rendered: beside `main`, below the header, against the
 * window's right edge.
 *
 * `no-print` because it is navigation furniture around a document, and
 * `empty:hidden` because a screen that claimed the slot and then failed to
 * load has nothing to put in it — a bare bordered column would be the
 * visible remains of a panel that does not exist.
 */
export function RightPanelOutlet() {
  const slot = useContext(RightPanelContext);
  const claims = slot?.claims ?? 0;
  const publish = slot?.setHost;

  /**
   * The ref callback, as a local rather than `slot.setHost` passed
   * straight through.
   *
   * `react-hooks/refs` reads a property handed to `ref=` as a ref value
   * and then objects to every other read of that object during render.
   * The indirection is what tells it this is an ordinary callback — and
   * `publish` is a `useState` setter, so the identity is stable and the
   * ref is not detached and re-attached on every pass.
   */
  const attach = useCallback(
    (element: HTMLDivElement | null) => {
      publish?.(element);
    },
    [publish],
  );

  if (claims === 0) return null;

  return (
    <div
      ref={attach}
      className="no-print flex min-h-0 flex-none overflow-y-auto border-l border-border bg-surface empty:hidden"
    />
  );
}

/**
 * Claim the right sidebar for this screen, and get somewhere to render.
 *
 * Returns null until the outlet exists. Pair it with `createPortal`:
 *
 *     const host = useRightPanel();
 *     … host ? createPortal(<MyPanel />, host) : null
 */
export function useRightPanel(): HTMLElement | null {
  const slot = useContext(RightPanelContext);
  const claim = slot?.claim;

  useEffect(() => {
    if (claim === undefined) return;
    return claim();
  }, [claim]);

  return slot?.host ?? null;
}

/** Re-exported so a caller needs one import rather than two. */
export { createPortal };
