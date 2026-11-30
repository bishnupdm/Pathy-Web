"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/status-badge";
import { REPORT_LABEL, REPORT_TONE } from "./types";
import type { ReportDetail } from "./types";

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
 */
export function OrderReportButton({ orderId }: { orderId: string }) {
  const { can } = useAuth();

  const [detail, setDetail] = useState<ReportDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    apiData<ReportDetail | null>(`/api/v1/orders/${orderId}/report`)
      .then((loaded) => {
        if (!active) return;
        setDetail(loaded);
        setLoading(false);
      })
      .catch(() => {
        // A failure here should not break the order screen: the report is
        // one panel on it, and the rest of the page is still useful.
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [orderId]);

  async function generate() {
    setBusy(true);
    setError(null);

    try {
      setDetail(
        await apiData<ReportDetail>(`/api/v1/orders/${orderId}/report`, { method: "POST" }),
      );
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "Could not generate a report for this order.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (loading || !can("report:read")) return null;

  return (
    <span className="flex flex-col items-end gap-xs">
      {detail === null ? (
        can("report:generate") ? (
          <Button type="button" disabled={busy} onClick={() => void generate()}>
            {busy ? "Generating…" : "Generate report"}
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

      {error ? (
        <span role="alert" className="max-w-[320px] text-right text-caption text-error">
          {error}
        </span>
      ) : null}
    </span>
  );
}
