"use client";

import { useCallback, useState } from "react";

import { useAuth } from "@/lib/auth-context";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";
import { CaseDetails } from "@/features/quick-bill/case-details";
import { PatientDetails } from "@/features/quick-bill/patient-details";
import { QuickBillSection } from "@/features/quick-bill/section";
import { EMPTY_QUICK_BILL_CASE } from "@/features/quick-bill/case-state";
import type { QuickBillCase } from "@/features/quick-bill/case-state";
import { EMPTY_QUICK_BILL_PATIENT } from "@/features/quick-bill/form-state";
import type { OptionalFieldId, QuickBillPatient } from "@/features/quick-bill/form-state";
import { revealedBy, sheetFromPatient } from "@/features/quick-bill/from-patient";
import { usePatientLookup } from "@/features/quick-bill/use-patient-lookup";

/**
 * The quick-bill sheet — the counter's one-screen path from a walk-in to a
 * bill.
 *
 * ## It is not a second registration workspace
 *
 * `/registration` is three stages because each one writes a record the next
 * one needs: patient, then visit, then order, then invoice, then payment.
 * This sheet is the same journey laid out **flat**, for the desk that knows
 * the whole of it before it starts typing. It merges no entity and skips no
 * rule: stage ① issues the same `POST /patients` that `PatientForm` does,
 * with the same duplicate refusal and the same way past it, and the stages
 * after it will issue theirs in the same order for the reason
 * `RegistrationPage` records — multi-step state is where a child gets
 * created before its parent.
 *
 * ## What each stage writes
 *
 * Stage ① writes the patient, as soon as the sheet holds what `POST
 * /patients` demands (`usePatientLookup.registerIfReady`) — not on
 * `Create`, which is stage ②'s own gesture and needs a patient id already in
 * hand. Stage ② writes the rest of the chain — visit, order, invoice, and a
 * payment when anything was taken — through `useSubmitBill`, which also
 * says which of two figures (`CaseDetails`' own comment names them) still
 * have no column and so still block it. The two stages' state lives here
 * rather than inside either of them, so neither owns the other's fields and
 * the lookup that fills stage ① in has one place to fill — and so stage ②
 * can be handed the patient id stage ① resolved.
 *
 * The permission gate mirrors `/registration`: a sheet that opens on a
 * patient needs `patient:read` to be worth opening. Like every `can()` in
 * the browser it hides an action the server would refuse anyway; it
 * authorises nothing (docs/UI_UX.md §9.1).
 */
export default function QuickBillPage() {
  const { can } = useAuth();

  const [patient, setPatient] = useState<QuickBillPatient>(EMPTY_QUICK_BILL_PATIENT);
  const [shown, setShown] = useState<readonly OptionalFieldId[]>([]);
  const [bill, setBill] = useState<QuickBillCase>(EMPTY_QUICK_BILL_CASE);

  const patchPatient = useCallback(
    (patch: Partial<QuickBillPatient>) => setPatient((current) => ({ ...current, ...patch })),
    [],
  );

  const patchBill = useCallback(
    (patch: Partial<QuickBillCase>) => setBill((current) => ({ ...current, ...patch })),
    [],
  );

  const lookup = usePatientLookup({
    /**
     * Somebody already registered is standing at the counter, so the sheet
     * becomes their record rather than whatever was half-typed into it —
     * and any optional detail their record fills in is opened rather than
     * left hidden behind a chip nobody would think to press.
     */
    onIdentified: useCallback((found) => {
      setPatient((current) => {
        const filled = sheetFromPatient(current, found);
        setShown((open) => [
          ...open,
          ...revealedBy(filled).filter((field) => !open.includes(field)),
        ]);
        return filled;
      });
    }, []),
  });

  if (!can("patient:read")) {
    return (
      <Alert tone="info" title="No access to quick bill">
        Billing a walk-in needs access to patient records. An administrator can grant it.
      </Alert>
    );
  }

  /**
   * `Create` needs a patient id, not the sheet's half-typed fields — stage ①
   * registers one (`usePatientLookup`'s own `POST /patients`) before stage ②
   * can write anything at all, so this is `null` until that has happened.
   */
  const patientId =
    lookup.state.kind === "existing" || lookup.state.kind === "registered"
      ? lookup.state.patient.id
      : null;

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Quick Bill"
        description="Register a walk-in and take their money on one screen."
      />

      {/* An ordered list, so the numbered rail beside each stage can stay
          `aria-hidden` and the ordering still reaches a screen reader. */}
      <ol className="flex flex-col">
        <QuickBillSection step={1} title="Patient details">
          <PatientDetails
            value={patient}
            onChange={patchPatient}
            shown={shown}
            onShownChange={setShown}
            lookup={lookup}
          />
        </QuickBillSection>

        <QuickBillSection step={2} title="Case details" last>
          <CaseDetails bill={bill} onChange={patchBill} patientId={patientId} />
        </QuickBillSection>
      </ol>
    </div>
  );
}
