"use client";

import { useEffect, useState } from "react";

import { signedIn } from "@/lib/api-client";
import { recordCrash } from "@/lib/crashes";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { problemOn, ReportProblem } from "./report-problem";
import type { Problem } from "./report-problem";

/**
 * What stands where a screen stopped working — docs/DESIGN.md §49, §81.
 *
 * A way out first, then a way to say so. It is recorded by itself, so reporting
 * only adds what somebody was doing and where to call them. The error's own words
 * are never shown or sent: they can carry a name, an identifier or a query.
 *
 * It uses nothing the application provides, because at the root there is nothing.
 */
export function CrashScreen({
  error,
  onRetry,
  phone = "",
  labId = null,
}: {
  error: Error & { digest?: string };
  onRetry: () => void;
  phone?: string;
  labId?: string | null;
}) {
  // Part of the page did not arrive: the connection dropped, or the software was
  // updated while this was open. Only loading it again helps.
  const missing = error.name === "ChunkLoadError";
  const [mayReport] = useState(() => !missing && signedIn());
  const [reference, setReference] = useState<string | null>(null);
  const [reporting, setReporting] = useState<Problem | null>(null);
  const [ticket, setTicket] = useState<number | null>(null);

  useEffect(() => {
    console.error(error);
    let here = true;
    void recordCrash(error).then((said) => {
      if (here) setReference(said);
    });
    return () => {
      here = false;
    };
  }, [error]);

  return (
    <div className="flex max-w-(--measure-prose) flex-col gap-lg">
      <div role="alert">
        <h1 className="text-page-title text-ink">
          {missing ? "This page did not load fully" : "This screen stopped working"}
        </h1>
        <p className="mt-sm text-body text-ink-secondary">
          {missing
            ? "The connection dropped, or the software was just updated. Load the page again."
            : "What you had already saved is safe. Anything you were still typing here has to be typed again."}
        </p>
      </div>

      {ticket === null ? null : (
        <Alert tone="success">Ticket #{ticket} is raised. We will call you.</Alert>
      )}

      <div className="flex flex-wrap gap-md">
        <Button variant="primary" onClick={missing ? () => window.location.reload() : onRetry}>
          {missing ? "Load again" : "Try again"}
        </Button>
        {mayReport && ticket === null ? (
          <Button onClick={() => setReporting(problemOn(window.location.pathname, reference))}>
            Report
          </Button>
        ) : null}
      </div>

      {reference ? (
        <p className="text-small text-ink-muted">
          We have a record of this:{" "}
          <span className="font-mono wrap-anywhere">
            {[labId, reference].filter(Boolean).join(" · ")}
          </span>
        </p>
      ) : null}

      <ReportProblem
        problem={reporting}
        phone={phone}
        onClose={() => setReporting(null)}
        onRaised={(raised) => {
          setReporting(null);
          setTicket(raised.number);
        }}
      />
    </div>
  );
}
