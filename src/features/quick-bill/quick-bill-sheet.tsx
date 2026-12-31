"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { useAuth } from "@/lib/auth-context";
import { useBranch } from "@/lib/branch-context";
import { formatMoney, toMinorUnits } from "@/lib/money";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { StickyBar } from "@/components/ui/sticky-bar";
import { Surface, SurfaceHead } from "@/components/ui/surface";
import { useSpecimenPlan } from "@/features/orders/use-specimen-plan";
import { amountProblems, caseFigures } from "./case-figures";
import type { CaseFigures, CaseProblems } from "./case-figures";
import { EMPTY_QUICK_BILL_CASE } from "./case-state";
import type { QuickBillCase } from "./case-state";
import { patientProblems } from "./create-request";
import { EMPTY_QUICK_BILL_PATIENT } from "./form-state";
import type { OptionalFieldId, QuickBillPatient } from "./form-state";
import { PatientDetails } from "./patient-details";
import { PaymentDetails } from "./payment-details";
import { TestPicker } from "./test-picker";
import { usePatientLookup } from "./use-patient-lookup";
import { useSubmitBill } from "./use-submit-bill";
import { VisitDetails } from "./visit-details";

/**
 * One walk-in, from phone number to bill, on one screen.
 *
 * It merges no entity and skips no step: Create registers the patient if
 * they are new, then writes a visit, an order, an invoice and a payment. The
 * parts that make pressing it twice safe are in `use-submit-bill.ts`.
 */
export function QuickBillSheet({ openWith }: { openWith: string }) {
  const router = useRouter();
  const { can } = useAuth();
  const { branches, selected } = useBranch();

  const [patient, setPatient] = useState<QuickBillPatient>(EMPTY_QUICK_BILL_PATIENT);
  const [shown, setShown] = useState<readonly OptionalFieldId[]>([]);
  const [typed, setBill] = useState<QuickBillCase>(EMPTY_QUICK_BILL_CASE);
  const lookup = usePatientLookup();
  const { sent, invoiceId, submit } = useSubmitBill();

  /** Create has been pressed: from here every missing box is marked. */
  const [tried, setTried] = useState(false);
  /** Bumped on each refused press, to move focus to the first problem. */
  const [refusals, setRefusals] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  /** A registration whose answer was lost. Their details may be stored. */
  const [patientSent, setPatientSent] = useState(false);
  const sheet = useRef<HTMLDivElement | null>(null);

  // The branch being worked in, else the main one. Never merely the first in
  // the list: a bill at a branch nobody chose is the harder mistake to undo.
  const defaultBranch =
    selected?.id ??
    (branches.length === 1 ? branches[0]?.id : undefined) ??
    branches.find((branch) => branch.code === "MAIN")?.id ??
    "";
  const bill: QuickBillCase = { ...typed, branchId: typed.branchId || defaultBranch };
  const figures = caseFigures(bill);

  const tests = useMemo(
    () => typed.chosen.flatMap((choice) => (choice.kind === "test" ? [choice.item] : [])),
    [typed.chosen],
  );
  const packages = useMemo(
    () => typed.chosen.flatMap((choice) => (choice.kind === "package" ? [choice.item] : [])),
    [typed.chosen],
  );
  const { unconfigured } = useSpecimenPlan({ tests, packages }).plan;

  const allowed = can("patient:read");
  const { open } = lookup;
  useEffect(() => {
    if (allowed && openWith !== "") open(openWith);
  }, [allowed, openWith, open]);

  useEffect(() => {
    if (refusals === 0) return;
    sheet.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid] input')
      ?.focus();
  }, [refusals]);

  if (!allowed || !can("visit:create") || !can("order:create") || !can("billing:create")) {
    return (
      <Alert tone="info" title="No access to quick bill">
        Making a bill here needs access to patients, visits, cases and billing. An administrator can
        grant it.
      </Alert>
    );
  }

  const patchPatient = (patch: Partial<QuickBillPatient>) =>
    setPatient((current) => ({ ...current, ...patch }));
  const patchBill = (patch: Partial<QuickBillCase>) =>
    setBill((current) => ({ ...current, ...patch }));

  const identified = lookup.state.kind === "existing" ? lookup.state.patient : null;
  const missing = identified === null ? patientProblems(patient) : {};
  const problems: CaseProblems = {
    ...amountProblems(bill),
    ...(bill.chosen.length === 0
      ? { tests: "Add at least one test or package." }
      : unconfigured.length > 0
        ? {
            tests: `No sample type is set for ${unconfigured.join(", ")}. Set it in Master data, or remove it from this bill.`,
          }
        : {}),
    ...(bill.branchId === "" && branches.length > 1 ? { branch: "Choose a branch." } : {}),
  };

  /** The one thing about the patient that is not a missing box. */
  function patientQuestion(): string | null {
    if (lookup.state.kind === "searching") return "Still looking this number up. Try again.";
    if (lookup.state.kind === "choosing") return "Choose which patient this bill is for.";
    if (lookup.state.kind === "failed" && patient.phone !== "") {
      return "The mobile number could not be checked. Try it again above.";
    }
    return null;
  }

  async function create(options: { allowDuplicate?: boolean } = {}) {
    if (inFlight.current) return;
    setTried(true);
    setError(null);

    const question = patientQuestion();
    if (question !== null) {
      setError(question);
      return;
    }
    if (Object.keys(missing).length > 0 || Object.keys(problems).length > 0) {
      setError("Fill in the boxes marked in red.");
      setRefusals((count) => count + 1);
      return;
    }

    inFlight.current = true;
    setSaving(true);

    let patientId = identified?.id ?? null;
    if (patientId === null) {
      const outcome = await lookup.register(patient, options);
      if ("patient" in outcome) {
        patientId = outcome.patient.id;
        setPatientSent(false);
      } else {
        if ("error" in outcome) {
          setPatientSent(outcome.uncertain);
          setError(outcome.error);
        } else {
          setPatientSent(false);
          setError("Check the patient above before creating the bill.");
        }
        inFlight.current = false;
        setSaving(false);
        return;
      }
    }

    const outcome = await submit(patientId, bill);
    if ("invoiceId" in outcome) {
      // Left saving on purpose: this screen is about to be replaced, and a
      // button that came back first could be pressed again.
      router.push(`/billing/${outcome.invoiceId}`);
      return;
    }
    setError(outcome.error);
    inFlight.current = false;
    setSaving(false);
  }

  const partlySaved = !saving && sent.size > 0;

  return (
    <div className="flex flex-col gap-lg" ref={sheet}>
      {/* Pinned, so that the total is read and Create pressed from anywhere on
          the page. Out through `main`'s own padding, so nothing shows above it
          or beside it. Below `desktop` the title scrolls away, and the row under
          it is what stays. */}
      <StickyBar className="-top-xl! -mx-xxl -mt-xl bg-canvas px-xxl pt-xl max-desktop:-top-[75px]!">
        <PageHeader
          title="Quick Bill"
          actionRow
          secondaryAction={<Totals figures={figures} />}
          action={
            <Button
              type="button"
              variant="primary"
              loading={saving}
              loadingLabel="Saving…"
              onClick={() => void create()}
            >
              Create bill
            </Button>
          }
        />
        {error !== null || partlySaved || patientSent ? (
          <div className="flex flex-col gap-xs border-b border-border py-sm">
            {error === null ? null : (
              <p role="alert" className="text-small text-error">
                {error}
              </p>
            )}
            {partlySaved || patientSent ? (
              <p className="text-small text-ink-secondary">
                {invoiceId === null
                  ? "Part of this bill may already be saved, so those boxes are locked. "
                  : "The bill is saved, but the payment is not. "}
                Press Create bill again to finish. Nothing is saved twice.
                {invoiceId === null ? null : (
                  <>
                    {" "}
                    <Link href={`/billing/${invoiceId}`} className="text-primary hover:underline">
                      Open the bill
                    </Link>
                  </>
                )}
              </p>
            ) : null}
          </div>
        ) : null}
      </StickyBar>

      {/* The scroll margin keeps a box being tabbed to clear of the bar. */}
      <div className="grid grid-cols-1 items-start gap-lg desktop:grid-cols-[minmax(0,1fr)_22rem] [&_:is(input,textarea,button)]:scroll-mt-44">
        <div className="flex min-w-0 flex-col gap-lg">
          <Card title="Patient">
            <fieldset disabled={saving || patientSent || sent.has("visit")} className="min-w-0">
              <PatientDetails
                value={patient}
                onChange={patchPatient}
                shown={shown}
                onShownChange={setShown}
                lookup={lookup}
                problems={tried ? missing : {}}
                onRegisterAnyway={() => void create({ allowDuplicate: true })}
                autoFocus={openWith === ""}
              />
            </fieldset>
          </Card>

          <Card title="Tests">
            <fieldset disabled={saving || sent.has("order")} className="min-w-0">
              <TestPicker
                chosen={bill.chosen}
                onChange={(chosen) => patchBill({ chosen })}
                error={tried || unconfigured.length > 0 ? problems.tests : undefined}
              />
            </fieldset>
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-lg">
          <Card title="Visit">
            <VisitDetails
              bill={bill}
              onChange={patchBill}
              branchError={tried ? problems.branch : undefined}
              visitLocked={saving || sent.has("visit")}
              orderLocked={saving || sent.has("order")}
            />
          </Card>
          <Card title="Payment">
            <PaymentDetails
              bill={bill}
              figures={figures}
              problems={problems}
              onChange={patchBill}
              canTakePayment={can("payment:create")}
              discountLocked={saving || sent.has("invoice")}
              paymentLocked={saving || sent.has("payment")}
            />
          </Card>
        </div>
      </div>
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    // Not clipped: the test search opens past the card's own edge.
    <Surface as="section" aria-labelledby={id}>
      <SurfaceHead as="h2" title={title} titleId={id} />
      <div className="px-xl py-lg">{children}</div>
    </Surface>
  );
}

/**
 * Zeroes that say nothing are left out; the balance never is. Side by side, or
 * one under another on a phone.
 */
function Totals({ figures }: { figures: CaseFigures }) {
  const given = (value: string) => toMinorUnits(value) !== 0n;
  return (
    <dl
      aria-label="Bill total"
      className="mr-md flex min-w-0 flex-1 flex-wrap gap-x-lg gap-y-xs max-tablet:flex-col"
    >
      <Figure label="Total" value={formatMoney(figures.total)} />
      {given(figures.discount) ? (
        <Figure label="Discount" value={`−${formatMoney(figures.discount)}`} />
      ) : null}
      {given(figures.received) ? (
        <Figure label="Received" value={formatMoney(figures.received)} tone="text-success" />
      ) : null}
      <Figure
        label="Balance"
        value={formatMoney(figures.balance)}
        tone={given(figures.balance) ? "text-amount-due" : "text-ink"}
      />
    </dl>
  );
}

function Figure({
  label,
  value,
  tone = "text-ink",
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="max-tablet:flex max-tablet:items-baseline max-tablet:justify-between max-tablet:gap-md">
      <dt className="text-caption text-ink-muted">{label}</dt>
      <dd data-numeric className={`text-card-title ${tone}`}>
        {value}
      </dd>
    </div>
  );
}
