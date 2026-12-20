"use client";

import { useState } from "react";
import { ChevronDown, FileDown, Printer, Settings2 } from "lucide-react";

import { ApiError, apiBlob } from "@/lib/api-client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem, MenuLabel } from "@/components/ui/menu";
import { BILL_PAGE_SIZES } from "./print-preference";
import type { BillPageSize } from "./print-preference";

/**
 * Print the bill, or open the server's rendering of it
 * (docs/UI_IMPLEMENTATION_PLAN.md §T.5, §T.6).
 *
 * ## Two ways to the same document
 *
 * **Print bill** prints the preview on the page, through the browser's own
 * pipeline and the `@media print` block in `globals.css`. It is instant and
 * needs nothing installed.
 *
 * **Open PDF** fetches `GET /invoices/:id/bill.pdf`, which renders the same
 * `BillDocument` through `BillHtmlService` and headless Chromium. It exists
 * because a browser print depends on the operator's page setup — margins,
 * headers, scale — and a counter printer loaded with A5 needs a document
 * whose geometry is fixed by the laboratory rather than by whoever last
 * used that machine.
 *
 * Neither composes anything: both render the one model the server
 * resolved, so they cannot say different things (§T.7 note 1).
 *
 * ## Why the PDF is not a link
 *
 * The endpoint needs an `Authorization` header and the access token lives
 * in a module variable rather than a cookie, so injected script cannot read
 * it (docs/API.md §9). A browser following an `<a href>` would send
 * neither. The bytes are fetched like any other call and handed to a new
 * tab as an object URL — the same arrangement `ReportPreviewButton` uses.
 *
 * ## It sits under the sheet
 *
 * It was in the page header until §T.9, beside "Record payment", "Amend
 * order" and "Cancel invoice" — three controls that act on the **invoice
 * record**. These two act on the **document**, and the document is on the
 * page: a print control attached to the thing it prints needs no label
 * explaining which artifact it means. The paper choice is a third control
 * rather than a buried menu item, because the stock is a setting an
 * operator changes and then wants to see — the read-out above the sheet is
 * what it writes to.
 *
 * ## 503 is a deployment fact, not a bad bill
 *
 * No Chromium configured means the render route answers 503, and it is
 * reported as such. "Something went wrong" would send a cashier looking at
 * the invoice, which is not where the problem is. The browser print still
 * works in that state, which is why it is the first item rather than the
 * second.
 */
export function BillPrintActions({
  invoiceId,
  pageSize,
  onPageSize,
}: {
  invoiceId: string;
  /** The stock this counter's printer is loaded with. */
  pageSize: BillPageSize;
  onPageSize: (next: BillPageSize) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ tone: "warning" | "error"; message: string } | null>(
    null,
  );

  async function openPdf() {
    setBusy(true);
    setFailure(null);

    try {
      // The stock travels on the request. The server renders the same
      // document on it — only `@page` moves — so a bill printed on A4 and
      // one printed on A5 say the same thing.
      const blob = await apiBlob(`/api/v1/invoices/${invoiceId}/bill.pdf?pageSize=${pageSize}`);
      const url = URL.createObjectURL(blob);

      window.open(url, "_blank", "noopener");

      // Revoked once the new tab has had time to read it. Revoking
      // immediately races the tab that is loading it; never revoking leaks
      // the whole PDF for the life of the page.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (caught) {
      setFailure(
        caught instanceof ApiError && caught.status === 503
          ? {
              tone: "warning",
              // The request was fine and a dependency was not. Said plainly,
              // with what still works.
              message: `${caught.message} The browser print still works.`,
            }
          : {
              tone: "error",
              message:
                caught instanceof ApiError
                  ? caught.message
                  : "Could not render this bill as a PDF.",
            },
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-sm">
      <div className="flex flex-wrap items-center gap-sm">
        <Button
          type="button"
          variant="primary"
          icon={<Printer aria-hidden="true" className="size-4" />}
          onClick={() => window.print()}
        >
          Print
        </Button>

        <Button
          type="button"
          variant="secondary"
          icon={<FileDown aria-hidden="true" className="size-4" />}
          loading={busy}
          loadingLabel="Rendering…"
          onClick={() => void openPdf()}
        >
          Open PDF
        </Button>

        {/* The paper, not a layout choice. It changes `@page` and the
          preview's width, and nothing about what the bill says. */}
        <Menu
          label="Print settings"
          trigger={
            <span className="flex items-center gap-xs">
              <Settings2 aria-hidden="true" className="size-4" />
              Print settings
              <ChevronDown aria-hidden="true" className="size-3.5" />
            </span>
          }
        >
          <MenuLabel>Paper</MenuLabel>
          {BILL_PAGE_SIZES.map((size) => (
            <MenuItem key={size} onSelect={() => onPageSize(size)}>
              {size === pageSize ? `${size} ✓` : size}
            </MenuItem>
          ))}
        </Menu>
      </div>

      {failure ? (
        <Alert tone={failure.tone} className="max-w-120">
          {failure.message}
        </Alert>
      ) : null}
    </div>
  );
}
