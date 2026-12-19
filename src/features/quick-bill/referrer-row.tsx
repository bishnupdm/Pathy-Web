"use client";

import { useState } from "react";
import Link from "next/link";
import { ListTree, Plus } from "lucide-react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useBranch } from "@/lib/branch-context";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { SelectField, TextField } from "@/components/ui/field";
import type { CatalogueOption } from "@/features/master-data/use-catalogue-options";

/**
 * Who sent the patient, where the specimen is being taken, and by whom.
 *
 * ## Three fields, two of which already exist
 *
 * The referrer is a `doctors` row and ends up on `visits.doctor_id` — the
 * same referrer every other screen means. The collection centre is a
 * **branch**: `visits`, `orders`, `invoices` and `samples` all inherit a
 * branch, and `TenantContextService` resolves which ones this membership
 * may act in, so the list here is the grant and never a free-text site.
 *
 * The collection agent has no master data behind it. Rather than invent an
 * entity at a billing counter, the field is drawn and disabled and says so
 * — the layout is the one asked for, and nothing pretends to store a value
 * it has nowhere to put.
 */
export function ReferrerRow({
  referrerId,
  branchId,
  referrers,
  onChange,
  onReferrerCreated,
}: {
  referrerId: string;
  branchId: string;
  referrers: readonly CatalogueOption[];
  onChange: (patch: { referrerId?: string; branchId?: string }) => void;
  /** A newly created doctor, so the picker can list them before it refetches. */
  onReferrerCreated: (doctor: CatalogueOption) => void;
}) {
  const { can } = useAuth();
  const { branches } = useBranch();
  const [adding, setAdding] = useState(false);

  return (
    <div className="flex flex-col gap-sm">
      <div className="flex flex-wrap items-start gap-lg">
        <div className="flex min-w-[20rem] flex-1 items-end gap-sm">
          <div className="min-w-0 flex-1">
            <SelectField
              label="Referred by"
              required
              value={referrerId}
              onChange={(event) => onChange({ referrerId: event.target.value })}
            >
              <option value="" />
              {referrers.map((referrer) => (
                <option key={referrer.value} value={referrer.value}>
                  {referrer.label}
                </option>
              ))}
            </SelectField>
          </div>

          {/* Creating a referrer needs one field — a name — so it is offered
              here rather than sending the clerk to the master screen
              mid-bill. Adding a *test* is not offered the same way: a test
              has to state its specimen or be refused
              (`assertSpecimenStated`), and that is not a decision to make at
              a counter. */}
          {can("doctor:manage") ? (
            <Button
              type="button"
              icon={<Plus aria-hidden="true" className="size-4" />}
              onClick={() => setAdding(true)}
            >
              Add new
            </Button>
          ) : null}
        </div>

        <div className="w-[14rem]">
          <SelectField
            label="Collection centre"
            required
            value={branchId}
            onChange={(event) => onChange({ branchId: event.target.value })}
          >
            <option value="" />
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </SelectField>
        </div>

        <div className="w-[14rem]">
          <SelectField
            label="Sample collection agent"
            disabled
            hint="No collection-agent master exists yet."
            value=""
            onChange={() => undefined}
          >
            <option value="" />
          </SelectField>
        </div>
      </div>

      <Link
        href="/master-data/doctors"
        className="inline-flex w-fit items-center gap-xs text-small text-primary hover:underline"
      >
        <ListTree aria-hidden="true" className="size-4" />
        Manage referrers
      </Link>

      <AddReferrer
        open={adding}
        onClose={() => setAdding(false)}
        onCreated={(doctor) => {
          onReferrerCreated(doctor);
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
      onCreated({ value: created.id, label: created.name });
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
