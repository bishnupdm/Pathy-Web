"use client";

import { useEffect } from "react";

import { useAuth } from "@/lib/auth-context";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";

/**
 * The authenticated area's error boundary — docs/DESIGN.md §49, §81.
 *
 * There was none: an uncaught render error replaced the whole application
 * with Next.js's default screen, taking the navigation with it, so the only
 * way out was the browser's back button.
 *
 * ## It never shows internal detail
 *
 * `docs/API.md` §4 says a 5xx body carries no internal detail, and the same
 * reasoning applies to a crash: a stack trace or a message lifted from an
 * exception can carry a query, an identifier or a path. What a support
 * conversation actually needs is the digest, which Next.js assigns and the
 * server logs — so that is the only thing shown.
 *
 * ## The reference names the laboratory as well as the crash
 *
 * Next.js assigns the digest and the server logs it, which answers *which
 * crash*. It says nothing about *whose*, and in a multi-tenant system that
 * is the first thing a support conversation has to establish — the same
 * reason every server log line now carries the Lab ID
 * (`common/http/lab-id.ts`). So both are quoted, and a laboratory reporting
 * a broken screen hands over one string that identifies them and it.
 *
 * ## Recovery before explanation
 *
 * §81 asks for a way out, not an apology. `reset()` re-renders the segment
 * without a full page load, which recovers a transient failure while
 * keeping the session — the access token lives in memory, so a reload would
 * cost a silent refresh round trip.
 */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // Safe here: `AuthProvider` is mounted in the root layout, which renders
  // above every route-segment error boundary. A crash inside the layout
  // itself is Next.js's `global-error`, not this component.
  const { user } = useAuth();
  const labId = user?.activeTenant?.tenantCode ?? null;

  useEffect(() => {
    // The browser console is the only sink available here; the server has
    // already logged this with its own request id.
    console.error(error);
  }, [error]);

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Something went wrong"
        description="This screen could not be displayed. Nothing you were working on has been sent."
      />

      <Alert
        tone="error"
        title="The screen failed to load"
        action={
          <Button type="button" variant="primary" onClick={reset}>
            Try again
          </Button>
        }
      >
        If it keeps happening, tell an administrator
        {error.digest === undefined && labId === null ? null : (
          <>
            {" and quote reference "}
            <span className="font-mono">{[labId, error.digest].filter(Boolean).join(" · ")}</span>
          </>
        )}
        .
      </Alert>
    </div>
  );
}
