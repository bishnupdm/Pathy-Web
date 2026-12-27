"use client";

import { useState } from "react";
import { FileText } from "lucide-react";

import { formatDay } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { openPdf } from "@/lib/open-pdf";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { reasonOf } from "@/features/profile/steps";
import type { PlatformInvoice } from "./types";
import { PAID } from "./words";

/** What has been paid. The one still to pay is at the top of the page. */
export function PlanInvoices({ invoices }: { invoices: readonly PlatformInvoice[] }) {
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function open(id: string): Promise<void> {
    setOpening(id);
    setError(null);
    try {
      await openPdf(`/api/v1/account/plan/invoices/${id}/pdf`);
    } catch (caught) {
      setError(reasonOf(caught));
    } finally {
      setOpening(null);
    }
  }

  const columns: Column<PlatformInvoice>[] = [
    {
      key: "number",
      header: "Invoice",
      render: (row) => <span className="font-medium whitespace-nowrap">{row.number}</span>,
    },
    {
      key: "plan",
      header: "Plan",
      render: (row) => (
        <span className="whitespace-nowrap">
          {row.planName}, {PAID[row.cycle]}
        </span>
      ),
    },
    {
      key: "period",
      header: "Covers",
      render: (row) => (
        <span className="whitespace-nowrap">
          {formatDay(row.periodStartsAt)} to {formatDay(row.periodEndsAt)}
        </span>
      ),
    },
    {
      key: "paid",
      header: "Paid on",
      render: (row) => <span className="whitespace-nowrap">{formatDay(row.paidAt)}</span>,
    },
    { key: "total", header: "Amount", numeric: true, render: (row) => formatMoney(row.total) },
    {
      key: "pdf",
      header: <span className="sr-only-label">PDF</span>,
      render: (row) => (
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Open ${row.number ?? "the invoice"} as a PDF`}
          icon={<FileText aria-hidden="true" className="size-4" />}
          loading={opening === row.id}
          onClick={() => void open(row.id)}
        >
          PDF
        </Button>
      ),
    },
  ];

  return (
    <section aria-labelledby="invoices" className="flex flex-col gap-lg">
      <h2 id="invoices" className="text-section-title text-ink">
        Invoices
      </h2>
      {error ? <Alert tone="error">{error}</Alert> : null}
      <DataTable
        caption="Invoices you have paid"
        columns={columns}
        rows={invoices.filter((invoice) => invoice.status === "PAID")}
        rowKey={(row) => row.id}
        emptyState={
          <EmptyState title="No invoices yet" description="One is made each time you pay." />
        }
      />
    </section>
  );
}
