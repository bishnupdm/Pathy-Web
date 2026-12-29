"use client";

import { useEffect, useRef, useState } from "react";

import { useAuth } from "@/lib/auth-context";
import { recordUncaught } from "@/lib/crashes";
import { onFault } from "@/lib/faults";
import { useToast } from "@/lib/use-toast";
import { problemOn, ReportProblem } from "./report-problem";
import type { Problem } from "./report-problem";

/**
 * What the application does when something of ours breaks and the screen is still
 * there (docs/UI_IMPLEMENTATION_PLAN.md §BK).
 *
 * The server failing raises a notice that offers to report it. The screen keeps
 * its own message and everything typed. An error no screen caught is recorded and
 * says nothing: there is nothing anybody could do about it.
 */
export function Faults() {
  const { user } = useAuth();
  const toast = useToast();
  const shown = useRef<string | null>(null);
  const [reporting, setReporting] = useState<Problem | null>(null);

  useEffect(
    () =>
      onFault((reference) => {
        // One at a time: a screen that asks for three things breaks three times.
        if (shown.current !== null) toast.dismiss(shown.current);
        const problem = problemOn(window.location.pathname, reference);
        shown.current = toast.show({
          tone: "error",
          message: "Something broke on our side",
          detail: "We have a record of it. Tell us what you were doing, and we will call you.",
          action: { label: "Report", onPress: () => setReporting(problem) },
        });
      }),
    [toast],
  );

  useEffect(() => {
    const onError = (event: ErrorEvent) => recordUncaught(event.error);
    const onRejection = (event: PromiseRejectionEvent) => recordUncaught(event.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return (
    <ReportProblem
      problem={reporting}
      phone={user?.phone ?? ""}
      onClose={() => setReporting(null)}
      onRaised={(ticket) => {
        setReporting(null);
        toast.success(`Ticket #${String(ticket.number)} is raised. We will call you.`);
      }}
    />
  );
}
