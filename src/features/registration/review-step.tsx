"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Pencil, Wallet } from "lucide-react";

import { ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { ageInYears, formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DescriptionList, Fact } from "@/components/ui/description-list";
import { MoneySummary } from "@/components/ui/money-summary";
import { Statement } from "@/components/ui/statement";
import { Surface } from "@/components/ui/surface";
import { StatusBadge } from "@/components/status-badge";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";
import { genderLabel, patientName } from "@/features/patients/types";
import type { Patient, Visit } from "@/features/patients/types";
import { raiseInvoice } from "@/features/billing/raise-invoice";
import type { Invoice } from "@/features/billing/types";
import { ORDER_LABEL, ORDER_TONE, PRIORITY_LABEL } from "@/features/orders/types";
import type { Order, OrderPriority } from "@/features/orders/types";
import { useOrderSelection } from "@/features/orders/use-order-selection";
import type { Selection } from "@/features/orders/use-order-selection";
import { useSpecimenPlan } from "@/features/orders/use-specimen-plan";
import { BillingSection } from "./billing-section";
import { OrderSpecimens } from "./order-specimens";
import { OrderedLines, draftLines, orderLines } from "./ordered-lines";
import { RegistrationComplete } from "./registration-complete";
import { specimenStage, tallySpecimens } from "./registration-status";
import { SpecimenRequirements } from "./specimen-requirements";
import { useOrderSamples } from "./use-order-samples";

/**
 * Stage ③ — Review & Confirm, Phase UI-13.3.
 *
 * One screen that answers both halves of the last question at the counter:
 * **is this right?** and, once it is, **here is what happened**. It was three
 * tabs — place the order on ③, look at the tubes on ④, take the money on ⑤ —
 * and a receptionist with a patient in front of them had to walk all three
 * while the patient waited to be told how many tubes and how much.
 *
 * ## Before and after the one gesture that matters
 *
 * The screen has two states and says which it is in:
 *
 * - **Before.** Everything shown is a *proposal*: the patient and visit read
 *   from the server, the lines from the selection held in the browser, the
 *   tubes from `planSpecimens`, the money from `selectionTotals`. Nothing
 *   has been written and **no specimen record exists** — so there is no
 *   barcode and no collection status to show, and nothing here invents one.
 * - **After.** Everything shown is a *record*: the order re-read from
 *   `GET /orders/:id`, its real specimens from `GET /orders/:id/samples`, its
 *   invoice and payments from theirs. Every figure is the server's.
 *
 * ## It places the order; it never writes a specimen
 *
 * `useOrderSelection.place` sends the one `POST /api/v1/orders` — the same
 * body `/visits/[visitId]/order` sends, the visit naming the patient and the
 * branch, no amount travelling with it. The specimens that appear afterwards
 * were planned by the server inside that same transaction (docs/PHASES.md
 * §16); this screen asks for them and renders them.
 *
 * ## Payment gates nothing
 *
 * `Place order` and `Place order & record payment` both place the same order.
 * The second raises the invoice and opens the payment drawer as a
 * convenience, and **if the invoice fails the order still stands** — which
 * the screen says, rather than leaving a receptionist to wonder whether to
 * press it again. Leaving the money entirely is a supported outcome
 * (§Q.10 safety rule 6).
 */
export function ReviewStep({
  patient,
  visit,
  order,
  invoice,
  selected,
  priority,
  onEditPatient,
  onEditTests,
  onPlaced,
  onBilled,
  onRaised,
  onSettled,
  onStartAnother,
}: {
  patient: Patient;
  visit: Visit;
  /** Null until this screen places it. */
  order: Order | null;
  invoice: Invoice | null;
  selected: readonly Selection[];
  priority: OrderPriority;
  onEditPatient: () => void;
  onEditTests: () => void;
  onPlaced: (order: Order) => void;
  /**
   * The combined action placed an order **and** billed it.
   *
   * Separate from `onPlaced` so the workspace writes both ids in **one**
   * patch: `update` builds its new query string from the render it was
   * called in, so two calls in one handler would both build on the
   * pre-order URL and the second would silently drop the order id
   * (`use-workspace-state.ts`). A registration that lost its order while
   * keeping its invoice is the worst shape this screen could leave behind.
   */
  onBilled: (order: Order, invoice: Invoice) => void;
  onRaised: (invoice: Invoice) => void;
  onSettled: () => void;
  /** Clear the workspace for the next patient. The header's own action. */
  onStartAnother: () => void;
}) {
  const { can } = useAuth();
  const toast = useToast();

  /**
   * The selection, read-only.
   *
   * `onChange` is a no-op because this screen does not edit the order —
   * `Edit tests` goes back to the stage that does. What it needs from the
   * hook is the exact total, the memoised test and package lists the
   * specimen plan reads, and `place`, which is the only implementation of
   * `POST /api/v1/orders` either stage uses.
   */
  const selection = useOrderSelection({ selected, onChange: () => undefined });
  const specimens = useSpecimenPlan({
    tests: selection.chosenTests,
    packages: selection.chosenPackages,
  });

  /** A refusal from the invoice half of the combined action. */
  const [billingError, setBillingError] = useState<string | null>(null);
  /**
   * Whether the payment drawer is open.
   *
   * Held here rather than in `BillingSection` because two gestures open it:
   * its own `Record payment`, and `Place order & record payment`, which
   * opens it as the last step of its chain. A prop the section watched in an
   * effect would be a setState inside an effect.
   */
  const [recording, setRecording] = useState(false);

  /**
   * The order's specimen records, read once for the two things that need
   * them: the completion summary's count and the specimen section's list.
   * Not requested at all without `sample:read`.
   */
  const specimenRecords = useOrderSamples(order?.id ?? null, can("sample:read"));

  /**
   * Where the tubes stand, for the completion panel's status and its
   * primary action.
   *
   * Null — and therefore `unknown` — covers all three cases in which this
   * screen genuinely does not know: no `sample:read`, a read still in
   * flight, and a read that failed. None of them is a reason to guess from
   * the catalogue, which answers a different question.
   */
  const tally = specimenRecords.samples === null ? null : tallySpecimens(specimenRecords.samples);
  const stage = specimenStage(tally);

  const departments = useCatalogueOptions("departments");
  const departmentName = useMemo(() => {
    const byId = new Map(departments.map((option) => [option.value, option.label]));
    return (id: string | null) => (id === null ? null : (byId.get(id) ?? "Retired department"));
  }, [departments]);

  const lines = order === null ? draftLines(selected, departmentName) : orderLines(order);
  const unconfigured = specimens.plan.unconfigured;

  /** Why the order cannot be placed, or null. The same three `place` makes. */
  const blocked =
    selected.length === 0
      ? "Nothing is selected. Go back to Tests and add what the patient needs."
      : unconfigured.length > 0
        ? `${unconfigured.join(", ")} ${unconfigured.length === 1 ? "has" : "have"} no configured specimen type, so the order would be refused.`
        : selection.badDiscount
          ? "A discount on one of the lines is not one the server will accept. Correct it under Tests."
          : null;

  async function place(): Promise<Order | null> {
    const placed = await selection.place({ visitId: visit.id, priority, unconfigured });
    if (placed) onPlaced(placed);
    return placed;
  }

  /** `place`, without reporting it — the combined action reports both ids at once. */
  async function placeQuietly(): Promise<Order | null> {
    return selection.place({ visitId: visit.id, priority, unconfigured });
  }

  /**
   * Place the order, bill it, and open the drawer — one gesture, three steps,
   * each of which can be the last one that succeeded.
   *
   * The order is reported to the workspace **before** the invoice is
   * attempted, so a failure between the two cannot lose it. That is the whole
   * reason this is not one request: there is no endpoint that places and
   * bills together, and inventing a client-side rollback for a placed order
   * would be worse than saying what stands.
   */
  async function placeAndPay() {
    const placed = await placeQuietly();
    if (placed === null) return;

    setBillingError(null);

    try {
      const raised = await raiseInvoice(placed.id);
      // Both ids, one patch — see `onBilled`. The drawer opens on the
      // invoice as soon as the workspace has read it back.
      setRecording(true);
      onBilled(placed, raised);
      toast.success("Invoice raised", raised.invoiceNumber);
    } catch (caught) {
      setBillingError(
        `${placed.orderNumber} is placed and the laboratory has it. ` +
          (caught instanceof ApiError ? caught.message : "The invoice could not be raised.") +
          " Raise it below when you are ready — nothing clinical waits on it.",
      );
      // The order still has to reach the URL, or a refusal from the second
      // request would lose the record the first one created.
      onPlaced(placed);
    }
  }

  const canBill = can("billing:create");
  const canTakeMoney = can("payment:create");

  return (
    <div className="grid grid-cols-1 gap-xl desktop:grid-cols-[minmax(0,1fr)_340px]">
      <div className="no-print flex flex-col gap-xxl">
        {/* The registration, finished — and what is left to do with it. Only
            once there is an order: before that this screen is a proposal. */}
        {order === null ? null : (
          <RegistrationComplete
            patient={patient}
            order={order}
            invoice={invoice}
            tally={tally}
            stage={stage}
            specimensPending={
              can("sample:read") && specimenRecords.samples === null && !specimenRecords.failed
            }
            onRecordPayment={() => setRecording(true)}
            onStartAnother={onStartAnother}
          />
        )}

        {/* ------------------------------------------- the patient and visit */}
        <section aria-labelledby="review-patient-heading" className="flex flex-col gap-md">
          <div className="flex flex-wrap items-center justify-between gap-md">
            <h2 id="review-patient-heading" className="text-section-title text-ink">
              Patient and visit
            </h2>
            <Button
              type="button"
              size="sm"
              icon={<Pencil aria-hidden="true" className="size-4" />}
              onClick={onEditPatient}
            >
              Edit
            </Button>
          </div>

          <Surface level="band" padding="md">
            <DescriptionList>
              <Fact label="Patient ID" mono>
                {patient.patientCode}
              </Fact>
              <Fact label="Name">{patientName(patient)}</Fact>
              <Fact label="Sex · Age">{demographics(patient)}</Fact>
              <Fact label="Mobile" numeric>
                {patient.phone ?? "—"}
              </Fact>
              <Fact label="Branch">{visit.branch?.name ?? "—"}</Fact>
              <Fact label="Referring doctor">{visit.doctor?.name ?? "Walk-in"}</Fact>
              <Fact label="Visit" mono>
                {visit.visitNumber}
              </Fact>
              <Fact label="Opened" numeric>
                {formatDateTime(visit.visitDate)}
              </Fact>
            </DescriptionList>
          </Surface>
        </section>

        {/* -------------------------------------------------- what was ordered */}
        <section aria-labelledby="review-tests-heading" className="flex flex-col gap-md">
          <div className="flex flex-wrap items-center justify-between gap-md">
            <h2 id="review-tests-heading" className="text-section-title text-ink">
              {order === null ? "Tests to be ordered" : "Ordered tests"}
            </h2>

            {order === null ? (
              <Button
                type="button"
                size="sm"
                icon={<ArrowLeft aria-hidden="true" className="size-4" />}
                onClick={onEditTests}
              >
                Edit Tests
              </Button>
            ) : (
              /* Not a control that goes back to the catalogue: an order is
                 amended on its own screen, which is where the rules about a
                 billed order and an already-drawn specimen are enforced. A
                 second set of them here is how a billed order gets modified
                 quietly. */
              <Link
                href={`/orders/${order.id}`}
                className="text-small text-primary hover:underline"
              >
                Amend on the order screen
              </Link>
            )}
          </div>

          {order === null ? (
            <p className="text-caption text-ink-muted">
              {`Priority: ${PRIORITY_LABEL[priority]}. Nothing is ordered until you place it.`}
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-md">
              <span className="font-mono text-body text-ink">{order.orderNumber}</span>
              <StatusBadge tone={ORDER_TONE[order.status]} size="sm">
                {ORDER_LABEL[order.status]}
              </StatusBadge>
              {order.priority === "ROUTINE" ? null : (
                <StatusBadge tone="verification" size="sm">
                  {PRIORITY_LABEL[order.priority]}
                </StatusBadge>
              )}
            </div>
          )}

          <OrderedLines
            lines={lines}
            caption={order === null ? "Tests to be ordered" : "The tests on this order"}
          />
        </section>

        {/* ------------------------------------------------------ the specimens */}
        <section aria-labelledby="review-specimens-heading" className="flex flex-col gap-md">
          <h2 id="review-specimens-heading" className="text-section-title text-ink">
            Specimens
          </h2>

          {order === null ? (
            <>
              {/* The distinction the brief asks for, said in words: these are
                  requirements, not records. No tube exists, so there is no
                  barcode and no collection status — and showing either would
                  be inventing one. */}
              <p className="text-caption text-ink-muted">
                Planned from the test catalogue. No specimen record exists yet — the laboratory
                creates them when the order is placed, and their barcodes and statuses appear here
                afterwards.
              </p>
              <SpecimenRequirements
                plan={specimens.plan}
                pending={specimens.pending}
                unreadable={specimens.unreadable}
                label={specimens.label}
              />
            </>
          ) : (
            <OrderSpecimens order={order} samples={can("sample:read") ? specimenRecords : null} />
          )}
        </section>
      </div>

      {/* --------------------------------------------- the money, and the act */}
      <aside
        aria-label="Order and billing summary"
        // `bottom` alongside `top` — a sticky element with only a `top`
        // inset has no floor, so on a long order (or a tall billing
        // section once the invoice, the projected payment and the receipt
        // are all showing) its lower edge can scroll down underneath
        // `ContextBar`, which is also sticky and paints over whatever is
        // beneath it. Pinning `bottom` to the bar's own height
        // (`--context-bar-height`, defined once in `globals.css` and read
        // by both) makes the browser switch this column to tracking its
        // bottom edge instead of its top once it would otherwise cross
        // that line, so it stops short of the bar rather than under it.
        className="flex h-fit flex-col gap-md desktop:sticky desktop:top-lg desktop:bottom-(--context-bar-height)"
      >
        {/* The receipt lives inside `BillingSection`, which is why the
            `no-print` marks are on the parts around it rather than on this
            column: a hidden ancestor would hide the sheet too. */}
        <h2 className="no-print text-section-title text-ink">Summary</h2>

        {order === null ? (
          <>
            {/* Worked out in integer paise by `selectionTotals`, because
                there is no order yet to ask the server about. The figures
                after it is placed are the server's own. */}
            <MoneySummary
              caption="Order totals"
              rows={[
                { label: "Subtotal", value: formatMoney(selection.totals.gross) },
                {
                  label: "Discount",
                  value: formatMoney(selection.totals.discount),
                  negative: true,
                },
                { label: "Total", value: formatMoney(selection.totals.net), emphasis: true },
              ]}
            />

            <p className="text-caption text-ink-muted">
              Nothing is received or outstanding yet: an invoice is raised once the order exists,
              and the figures come from it.
            </p>

            {selection.error ? <Alert tone="error">{selection.error}</Alert> : null}

            <div className="flex flex-col gap-sm">
              <Button
                type="button"
                variant="primary"
                size="lg"
                loading={selection.saving}
                loadingLabel="Placing order…"
                disabled={blocked !== null}
                icon={<CheckCircle2 aria-hidden="true" className="size-4" />}
                onClick={() => void place()}
              >
                Place Order
              </Button>

              {/* Offered only where both halves are permitted: raising the
                  invoice is `billing:create` and taking the money is
                  `payment:create`, and an action that could only do half of
                  what it says should not be on screen. */}
              {canBill && canTakeMoney ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  loading={selection.saving}
                  loadingLabel="Placing order…"
                  disabled={blocked !== null}
                  icon={<Wallet aria-hidden="true" className="size-4" />}
                  onClick={() => void placeAndPay()}
                >
                  Place Order &amp; Record Payment
                </Button>
              ) : null}

              <p className="text-caption text-ink-muted">
                {blocked ??
                  "Placing the order plans its specimens. The laboratory works it whether or not it is billed."}
              </p>
            </div>
          </>
        ) : (
          <>
            {billingError ? (
              /* The one case where half a gesture succeeded. Stated as the
                 operational fact it is: the order stands. */
              <div className="no-print">
                <Statement tone="pending" title="The order is placed">
                  {billingError}
                </Statement>
              </div>
            ) : null}

            <BillingSection
              order={order}
              patient={patient}
              invoice={invoice}
              recording={recording}
              onRecordingChange={setRecording}
              onRaised={onRaised}
              onSettled={onSettled}
            />
          </>
        )}
      </aside>
    </div>
  );
}

/** "Male · 42y", with `≈` where the age was stated rather than recorded. */
function demographics(patient: Patient): string {
  const age = ageInYears(patient.dateOfBirth);
  if (age === null) return genderLabel(patient.gender);
  return `${genderLabel(patient.gender)} · ${patient.dobIsEstimated ? "≈" : ""}${String(age)}y`;
}
