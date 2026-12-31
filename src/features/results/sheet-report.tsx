"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { Printer } from "lucide-react";

import { apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { printPdf } from "@/lib/print-pdf";
import { useApi } from "@/lib/use-api";
import { useToast } from "@/lib/use-toast";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Order } from "@/features/orders/types";
import { ReleaseDialog } from "@/features/reports/release-dialog";
import { ReportActions } from "@/features/reports/report-actions";
import { REPORT_LABEL, REPORT_TONE, renderFailure, reportCoverage } from "@/features/reports/types";
import type { RenderFailure, Report, ReportDetail } from "@/features/reports/types";
import type { SignedOff } from "./types";

/** Two of them share the row there. */
const ON_A_PHONE = "max-tablet:flex-1 max-tablet:px-md";

/**
 * What comes after submitting: release the case's report, and print it —
 * docs/UI_IMPLEMENTATION_PLAN.md §Z.8.
 *
 * It takes the place of `Save draft` and submit once there is nothing left to
 * send. The report is the **case's**, so the question before releasing names the
 * tests that are not on it yet.
 *
 * Printing puts the report in somebody's hand, so one that is not released is
 * released first, in the same question. That is what keeps a critical value
 * nobody was told about from leaving on paper: the server refuses the release.
 *
 * The server makes the report again as it releases it, so one made earlier does not
 * go out without the tests submitted since.
 */
export function SheetReport({
  orderId,
  test,
  signed,
  onReleased,
  next,
}: {
  orderId: string;
  /** This sheet's test, for saying what is empty on it. */
  test: string;
  signed: SignedOff;
  /** The sheet's own values are released with it, so the page reads them again. */
  onReleased: () => void;
  /** The way to the case's next test, which comes before the report while there is one. */
  next: ReactNode;
}) {
  const { can } = useAuth();
  const toast = useToast();
  const [asking, setAsking] = useState<"release" | "print" | null>(null);
  const [busy, setBusy] = useState<"release" | "print" | null>(null);
  const [failure, setFailure] = useState<RenderFailure | null>(null);

  const order = `/api/v1/orders/${orderId}`;
  const { data, loading, replace } = useApi<ReportDetail | null>(`${order}/report`);
  const items = useApi<Order>(can("order:read") ? order : null).data?.items ?? [];

  if (loading) return <Skeleton className="ml-auto h-(--control-height-desktop) w-70" />;
  // Not known, which is not the same as none.
  if (data === undefined) return next;

  const report = data?.report ?? null;
  const released = report?.status === "RELEASED";
  // Submitted or corrected since the report went out.
  const leftOut =
    released && signed.newest !== null && signed.newest > (report.releasedAt ?? signed.newest);
  const releasable =
    !released && can("report:release") && (report !== null || can("report:generate"));
  const missing = reportCoverage(items).outstanding;

  async function print(made: Report) {
    setBusy("print");
    try {
      await printPdf(`/api/v1/reports/${made.id}/versions/${made.currentVersionId ?? ""}/pdf`);
    } catch (caught) {
      setFailure(renderFailure(caught, "Could not print the report. Check the connection."));
    } finally {
      setBusy(null);
    }
  }

  async function release() {
    setBusy("release");
    setFailure(null);

    try {
      const made =
        report ?? (await apiData<ReportDetail>(`${order}/report`, { method: "POST" })).report;

      const gone = await apiData<ReportDetail>(`/api/v1/reports/${made.id}/release`, {
        method: "POST",
        body: {},
      });
      replace(() => gone);
      onReleased();
      toast.success("Report released", gone.report.reportNumber);
      setAsking(null);
      if (asking === "print") await print(gone.report);
    } catch (caught) {
      const refusal = renderFailure(caught, "Check the connection and try again.");
      setFailure(
        refusal.tone === "error" ? { ...refusal, title: "The report was not released" } : refusal,
      );
    } finally {
      setBusy(null);
    }
  }

  function ask(what: "release" | "print") {
    setFailure(null);
    setAsking(what);
  }

  return (
    <>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-sm max-tablet:w-full">
        {/* Only what the buttons beside it do not already say. */}
        {leftOut ? (
          <StatusBadge tone="rejected">Not on the released report</StatusBadge>
        ) : report?.status === "AMENDED" ? (
          <StatusBadge tone={REPORT_TONE.AMENDED}>{REPORT_LABEL.AMENDED}</StatusBadge>
        ) : released || releasable ? null : (
          <StatusBadge tone="verification">Not released</StatusBadge>
        )}

        {released ? (
          <LinkButton href={`/reports/${report.id}`} className={ON_A_PHONE}>
            Open report
          </LinkButton>
        ) : null}

        {leftOut ? (
          <ReportActions report={report} onChanged={(changed) => replace(() => changed)} />
        ) : releasable || released ? (
          <Button
            type="button"
            variant={released && missing.length === 0 ? "primary" : "secondary"}
            icon={<Printer aria-hidden="true" className="size-4" />}
            loading={busy === "print"}
            loadingLabel="Preparing…"
            onClick={() => {
              if (!released) return ask("print");
              setFailure(null);
              void print(report);
            }}
            className={ON_A_PHONE}
          >
            Print report
          </Button>
        ) : null}

        {releasable ? (
          <Button
            type="button"
            // The next test comes first while the case has one.
            variant={missing.length > 0 ? "secondary" : "primary"}
            onClick={() => ask("release")}
            className={ON_A_PHONE}
          >
            Release report
          </Button>
        ) : null}

        {next}
      </div>

      {/* The question says it while it is open. */}
      {failure && asking === null ? (
        <Alert tone={failure.tone} title={failure.title} className="w-full">
          {failure.message}
        </Alert>
      ) : null}

      <ReleaseDialog
        open={asking !== null}
        number={report?.reportNumber ?? null}
        printing={asking === "print"}
        busy={busy === "release"}
        error={failure?.message ?? null}
        onConfirm={() => void release()}
        onClose={() => setAsking(null)}
      >
        {missing.length > 0 || signed.empty > 0 ? (
          <Alert tone="warning" title="Not complete yet">
            {missing.length > 0 ? <p>Not on this report: {missing.join(", ")}.</p> : null}
            {signed.empty > 0 ? (
              <p>
                {signed.empty} {signed.empty === 1 ? "value" : "values"} left empty in {test}.
              </p>
            ) : null}
            <p>Adding them after the release takes an amendment with a reason.</p>
          </Alert>
        ) : null}
      </ReleaseDialog>
    </>
  );
}
