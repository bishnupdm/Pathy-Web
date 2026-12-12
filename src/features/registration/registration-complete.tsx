"use client";

import Link from "next/link";
import { ArrowRight, CheckCheck, TestTubes, UserPlus, Wallet } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import { StatusBadge } from "@/components/status-badge";
import { patientName } from "@/features/patients/types";
import type { Patient } from "@/features/patients/types";
import { INVOICE_LABEL, INVOICE_TONE, isOutstanding } from "@/features/billing/types";
import type { Invoice } from "@/features/billing/types";
import { ORDER_LABEL, ORDER_TONE } from "@/features/orders/types";
import type { Order } from "@/features/orders/types";
import { SPECIMEN_STAGE_LABEL, closeDestination, primaryAction } from "./registration-status";
import type { PrimaryAction, SpecimenStage, SpecimenTally } from "./registration-status";

/** The badge tone each specimen stage takes, from the business palette (§6). */
const SPECIMEN_TONE: Record<
  Exclude<SpecimenStage, "unknown">,
  "neutral" | "pending" | "processing" | "completed"
> = {
  none: "neutral",
  awaiting: "pending",
  partial: "processing",
  collected: "completed",
};

/**
 * What was registered, and what the counter does next — Phase UI-13.4,
 * reworked in UI-13.6.
 *
 * ## Four statuses, never one
 *
 * Registration, order, payment and specimens are shown as four independent
 * badges because they are four independent facts. The order is confirmed and
 * the registration is complete the moment the order exists; whether the
 * money has arrived and whether anybody has drawn a tube are separate
 * questions with separate answers. A single rolled-up "status" here would
 * tell a receptionist that an unpaid registration is unfinished, which is
 * the opposite of the rule: payment gates nothing clinical (§Q.10 safety
 * rule 6).
 *
 * ## Identity is stated once
 *
 * Name, patient id, order number and the moment — the four things somebody
 * reads back to the patient. Everything else about the patient and the visit
 * lives in the section below, and the bar at the foot carries the
 * identifiers. This panel deliberately does not repeat sex, age, mobile,
 * branch or referrer.
 *
 * ## The primary action follows the work, not the money
 *
 * With a tube still waiting, the next operational act at a pathology desk is
 * getting the patient to the collection room — so **Go to Sample
 * Collection** is the primary and **Record Payment** sits beside it as the
 * secondary. `primaryAction` decides, and once nothing is waiting it
 * promotes whichever of the other two is real. Every control is gated on the
 * grant its destination needs, so one that would land on a refusal is absent
 * rather than disabled.
 *
 * ## Closing and starting again are two different endings (UI-13.7)
 *
 * The panel offered three ways forward and no way *out*: every control
 * either moved the work along or started the next patient, so a receptionist
 * who was simply finished with this one had nothing to press and left by the
 * navigation rail. **Close Registration** is that control, and the
 * distinction from **Start Another Registration** is stated in the panel
 * rather than left to be inferred from two similar labels:
 *
 * - **Close Registration** leaves the screen. `closeDestination` picks the
 *   first list this caller may open, and the row says in words that nothing
 *   is cancelled on the way out.
 * - **Start Another Registration** stays here and clears the counter.
 *
 * Neither writes anything. Closing in particular does not cancel the order
 * or the invoice, does not mark a specimen collected and does not record a
 * payment — there is no request behind it at all, which is what makes it
 * safe to put beside the two that do have one.
 *
 * It is held back until the primary action is settled, for the same reason
 * `Record Payment` is: a row that gains a control and then rearranges itself
 * moves the thing somebody is reaching for.
 */
export function RegistrationComplete({
  patient,
  order,
  invoice,
  /** The specimen tally, or null for a caller who cannot read the records. */
  tally,
  stage,
  specimensPending,
  onRecordPayment,
  onStartAnother,
}: {
  patient: Patient;
  order: Order;
  invoice: Invoice | null;
  tally: SpecimenTally | null;
  stage: SpecimenStage;
  /** The specimen read is still in flight — see `primaryAction`. */
  specimensPending: boolean;
  /** Open the payment drawer the billing section owns. */
  onRecordPayment: () => void;
  onStartAnother: () => void;
}) {
  const { can } = useAuth();

  const canReadSamples = can("sample:read");
  const canTakePayment = can("payment:create");
  const owing = invoice !== null && isOutstanding(invoice);

  const primary: PrimaryAction = primaryAction({
    stage,
    pending: specimensPending,
    canReadSamples,
    invoice,
    canTakePayment,
  });

  const collectionHref = `/samples?orderId=${order.id}&status=ALL`;
  /** Where leaving lands — a route this caller holds a grant for. */
  const closeHref = closeDestination(can);

  return (
    <Surface level="outline" as="section" aria-labelledby="registration-complete-heading">
      {/* One quiet band, not a banner: a completed registration is the
          ordinary outcome, and the figure worth reading is the order
          number beside it. */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-lg gap-y-xs border-b border-border bg-status-completed-bg px-xl py-md">
        <h2 id="registration-complete-heading" className="text-card-title text-status-completed-fg">
          Order placed successfully
        </h2>
        <span className="font-mono text-body text-ink">{order.orderNumber}</span>
      </div>

      <div className="flex flex-col gap-md px-xl py-md">
        {/* Identity, once: what gets read back across the counter. */}
        <p className="flex flex-wrap items-baseline gap-x-md gap-y-xs">
          <span className="text-body text-ink">{patientName(patient)}</span>
          <span className="font-mono text-caption text-ink-secondary">{patient.patientCode}</span>
          <span className="text-caption text-ink-muted" data-numeric>
            {formatDateTime(order.createdAt)}
          </span>
        </p>

        {/* Four facts, four badges. Each label is spelled out beside its
            badge so none of them can be read as the status of the whole. */}
        <dl className="flex flex-wrap items-center gap-x-xl gap-y-sm">
          <Status label="Registration">
            <StatusBadge tone="completed" size="sm">
              Completed
            </StatusBadge>
          </Status>

          <Status label="Order">
            <StatusBadge tone={ORDER_TONE[order.status]} size="sm">
              {ORDER_LABEL[order.status]}
            </StatusBadge>
          </Status>

          <Status label="Payment">
            {invoice === null ? (
              <StatusBadge tone="neutral" size="sm">
                Not invoiced
              </StatusBadge>
            ) : (
              <span className="flex flex-wrap items-center gap-sm">
                <StatusBadge tone={INVOICE_TONE[invoice.status]} size="sm">
                  {INVOICE_LABEL[invoice.status]}
                </StatusBadge>
                {owing ? (
                  <span className="text-caption text-ink-secondary" data-numeric>
                    {`${formatMoney(invoice.balanceAmount)} owed`}
                  </span>
                ) : null}
              </span>
            )}
          </Status>

          {/* Omitted entirely rather than guessed: a caller without
              `sample:read` was never told how many tubes exist. */}
          {stage === "unknown" ? null : (
            <Status label="Specimens">
              <span className="flex flex-wrap items-center gap-sm">
                <StatusBadge tone={SPECIMEN_TONE[stage]} size="sm">
                  {SPECIMEN_STAGE_LABEL[stage]}
                </StatusBadge>
                {tally === null || tally.total === 0 ? null : (
                  <span className="text-caption text-ink-secondary" data-numeric>
                    {`${String(tally.drawn)} of ${String(tally.total)} drawn`}
                  </span>
                )}
              </span>
            </Status>
          )}
        </dl>

        <div className="flex flex-wrap items-center gap-md">
          {/* The next operational act. Only ever one of the three is
              primary — `primaryAction` decides which, and offers none at
              all until it knows whether a tube is waiting. */}
          {primary === "waiting" ? (
            <p className="text-small text-ink-muted" role="status">
              Checking what the laboratory needs next…
            </p>
          ) : null}
          {primary === "collect" ? (
            <Link href={collectionHref}>
              <Button
                type="button"
                variant="primary"
                icon={<TestTubes aria-hidden="true" className="size-4" />}
              >
                Go to Sample Collection
              </Button>
            </Link>
          ) : null}

          {primary === "pay" ? (
            <Button
              type="button"
              variant="primary"
              icon={<Wallet aria-hidden="true" className="size-4" />}
              onClick={onRecordPayment}
            >
              Record Payment
            </Button>
          ) : null}

          {primary === "next" ? (
            <Button
              type="button"
              variant="primary"
              icon={<UserPlus aria-hidden="true" className="size-4" />}
              onClick={onStartAnother}
            >
              Start Another Registration
            </Button>
          ) : null}

          {/* The money, one step quieter while a tube is still waiting —
              accessible, never in the way, and never a gate. Held back
              until the primary is settled, so the row never offers two
              controls and then rearranges them. */}
          {(primary === "collect" || primary === "next") && owing && canTakePayment ? (
            <Button
              type="button"
              icon={<Wallet aria-hidden="true" className="size-4" />}
              onClick={onRecordPayment}
            >
              Record Payment
            </Button>
          ) : null}

          {/* Out. Secondary, never primary: finishing with this patient is
              an ordinary outcome but it is not the laboratory's next act,
              and the clinical work keeps the bright control. It writes
              nothing — there is no request behind it — so it is as safe
              beside the other two as it looks. */}
          {primary === "waiting" ? null : (
            <Link href={closeHref}>
              <Button
                type="button"
                variant="secondary"
                icon={<CheckCheck aria-hidden="true" className="size-4" />}
              >
                Close Registration
              </Button>
            </Link>
          )}

          {/* Collection as a link once it is not the lead action — and never
              while the specimen answer is still in flight, because an order
              with no tubes has no collection to go to. */}
          {primary !== "collect" && primary !== "waiting" && canReadSamples && stage !== "none" ? (
            <Link href={collectionHref} className="text-small text-primary hover:underline">
              <span className="flex items-center gap-xs">
                <TestTubes aria-hidden="true" className="size-4" />
                Sample collection
              </span>
            </Link>
          ) : null}

          {can("order:read") ? (
            <Link href={`/orders/${order.id}`} className="text-small text-primary hover:underline">
              View order
            </Link>
          ) : null}

          {primary === "next" ? null : (
            <button
              type="button"
              onClick={onStartAnother}
              className="flex items-center gap-xs text-small text-primary hover:underline"
            >
              <ArrowRight aria-hidden="true" className="size-4" />
              Start another registration
            </button>
          )}
        </div>

        {/* Two endings with similar names are worth one line of difference,
            and the reassurance is the more important half of it: everything
            registered stands either way, and nothing is drawn or paid on the
            way out. */}
        {primary === "waiting" ? null : (
          <p className="text-caption text-ink-muted">
            Closing leaves this registration exactly as it stands — nothing is cancelled, collected
            or paid. Starting another clears the counter for the next patient.
          </p>
        )}
      </div>
    </Surface>
  );
}

/** One labelled status, so no badge can be mistaken for the whole. */
function Status({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-sm">
      <dt className="text-caption text-ink-muted">{label}</dt>
      <dd className="m-0">{children}</dd>
    </div>
  );
}
