"use client";

import { useCallback, useEffect, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import type { Branding } from "@/features/document-templates/types";

/**
 * What the Lab account screen reads, and nothing more.
 *
 * It read three things — branding, the laboratory's branches and a head
 * count — until the branches list and the head count were removed from the
 * screen by explicit instruction. **A removed panel takes its request with
 * it**: a hook that kept fetching `/branches` and `/members` for nobody
 * would cost two round trips per visit and, worse, would go on refusing or
 * succeeding for reasons no longer visible anywhere.
 *
 * ## Permission gates the read, not just the render
 *
 * The rule `features/case-context/use-case.ts` follows: a request the server
 * would refuse is not issued at all, so a caller without `tenant:read` asks
 * for nothing and sees no card.
 */
export interface LabAccount {
  /** The laboratory's shared branding — `GET /branding` (docs/API.md §22). */
  branding: Branding | null;
  loading: boolean;
  error: string | null;
  /**
   * Adopt the row a write answered with.
   *
   * `PUT /branding` returns the saved branding, so the card hands it back
   * rather than the hook re-reading it: a second `GET` would be a round trip
   * to learn what the response already said, and a window in which the card
   * shows one thing and the hook another.
   */
  apply: (branding: Branding) => void;
  /** Ask again after a failure. */
  reload: () => void;
}

export function useLabAccount(can: (permission: string) => boolean): LabAccount {
  const canReadTenant = can("tenant:read");

  const [branding, setBranding] = useState<Branding | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(canReadTenant);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!canReadTenant) return;

    const controller = new AbortController();
    const { signal } = controller;

    void (async () => {
      try {
        const loaded = await apiData<Branding>("/api/v1/branding", { signal });
        if (signal.aborted) return;
        setBranding(loaded);
        setError(null);
      } catch (caught: unknown) {
        if (signal.aborted) return;
        setBranding(null);
        setError(
          caught instanceof ApiError
            ? caught.message
            : "This laboratory's account could not be loaded.",
        );
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    })();

    return () => {
      controller.abort();
    };
  }, [canReadTenant, attempt]);

  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    setAttempt((count) => count + 1);
  }, []);

  return { branding, loading, error, apply: setBranding, reload };
}
