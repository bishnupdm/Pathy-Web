"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/status-badge";
import { REPORT_LABEL, REPORT_TONE, renderFailure } from "./types";
import type { RenderFailure, ReportDetail } from "./types";

/**
 * The report for one order, from the order screen — docs/PHASES.md Phase
 * 12.2.
 *
 * Three states and three things to do, and which one shows is decided by
 * the server's answer rather than guessed from the order's status:
 *
 * - **No report yet** — generate one, which renders what has been verified.
 * - **Generated or amended** — open the report screen, where it is released.
 * - **Released** — show the number and let somebody open it.
 *
 * Generating is deliberately *not* a silent action behind a link: it renders
 * a PDF, takes a second or two, and can refuse because nothing has been
 * verified yet. So it is a button that says what happened.
 *
 * ## A missing renderer is not a failed request
 *
 * Rendering needs Chromium, and without one the server answers **503**. That
 * reads as "the renderer is unavailable" rather than as an error in the
 * order, because the two have different people fixing them
 * (docs/UI_IMPLEMENTATION_PLAN.md UI-9 task 6).
 */
export function OrderReportButton({ orderId }: { orderId: string }) {
  const { can } = useAuth();

  const toast = useToast();
  const [detail, setDetail] = useState<ReportDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<RenderFailure | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    apiData<ReportDetail | null>(`/api/v1/orders/${orderId}/report`, {
      signal: controller.signal,
    })
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setDetail(loaded);
        setLoading(false);
      })
      .catch(() => {
        // A failure here should not break the order screen: the report is
        // one panel on it, and the rest of the page is still useful.
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [orderId]);

  async function generate() {
    setBusy(true);
    setFailure(null);

    try {
      const generated = await apiData<ReportDetail>(`/api/v1/orders/${orderId}/report`, {
        method: "POST",
      });
      setDetail(generated);
      // Generated is not released: the toast says which, because the
      // document has not gone anywhere yet (docs/DESIGN.md §46).
      toast.success(
        "Report generated — it still has to be released",
        generated.report.reportNumber,
      );
    } catch (caught) {
      setFailure(renderFailure(caught, "Could not generate a report for this order."));
    } finally {
      setBusy(false);
    }
  }

  if (loading || !can("report:read")) return null;

  return (
    <span className="flex flex-col items-end gap-xs">
      {detail === null ? (
        can("report:generate") ? (
          <Button
            type="button"
            loading={busy}
            loadingLabel="Generating…"
            onClick={() => void generate()}
          >
            Generate report
          </Button>
        ) : null
      ) : (
        <Link href={`/reports/${detail.report.id}`}>
          <Button type="button">
            <StatusBadge tone={REPORT_TONE[detail.report.status]}>
              {REPORT_LABEL[detail.report.status]}
            </StatusBadge>
            <span className="font-mono">{detail.report.reportNumber}</span>
          </Button>
        </Link>
      )}

      {failure ? (
        <Alert tone={failure.tone} title={failure.title} className="max-w-100 text-left">
          {failure.message}
        </Alert>
      ) : null}
    </span>
  );
}
