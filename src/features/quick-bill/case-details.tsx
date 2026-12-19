"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";

import { subtractMoney, toMinorUnits } from "@/lib/money";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  useCatalogueOptions,
  useCatalogueOptionsState,
} from "@/features/master-data/use-catalogue-options";
import type { CatalogueOption } from "@/features/master-data/use-catalogue-options";
import { caseProblems, groupTotal, hasProblem } from "./case-figures";
import { emptyGroup } from "./case-state";
import type { InvestigationGroup as Group, QuickBillCase } from "./case-state";
import { DepartmentTiles } from "./department-tiles";
import { InvestigationGroup } from "./investigation-group";
import { PaymentDetails } from "./payment-details";
import { ReferrerRow } from "./referrer-row";
import { useSubmitBill } from "./use-submit-bill";

/**
 * Stage ② of the quick-bill sheet — what is being billed, and for how much.
 *
 * ## A tile is a department, and a department is a group of one order
 *
 * The strip lists the `departments` catalogue, and pressing a tile opens
 * that department's investigations. The groups are a **grouping of one
 * order's lines** by `tests.department_id`, not several orders: a quick
 * bill produces one order, one invoice and one payment, exactly as
 * `/registration` does, and nothing here changes what inherits what.
 *
 * ## `Create` places the order, raises the invoice and takes the money
 *
 * In that order, through `useSubmitBill` — one visit, one order, one
 * invoice and (when anything was taken) one payment, exactly as
 * `/registration` writes the same chain a stage at a time.
 *
 * Two of the figures this screen draws turned out to have a column after
 * all, once looked for rather than assumed absent: the groups' own
 * discounts and the bill's fold into **one** `additionalDiscount` on the
 * invoice, and the groups' paid fold into **one** payment for their sum —
 * neither attributed per department inside the money, because the schema
 * settles an invoice as a whole, but neither dropped either. The bill's
 * **remarks** are the visit's own `notes` column.
 *
 * **The collection charge and a group's "sample collected at" still have
 * nowhere to go** — neither a line, a discount, `invoices.tax`, nor any
 * other column. `Create` refuses while either is in use, naming which one,
 * rather than silently leaving it off the document the patient is handed.
 */
export function CaseDetails({
  bill,
  onChange,
  patientId,
}: {
  bill: QuickBillCase;
  onChange: (patch: Partial<QuickBillCase>) => void;
  /** `null` while stage ① has not yet produced a patient to bill. */
  patientId: string | null;
}) {
  const router = useRouter();
  const { submitting, error: submitError, setError: setSubmitError, submit } = useSubmitBill();
  const departments = useCatalogueOptionsState("departments");
  const [referrers, setReferrers] = useState<readonly CatalogueOption[]>([]);
  const loaded = useCatalogueOptions("doctors");

  /**
   * The referrers on offer: whatever the catalogue returned, plus anything
   * added here since. A doctor created mid-bill must be selectable without
   * waiting for a refetch that this screen never triggers.
   */
  const referrerOptions = referrers.length === 0 ? loaded : [...loaded, ...referrers];

  const problems = caseProblems(bill);
  const openIds = bill.groups.map((group) => group.departmentId);

  const toggleDepartment = useCallback(
    (department: CatalogueOption) => {
      const open = bill.groups.some((group) => group.departmentId === department.value);
      onChange({
        groups: open
          ? bill.groups.filter((group) => group.departmentId !== department.value)
          : [...bill.groups, emptyGroup(department.value, department.label)],
      });
    },
    [bill.groups, onChange],
  );

  const patchGroup = useCallback(
    (departmentId: string, patch: Partial<Group>) => {
      onChange({
        groups: bill.groups.map((group) =>
          group.departmentId === departmentId ? { ...group, ...patch } : group,
        ),
      });
    },
    [bill.groups, onChange],
  );

  /**
   * Fill each group's Paid with what that group still owes.
   *
   * Per group and exactly, rather than settling the bill as a whole: the
   * bill's own discount and its collection charge belong to no group, and
   * spreading them across several would need a rounding decision nobody has
   * made. So this does the one thing it can do exactly, and the balance
   * then says what the bill-level figures left over.
   */
  const payGroupsInFull = useCallback(() => {
    onChange({
      groups: bill.groups.map((group) => ({
        ...group,
        paid: subtractMoney(groupTotal(group), group.discount),
      })),
    });
  }, [bill.groups, onChange]);

  /**
   * The two figures that still have nowhere to go — named, not just
   * counted, so the refusal below can say which one to clear.
   */
  const unsavedFigures: string[] = [];
  if (toMinorUnits(bill.collectionCharge) !== 0n) unsavedFigures.push("The collection charge");
  if (bill.groups.some((group) => group.collectedAt !== null && group.collectedAt.trim() !== "")) {
    unsavedFigures.push("Sample collected at");
  }

  /**
   * `Create` is never disabled — a control a clerk cannot work out why they
   * cannot press is worse than one that explains itself when pressed. So
   * every precondition it would otherwise have been disabled for is checked
   * here instead, in the order a clerk would fix them, and reported through
   * the same place a server refusal already lands.
   */
  async function handleCreate() {
    if (patientId === null) {
      setSubmitError("Finish the patient's details first.");
      return;
    }
    if (unsavedFigures.length > 0) {
      setSubmitError(
        unsavedFigures.length === 1
          ? "Clear the figure named above before saving."
          : "Clear the figures named above before saving.",
      );
      return;
    }
    if (hasProblem(problems)) {
      setSubmitError("Correct the figures marked above before saving.");
      return;
    }

    // `submit` reports its own refusal — no investigation chosen, or one
    // needing a specimen type nobody has configured — the same way.
    const created = await submit(patientId, bill);
    if (created) router.push(`/billing/${created.invoiceId}`);
  }

  return (
    <div className="flex flex-col gap-xl">
      <ReferrerRow
        referrerId={bill.referrerId}
        branchId={bill.branchId}
        referrers={referrerOptions}
        onChange={onChange}
        onReferrerCreated={(doctor) => setReferrers((current) => [...current, doctor])}
      />

      <DepartmentTiles
        departments={departments.options}
        openIds={openIds}
        onToggle={toggleDepartment}
        loading={departments.loading}
      />

      {bill.groups.length === 0 ? (
        <p className="text-small text-ink-muted">
          Choose a department above to start adding investigations.
        </p>
      ) : (
        <div className="flex flex-col gap-lg">
          {bill.groups.map((group) => (
            <InvestigationGroup
              key={group.departmentId}
              group={group}
              problems={problems.groups[group.departmentId]}
              onChange={(patch) => patchGroup(group.departmentId, patch)}
              onRemove={() =>
                onChange({
                  groups: bill.groups.filter((other) => other.departmentId !== group.departmentId),
                })
              }
            />
          ))}
        </div>
      )}

      <PaymentDetails
        bill={bill}
        problems={problems}
        onChange={onChange}
        onPayGroupsInFull={payGroupsInFull}
      />

      {unsavedFigures.length > 0 ? (
        <Alert tone="info" title="This bill cannot be saved yet">
          {unsavedFigures.length === 1
            ? `${unsavedFigures[0]} has no column to go to yet, and a Create that dropped it ` +
              "silently would be worse than one that waits. Clear it to save the rest of this bill."
            : `${unsavedFigures.join(" and ")} have no column to go to yet, and a Create that ` +
              "dropped them silently would be worse than one that waits. Clear them to save the " +
              "rest of this bill."}
        </Alert>
      ) : null}

      {submitError ? <Alert tone="error">{submitError}</Alert> : null}

      <div className="flex flex-wrap items-center justify-between gap-md">
        <Button
          type="button"
          variant="primary"
          size="lg"
          disabled={submitting}
          loading={submitting}
          loadingLabel="Saving…"
          onClick={() => void handleCreate()}
        >
          Create
        </Button>

        {hasProblem(problems) ? (
          <p className="text-small text-error">Correct the figures marked above.</p>
        ) : null}
      </div>
    </div>
  );
}
