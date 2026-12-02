"use client";

import { useCallback, useState } from "react";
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
import { ContextBar } from "@/features/registration/context-bar";
import { OrderStep } from "@/features/registration/order-step";
import { PatientStep } from "@/features/registration/patient-step";
import { PaymentStep } from "@/features/registration/payment-step";
import { SpecimenStep } from "@/features/registration/specimen-step";
import { VisitStep } from "@/features/registration/visit-step";
import { isStepReachable, resolveStep, visibleSteps } from "@/features/registration/steps";
import type { StepId } from "@/features/registration/steps";
import { useRecord } from "@/features/registration/use-record";
import { useWorkspaceParams } from "@/features/registration/use-workspace-state";

/**
 * The registration workspace — docs/UI_IMPLEMENTATION_PLAN.md §S.6.1,
 * §S.3 S-5, Phase UI-13.
 *
 * Registering a walk-in and taking their money was five page loads, three
 * drawers and one hunt for a row that had just been created, with the
 * patient's identity re-read four times on the way (§G.1, re-measured in
 * §S.11). It is now one screen: find or register the patient, open the
 * visit, order the tests, see which tubes that needs, raise the invoice and
 * take the payment — with identity and the running total pinned throughout.
 *
 * ## It merges no entity and bypasses no rule
 *
 * This is the whole design constraint, and the phase's own risk note (R-1)
 * is why: multi-step state is where a child gets created before its parent.
 * So each step **composes the standalone screen's own component**, unchanged
 * — `PatientForm`, `VisitForm`, `OrderBuilder`, `PaymentForm` — and issues
 * the identical request in the identical order. Patient, then visit, then
 * order, then invoice, then payment; nothing is created ahead of its parent,
 * and nothing here caches a record another step mutated.
 *
 * Every standalone screen stays exactly where it was, which is what makes
 * this workspace cheap to withdraw if a laboratory does not want it.
 *
 * ## The URL is the state
 *
 * `?patient=&visit=&order=&invoice=&step=` — so a reload resumes, a
 * colleague at the next counter can be handed the link, and no step's state
 * exists only in memory (acceptance 3). The records themselves are re-read
 * from the API on arrival rather than passed along in memory, which is also
 * what keeps a resumed workspace honest about anything that changed
 * meanwhile.
 *
 * ## Steps appear and unlock separately
 *
 * A step the caller may never use is **absent** — four steps and not a
 * broken fifth for somebody without `billing:create` (acceptance 4). A step
 * whose parent does not exist yet is **present and disabled**, because the
 * shape of the task should be visible before the task is done. Neither is
 * authorisation: the server checks every request regardless
 * (docs/UI_UX.md §9.1).
 */
export default function RegistrationPage() {
  const { can } = useAuth();
  const [params, update] = useWorkspaceParams();

  /**
   * Every record comes from the id in the URL, keyed by that id.
   *
   * Four independent reads rather than one combined fetch: they are
   * governed by four separate grants, a failure to read one must not take
   * the others down with it, and each is re-read only when its own id
   * changes. `useRecord` returns null while a new id is in flight, so no
   * step can render one patient's record beside another's identifier.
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

  const have = { patient, visit, order };
  const steps = visibleSteps(can);
  const step = resolveStep(params.step === "" ? null : params.step, can, have);

  const go = useCallback((next: StepId) => update({ step: next }), [update]);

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
    count: candidate.id === "tests" ? (order?.items.length ?? undefined) : undefined,
  }));

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Registration"
        description="Patient, visit, tests, specimens and payment — in one place."
        action={
          patient ? (
            <Button
              type="button"
              icon={<RotateCcw aria-hidden="true" className="size-4" />}
              onClick={() => {
                // Clears the URL, which clears everything: the records are
                // the server's, read from their ids, so there is nothing
                // held here to discard.
                update({ patient: "", visit: "", order: "", invoice: "", step: "" });
              }}
            >
              Start another patient
            </Button>
          ) : undefined
        }
      />

      {/* Only the patient's failure is stated: it is the one the workspace
          cannot proceed without, and the steps that need the others are not
          offered while they are missing. */}
      {loadedPatient.failed ? (
        <Alert tone="error" title="That patient could not be read">
          {loadedPatient.message}
        </Alert>
      ) : null}

      <Tabs label="Registration steps" value={step} tabs={tabs} onChange={go} />

      <TabPanel>
        {step === "patient" ? (
          <PatientStep
            patient={patient}
            onChosen={(chosen) => {
              // A different patient invalidates everything downstream, so
              // the ids go with it rather than being left to point at
              // another person's visit.
              update({
                patient: chosen.id,
                visit: "",
                order: "",
                invoice: "",
                step: can("visit:create") ? "visit" : "",
              });
            }}
            onCleared={() =>
              update({ patient: "", visit: "", order: "", invoice: "", step: "patient" })
            }
          />
        ) : null}

        {step === "visit" && patient ? (
          <VisitStep
            patient={patient}
            visit={visit}
            onCreated={(created) => {
              update({
                visit: created.id,
                order: "",
                invoice: "",
                step: can("order:create") ? "tests" : "visit",
              });
            }}
          />
        ) : null}

        {step === "tests" && patient && visit ? (
          <OrderStep
            patient={patient}
            visit={visit}
            order={order}
            onPlaced={(placed) => {
              // Specimens next: they are what the patient needs to be told
              // about before they leave the counter.
              update({ order: placed.id, invoice: "", step: "specimens" });
            }}
          />
        ) : null}

        {step === "specimens" && order ? <SpecimenStep order={order} /> : null}

        {step === "payment" && order ? (
          <PaymentStep
            order={order}
            patient={patient}
            invoice={invoice}
            onRaised={(raised) => update({ invoice: raised.id })}
            onSettled={() => setInvoiceToken((token) => token + 1)}
          />
        ) : null}
      </TabPanel>

      <ContextBar patient={patient} visit={visit} order={order} invoice={invoice} />
    </div>
  );
}
