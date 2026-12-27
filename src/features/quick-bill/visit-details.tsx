"use client";

import { useState } from "react";
import { Plus } from "lucide-react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useBranch } from "@/lib/branch-context";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { SelectField, TextField } from "@/components/ui/field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";
import type { CatalogueOption } from "@/features/master-data/use-catalogue-options";
import { ORDER_PRIORITIES, PRIORITY_LABEL } from "@/features/orders/types";
import type { QuickBillCase } from "./case-state";

const PRIORITY_SEGMENTS = ORDER_PRIORITIES.map((priority) => ({
  value: priority,
  label: PRIORITY_LABEL[priority],
}));

/** Who sent them, where, and how soon it is needed. */
export function VisitDetails({
  bill,
  onChange,
  branchError,
  visitLocked,
  orderLocked,
}: {
  /** With its branch already resolved to the default. */
  bill: QuickBillCase;
  onChange: (patch: Partial<QuickBillCase>) => void;
  branchError?: string;
  visitLocked: boolean;
  orderLocked: boolean;
}) {
  const { can } = useAuth();
  const { branches } = useBranch();
  const [adding, setAdding] = useState(false);
  /** Added from here, so not in the list the page loaded. */
  const [added, setAdded] = useState<readonly CatalogueOption[]>([]);
  const doctors = useCatalogueOptions("doctors");

  return (
    <div className="flex flex-col gap-lg">
      <fieldset disabled={visitLocked} className="flex min-w-0 flex-col gap-lg">
        <div className="flex items-end gap-sm">
          <div className="min-w-0 flex-1">
            <SelectField
              label="Referred by"
              value={bill.referrerId}
              onChange={(event) => onChange({ referrerId: event.target.value })}
            >
              <option value="">Self</option>
              {[...doctors, ...added].map((doctor) => (
                <option key={doctor.value} value={doctor.value}>
                  {doctor.label}
                </option>
              ))}
            </SelectField>
          </div>
          {/* Absent rather than disabled without the grant. */}
          {can("doctor:manage") ? (
            <Button
              type="button"
              aria-label="Add a referrer"
              title="Add a referrer"
              icon={<Plus aria-hidden="true" className="size-4" />}
              onClick={() => setAdding(true)}
            >
              New
            </Button>
          ) : null}
        </div>

        {/* One branch is nothing to choose: the server fills it in. */}
        {branches.length > 1 ? (
          <SelectField
            label="Branch"
            required
            error={branchError}
            value={bill.branchId}
            onChange={(event) => onChange({ branchId: event.target.value })}
          >
            {bill.branchId === "" ? <option value="">Choose a branch</option> : null}
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </SelectField>
        ) : null}

        <TextField
          label="Remarks"
          autoComplete="off"
          maxLength={2000}
          value={bill.remarks}
          onChange={(event) => onChange({ remarks: event.target.value })}
        />
      </fieldset>

      <fieldset disabled={orderLocked} className="flex min-w-0 flex-col items-start gap-xs">
        <span className="text-label text-ink" aria-hidden="true">
          Priority
        </span>
        <SegmentedControl
          label="Priority"
          value={bill.priority}
          segments={PRIORITY_SEGMENTS}
          onChange={(priority) => onChange({ priority })}
        />
      </fieldset>

      <AddReferrer
        open={adding}
        onClose={() => setAdding(false)}
        onCreated={(doctor) => {
          setAdded((current) => [...current, doctor]);
          onChange({ referrerId: doctor.value });
          setAdding(false);
        }}
      />
    </div>
  );
}

/**
 * Register a referring doctor without leaving the bill.
 *
 * `CreateDoctorDto` requires a name and nothing else, which is what makes
 * this safe to offer here: the other fields are optional on the server too,
 * and the record can be completed later under Master data → Doctors. It
 * posts the same request that screen does.
 */
function AddReferrer({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (doctor: CatalogueOption) => void;
}) {
  const [name, setName] = useState("");
  const [registrationNumber, setRegistration] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (name.trim() === "" || saving) return;

    setSaving(true);
    setError(null);

    try {
      const created = await apiData<{ id: string; name: string }>("/api/v1/doctors", {
        method: "POST",
        body: {
          name: name.trim(),
          ...(registrationNumber.trim() === "" ? {} : { registrationNumber }),
          ...(phone.trim() === "" ? {} : { phone }),
        },
      });

      setName("");
      setRegistration("");
      setPhone("");
      onCreated({ value: created.id, label: created.name, name: created.name, retired: false });
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "Could not add that referrer. Try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer
      open={open}
      title="Add a referrer"
      onClose={onClose}
      footer={
        <>
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="quick-bill-referrer"
            variant="primary"
            loading={saving}
            loadingLabel="Adding…"
            disabled={name.trim() === ""}
          >
            Add referrer
          </Button>
        </>
      }
    >
      <form id="quick-bill-referrer" onSubmit={(event) => void submit(event)} noValidate>
        <div className="flex flex-col gap-lg">
          {error ? <Alert tone="error">{error}</Alert> : null}

          <TextField
            label="Name"
            required
            autoComplete="off"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <TextField
            label="Registration number"
            autoComplete="off"
            value={registrationNumber}
            onChange={(event) => setRegistration(event.target.value)}
          />
          <TextField
            label="Phone"
            type="tel"
            autoComplete="off"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        </div>
      </form>
    </Drawer>
  );
}
