"use client";

import Link from "next/link";
import { CheckCircle2, Printer, Receipt as ReceiptIcon, TestTubes, UserPlus } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { DescriptionList, Fact } from "@/components/ui/description-list";
import { Surface } from "@/components/ui/surface";
import { StatusBadge } from "@/components/status-badge";
import { patientName } from "@/features/patients/types";
import type { Patient, Visit } from "@/features/patients/types";
import { INVOICE_LABEL, INVOICE_TONE, isOutstanding } from "@/features/billing/types";
import type { Invoice } from "@/features/billing/types";
import { isPackageCharge } from "@/features/orders/types";
import type { Order } from "@/features/orders/types";

/**
 * What was registered, and what to do next — Phase UI-13.4.
 *
 * The moment an order is placed, a receptionist has four or five things left
 * to do and a patient waiting to be told what happens now. Before this, the
 * review simply changed shape underneath them: the Place button became an
 * invoice control and the tubes appeared, with nothing saying the thing had
 * worked, no number to read out, and the label sheet reachable only from the
 * head of a panel further down.
 *
 * ## Every figure is a record, and the ones that are not are absent
 *
 * The order number, the visit number, the identity and the time are read
 * from the records in the URL. The invoice block renders **only when an
 * invoice exists**, and the payment state is `invoices.status` — the
 * server's own conclusion, which is a CHECK constraint away from its
 * `paid_amount` (docs/DATABASE.md §2). Nothing here infers that money
 * arrived, and "not invoiced" is said as a fact rather than shown as a zero.
 *
 * The specimen count is the count of **specimen records**, which only a
 * caller holding `sample:read` has. Without that grant the figure is omitted
 * rather than guessed — the section below still derives what the order asks
 * for, and a count derived from the catalogue is not the same claim as a
 * count of tubes the laboratory holds.
 *
 * ## The actions are the records', not this component's
 *
 * Each one goes to the screen that owns the work: the label sheet
 * (`/samples/labels?orderId=`), the collection list
 * (`/samples?orderId=&status=ALL`), the order itself. Nothing is duplicated
 * here, no barcode is minted here — the labels render the server's own
 * `samples.barcode` — and the receipt is the browser printing the sheet
 * already on the page, which is **not** a stored document: a
 * server-rendered receipt PDF is class-B item B-18 (docs/DESIGN.md §S.9
 * D-1). Each action is gated on the grant its destination needs, so a
 * control that would land on a refusal is absent instead.
 */
export function RegistrationComplete({
  patient,
  visit,
  order,
  invoice,
  /** How many specimen records the order has, or null where unreadable. */
  specimenCount,
  onStartAnother,
}: {
  patient: Patient;
  visit: Visit;
  order: Order;
  invoice: Invoice | null;
  specimenCount: number | null;
  onStartAnother: () => void;
}) {
  const { can } = useAuth();

  /**
   * What was ordered, counted the way the patient would count it: a package
   * is one thing, and the zero-priced test lines it expands into are not
   * separate orders of anything.
   */
  const ordered = order.items.filter(
    (item) => isPackageCharge(item) || (item.testId !== null && item.packageId === null),
  );

  const canSeeSamples = can("sample:read");

  return (
    <Surface level="outline" as="section" aria-labelledby="registration-complete-heading">
      <div className="flex flex-wrap items-center justify-between gap-md border-b border-border bg-status-completed-bg px-xl py-md">
        <h2
          id="registration-complete-heading"
          className="flex items-center gap-sm text-card-title text-status-completed-fg"
        >
          <CheckCircle2 aria-hidden="true" className="size-5" />
          Registration complete
        </h2>

        <span className="font-mono text-body text-ink">{order.orderNumber}</span>
      </div>

      <div className="flex flex-col gap-lg px-xl py-lg">
        <DescriptionList columns={4}>
          <Fact label="Patient">{patientName(patient)}</Fact>
          <Fact label="Patient ID" mono>
            {patient.patientCode}
          </Fact>
          <Fact label="Visit" mono>
            {visit.visitNumber}
          </Fact>
          <Fact label="Registered" numeric>
            {formatDateTime(order.createdAt)}
          </Fact>
          <Fact label="Tests ordered" numeric>
            {String(ordered.length)}
          </Fact>
          {/* Omitted, not zeroed, for a caller who cannot read the records. */}
          {specimenCount === null ? null : (
            <Fact label="Specimens" numeric>
              {String(specimenCount)}
            </Fact>
          )}
          {/* Only when one exists, and then the server's own status. */}
          {invoice === null ? (
            <Fact label="Invoice">Not raised</Fact>
          ) : (
            <>
              <Fact label="Invoice" mono>
                {invoice.invoiceNumber}
              </Fact>
              <Fact label="Payment">
                <span className="flex flex-wrap items-center gap-sm">
                  <StatusBadge tone={INVOICE_TONE[invoice.status]} size="sm">
                    {INVOICE_LABEL[invoice.status]}
                  </StatusBadge>
                  {isOutstanding(invoice) ? (
                    <span className="text-caption text-ink-secondary" data-numeric>
                      {`${formatMoney(invoice.balanceAmount)} owed`}
                    </span>
                  ) : null}
                </span>
              </Fact>
            </>
          )}
        </DescriptionList>

        {/* What was ordered, named rather than only counted: it is what gets
            read back to the patient before they leave the counter. */}
        <p className="text-small text-ink-secondary">
          {ordered
            .map((item) => (isPackageCharge(item) ? item.package?.name : item.test?.name) ?? "Test")
            .join(" · ")}
        </p>

        <div className="flex flex-wrap items-center gap-md">
          {/* The browser printing the sheet that is already on this page.
              Offered only where there is an invoice to print, because the
              receipt is an invoice's receipt. */}
          {invoice === null ? null : (
            <Button
              type="button"
              icon={<ReceiptIcon aria-hidden="true" className="size-4" />}
              onClick={() => window.print()}
            >
              Print receipt
            </Button>
          )}

          {canSeeSamples ? (
            <Link href={`/samples/labels?orderId=${order.id}`}>
              {/* Secondary, deliberately. DESIGN.md asks for **one** obvious
                  primary action per page, and on a finished registration
                  that is the money — the patient is standing at the counter,
                  and the tubes are labelled by whoever draws them. */}
              <Button type="button" icon={<Printer aria-hidden="true" className="size-4" />}>
                Print labels
              </Button>
            </Link>
          ) : null}

          {canSeeSamples ? (
            /* The collection screen, narrowed to this order — `GET /samples`
               takes `orderId`, and `status=ALL` so a tube already drawn is
               still shown rather than leaving an empty list. */
            <Link
              href={`/samples?orderId=${order.id}&status=ALL`}
              className="text-small text-primary hover:underline"
            >
              <span className="flex items-center gap-xs">
                <TestTubes aria-hidden="true" className="size-4" />
                Go to sample collection
              </span>
            </Link>
          ) : null}

          {can("order:read") ? (
            <Link href={`/orders/${order.id}`} className="text-small text-primary hover:underline">
              View the order
            </Link>
          ) : null}

          <Button
            type="button"
            className="ml-auto"
            icon={<UserPlus aria-hidden="true" className="size-4" />}
            onClick={onStartAnother}
          >
            Start another registration
          </Button>
        </div>
      </div>
    </Surface>
  );
}
