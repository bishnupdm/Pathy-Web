"use client";

import { useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** A refusal because the stored sheet is no longer the one on this screen. */
export const isStale = (caught: unknown): boolean =>
  caught instanceof ApiError && caught.status === 409;

/**
 * Somebody else changed the sheet first (docs/UI_UX.md §13.4).
 *
 * Neither answer loses anything by itself: what was typed stays on the screen
 * until one is chosen, and `Keep what I typed` saves nothing, it only lets the
 * next save replace a version this person has now been told about.
 */
export function StaleSheet<S>({
  reason,
  path,
  onTheirs,
  onMine,
}: {
  /** The server's own words: what changed, and to what. */
  reason: string;
  /** Where the sheet is read from. */
  path: string;
  onTheirs: (latest: S) => void;
  onMine: (latest: S) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function choose(apply: (latest: S) => void) {
    setBusy(true);
    setFailed(false);
    try {
      apply(await apiData<S>(path));
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <Alert tone="error" title="Not saved">
      <p>{reason}</p>
      <div className="mt-md flex flex-wrap gap-sm">
        <Button type="button" size="sm" disabled={busy} onClick={() => void choose(onTheirs)}>
          Show the saved version
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => void choose(onMine)}
        >
          Keep what I typed
        </Button>
      </div>
      {failed ? <p className="mt-sm">Could not load the saved version. Try again.</p> : null}
    </Alert>
  );
}
