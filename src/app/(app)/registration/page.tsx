"use client";

import { useCallback, useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs, TabPanel } from "@/components/ui/tabs";
import type { Tab } from "@/components/ui/tabs";
import type { Patient, Visit } from "@/features/patients/types";
import type { Order } from "@/features/orders/types";
import type { Invoice } from "@/features/billing/types";
import type { OrderPriority } from "@/features/orders/types";
import { selectionTotals } from "@/features/orders/use-order-selection";
import type { Selection } from "@/features/orders/use-order-selection";
import { ContextBar } from "@/features/registration/context-bar";
import { OrderStep } from "@/features/registration/order-step";
import { PatientVisitStep } from "@/features/registration/patient-visit-step";
import { ReviewStep } from "@/features/registration/review-step";
import { TestSelectionStep } from "@/features/registration/test-selection-step";
import { isStepReachable, resolveStep, visibleSteps } from "@/features/registration/steps";
import type { StepId } from "@/features/registration/steps";
import { useRecord } from "@/features/registration/use-record";
import { useWorkspaceParams } from "@/features/registration/use-workspace-state";

/**
 * The registration workspace — docs/UI_IMPLEMENTATION_PLAN.md §S.6.1,
 * §S.3 S-5, Phase UI-13, merged in UI-13.1 and UI-13.3.
 *
 * Registering a walk-in and taking their money was five page loads, three
 * drawers and one hunt for a row that had just been created, with the
 * patient's identity re-read four times on the way (§G.1, re-measured in
 * §S.11). It is now **three stages**: find or register the patient and open
 * their visit, choose the tests, then review the whole thing — which is
 * where the order is placed, where its real tubes appear, and where the
 * invoice and the money are taken. Identity and the running figure are
 * pinned throughout.
 *
 * ## It merges no entity and bypasses no rule
 *
 * This is the whole design constraint, and the phase's own risk note (R-1)
 * is why: multi-step state is where a child gets created before its parent.
 * So each stage **composes the standalone screen's own component** —
 * `PatientForm`, `VisitFields`, `OrderBuilder`, `PaymentForm` — and issues
 * the identical request in the identical order. Patient, then visit, then
 * order, then invoice, then payment; nothing is created ahead of its parent,
 * and nothing here caches a record another stage mutated.
 *
 * Merging five screens into three merged **screens**, not records: the visit
 * is still its own entity created by its own request after the patient
 * exists, the order still inherits its patient and branch from the visit,
 * the invoice still takes its money from the order in SQL, and the payment
 * still names the invoice.
 *
 * Every standalone screen stays exactly where it was, which is what makes
 * this workspace cheap to withdraw if a laboratory does not want it.
 *
 * ## The URL is the state
 *
 * `?patient=&visit=&order=&invoice=&step=` — so a reload resumes, a
 * colleague at the next counter can be handed the link, and no stage's state
 * exists only in memory (acceptance 3). The records themselves are re-read
 * from the API on arrival rather than passed along in memory, which is also
 * what keeps a resumed workspace honest about anything that changed
 * meanwhile. A link written before Patient and Visit were merged still
 * resolves — `steps.ts` translates the superseded step name.
 *
 * ## Stages appear and unlock separately
 *
 * A stage the caller may never use is **absent**, and a stage whose parent
 * does not exist yet is **present and disabled**, because the shape of the
 * task should be visible before the task is done. With three stages the
 * gating moved **inside** the review — it is one screen for every caller,
 * and the invoice, the payment and the specimen records are each gated on
 * their own grant there (acceptance 4). Neither kind of gate is
 * authorisation: the server checks every request regardless
 * (docs/UI_UX.md §9.1).
 */
export default function RegistrationPage() {
  const { can } = useAuth();
  const [params, update] = useWorkspaceParams();

  /**
   * The order being assembled, before it is an order.
   *
   * Held here rather than inside stage ② so that switching stage — to check
   * a patient's phone number, or back from a mistyped visit — does not
   * discard a half-built selection. It is **not** a record: nothing exists on
   * the server until the review places it, which is what makes abandoning a
   * selection free and is why there is nothing here for the URL to carry
   * (acceptance 3 is about records). It is cleared by the two things that
   * invalidate it: a different patient or visit, and the order it becomes.
   */
  const [draft, setDraft] = useState<{ selected: Selection[]; priority: OrderPriority }>({
    selected: [],
    priority: "ROUTINE",
  });
  const clearDraft = useCallback(() => setDraft({ selected: [], priority: "ROUTINE" }), []);

  /**
   * The next patient — one implementation, two controls.
   *
   * The header carries it throughout, and the completion panel offers it
   * again where a finished registration actually ends. Clearing the URL
   * clears everything: the records are the server's, read from their ids, so
   * there is nothing held here to discard but the selection.
   */
  const startAnother = useCallback(() => {
    clearDraft();
    update({ patient: "", visit: "", order: "", invoice: "", step: "" });
  }, [clearDraft, update]);

  /**
   * What the selection comes to, for the bar at the foot of the page.
   *
   * Null while there is nothing chosen, so the bar says "Order total ₹0.00"
   * rather than claiming a selection of nothing — and null once an order
   * exists, which has a total of its own that the server computed.
   */
  const draftTotal = useMemo(
    () => (draft.selected.length === 0 ? null : selectionTotals(draft.selected).net),
    [draft.selected],
  );

  /**
   * Every record comes from the id in the URL, keyed by that id.
   *
   * Four independent reads rather than one combined fetch: they are
   * governed by four separate grants, a failure to read one must not take
   * the others down with it, and each is re-read only when its own id
   * changes. `useRecord` returns null while a new id is in flight, so no
   * stage can render one patient's record beside another's identifier.
   */
  const loadedPatient = useRecord<Patient>("patients", params.patient);
  const loadedVisit = useRecord<Visit>("visits", params.visit);
  const loadedOrder = useRecord<Order>("orders", params.order);
  /** Bumped to re-read the invoice after a payment, never to recompute one. */
  const [invoiceToken, setInvoiceToken] = useState(0);
  const loadedInvoice = useRecord<Invoice>("invoices", params.invoice, invoiceToken);

  const patient = loadedPatient.record;
  const visit = loadedVisit.record;
  const order = loadedOrder.record;
  const invoice = loadedInvoice.record;

  /**
   * A placed order supersedes the selection it came from.
   *
   * Reconciled when the **record arrives**, not when `POST /orders`
   * answered. Clearing it on the response left a window with no order *and*
   * no selection, in which the review's prerequisite was unmet — so the rail
   * resolved to stage ②, unmounted the review, and took with it the state
   * that knew an invoice had just been raised and the payment drawer should
   * open. One render of a stage nobody asked for is enough to lose a
   * gesture's second half.
   *
   * Adjusted during render rather than in an effect, which would paint that
   * same wrong stage for a frame before correcting itself.
   */
  if (order !== null && draft.selected.length > 0) clearDraft();

  const have = { patient, visit, order, hasSelection: draft.selected.length > 0 };
  const steps = visibleSteps(can);
  const step = resolveStep(params.step === "" ? null : params.step, can, have);

  const go = useCallback((next: StepId) => update({ step: next }), [update]);

  /**
   * Keep the URL's `step` honest about where the work actually is.
   *
   * `resolveStep` answers a request it cannot open with the furthest stage
   * that *is* open — but it leaves the request itself in the URL. A reload
   * mid-registration therefore landed on ② holding `?step=review`, and the
   * instant a test was chosen the review became reachable and the screen
   * jumped to it. Nobody asked to be moved, and the one thing a receptionist
   * was doing — choosing tests — is what did it.
   *
   * The correction is written on the gesture that changes what is reachable,
   * because that gesture is the only thing that can cause the jump. Doing it
   * during render would be a navigation as a side effect of drawing; doing it
   * in an effect would be a setState inside one.
   *
   * A plain function, not a `useCallback`: it is only ever called from an
   * event handler, so its identity is nobody's dependency — and memoising it
   * would depend on `step`, which is derived after the render-phase
   * reconciliation above, so the compiler cannot preserve the memo anyway.
   */
  function pinStep() {
    if (params.step !== step) update({ step });
  }

  /** Whether this caller has a Tests stage for stage ① to continue to. */
  const hasTests = steps.some((candidate) => candidate.id === "tests");

  if (!can("patient:read")) {
    return (
      <Alert tone="info" title="No access to registration">
        Registering a patient needs access to patient records. An administrator can grant it.
      </Alert>
    );
  }

  const tabs: Tab<StepId>[] = steps.map((candidate) => ({
    value: candidate.id,
    label: candidate.label,
    disabled: !isStepReachable(candidate, have),
    // The sketch's "③ Tests (4)": how much has been ordered, where there is
    // anything to count. Omitted rather than shown as zero.
    count:
      candidate.id === "tests"
        ? (order?.items.length ?? (draft.selected.length === 0 ? undefined : draft.selected.length))
        : undefined,
  }));

  return (
    <div className="flex flex-col gap-xl">
      {/* The screen's own chrome, which a receipt print must not reproduce.
          The receipt sheet is rendered inside the review's billing section
          and is deliberately **not** inside any `.no-print` subtree — see
          `BillingSection`. */}
      <div className="no-print">
        <PageHeader
          title="Registration"
          description="Patient and visit, tests, specimens and payment — in one place."
          // One home per action: once the review is showing a placed order,
          // the completion panel carries this and the header stands down
          // (UI-13.6).
          action={
            patient && !(step === "review" && order !== null) ? (
              <Button
                type="button"
                icon={<RotateCcw aria-hidden="true" className="size-4" />}
                onClick={startAnother}
              >
                Start another registration
              </Button>
            ) : undefined
          }
        />
      </div>

      {/* Only the patient's failure is stated: it is the one the workspace
          cannot proceed without, and the stages that need the others are not
          offered while they are missing. */}
      {loadedPatient.failed ? (
        <Alert tone="error" title="That patient could not be read">
          {loadedPatient.message}
        </Alert>
      ) : null}

      {/* The rail is the shape of work still to do, so it goes once the
          work is done: a stepper that still reads "you are completing
          Review & Confirm" under a panel saying the order is placed is two
          screens disagreeing (UI-13.6). The completion panel's four
          statuses are what replaces it, and `Edit` in the sections below is
          the way back to a stage. */}
      {step === "review" && order !== null ? null : (
        <Tabs
          label="Registration stages"
          value={step}
          tabs={tabs}
          onChange={go}
          className="no-print"
        />
      )}

      <TabPanel>
        {step === "patient" ? (
          <PatientVisitStep
            patient={patient}
            visit={visit}
            // Chosen but not yet read. The stage shows what is coming rather
            // than the search box it would otherwise fall back to.
            pending={params.patient !== "" && patient === null && !loadedPatient.failed}
            onChosen={(chosen) => {
              // A different patient invalidates everything downstream, so
              // the ids go with it rather than being left to point at
              // another person's visit. The stage stays open: the visit is
              // opened here now, and there is nowhere else to go yet.
              clearDraft();
              update({ patient: chosen.id, visit: "", order: "", invoice: "", step: "patient" });
            }}
            onCleared={() => {
              clearDraft();
              update({ patient: "", visit: "", order: "", invoice: "", step: "patient" });
            }}
            onVisitCreated={(created) => {
              // A newly opened visit has no order and no invoice by
              // definition, so any left in the URL belonged to the previous
              // one and are cleared with it — and so does any selection
              // assembled against the one before.
              clearDraft();
              update({
                visit: created.id,
                order: "",
                invoice: "",
                step: hasTests ? "tests" : "patient",
              });
            }}
            // Continuing with a visit that already exists writes nothing and
            // **touches no id** — passing back through stage ① must not cost
            // a resumed registration its order.
            onContinue={hasTests ? () => go("tests") : undefined}
          />
        ) : null}

        {/* Two mutually exclusive screens, not one component with a mode:
            an order is assembled once and is a record thereafter. */}
        {step === "tests" && patient && visit ? (
          order ? (
            <OrderStep order={order} />
          ) : (
            <TestSelectionStep
              selected={draft.selected}
              priority={draft.priority}
              onSelectedChange={(selected) => {
                setDraft((current) => ({ ...current, selected }));
                // A selection is what makes stage ③ reachable, so this is
                // the gesture that has to leave the URL telling the truth.
                pinStep();
              }}
              onPriorityChange={(priority) => setDraft((current) => ({ ...current, priority }))}
              onReview={() => go("review")}
            />
          )
        ) : null}

        {step === "review" && patient && visit ? (
          <ReviewStep
            patient={patient}
            visit={visit}
            order={order}
            invoice={invoice}
            selected={draft.selected}
            priority={draft.priority}
            onEditPatient={() => go("patient")}
            onEditTests={() => go("tests")}
            onPlaced={(placed) => {
              // The stage stays open: the review is also where the tubes and
              // the invoice appear. The selection is dropped above, once the
              // order record itself has arrived.
              update({ order: placed.id, invoice: "", step: "review" });
            }}
            onBilled={(placed, raised) => {
              // One patch for both ids: see `ReviewStep.onBilled`.
              update({ order: placed.id, invoice: raised.id, step: "review" });
            }}
            onRaised={(raised) => update({ invoice: raised.id })}
            onSettled={() => setInvoiceToken((token) => token + 1)}
            onStartAnother={startAnother}
          />
        ) : null}
      </TabPanel>

      <ContextBar
        patient={patient}
        visit={visit}
        order={order}
        invoice={invoice}
        draftTotal={draftTotal}
        // The review states the money in its own summary column; a balance
        // repeated in the bar as well is the same demand twice.
        showMoney={step !== "review"}
      />
    </div>
  );
}
