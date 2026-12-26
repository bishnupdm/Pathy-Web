"use client";

import { useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { formatAge } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { SelectField, TextField } from "@/components/ui/field";
import { BLOOD_GROUPS, PATIENT_GENDERS, genderLabel, knownBirthDate } from "./types";
import type { Patient } from "./types";

/** Empty strings mean "not given"; they are dropped rather than sent. */
type FormState = Record<string, string>;

/** What a new patient's form may open with. */
export type PatientFields = Partial<
  Record<"firstName" | "lastName" | "dateOfBirth" | "phone" | "email", string>
>;

function initialState(patient: Patient | null, known: PatientFields = {}): FormState {
  if (!patient) return { gender: "FEMALE", ...known };

  return {
    firstName: patient.firstName,
    lastName: patient.lastName ?? "",
    dateOfBirth: knownBirthDate(patient) ?? "",
    gender: patient.gender,
    phone: patient.phone ?? "",
    email: patient.email ?? "",
    address: patient.address ?? "",
    bloodGroup: patient.bloodGroup ?? "",
  };
}

/**
 * What an edit changed, and nothing else.
 *
 * A box that was emptied goes as `null`, which is what clears it. A box left
 * alone is left out, so a birth date worked out from an age, which the box
 * does not show, is neither cleared nor made exact.
 */
function changesTo(patient: Patient, form: FormState): Record<string, unknown> {
  const before = initialState(patient);
  return Object.fromEntries(
    Object.keys(before)
      .filter((name) => (form[name] ?? "").trim() !== before[name])
      .map((name) => [name, (form[name] ?? "").trim() || null]),
  );
}

/**
 * Register or edit a patient — a drawer, so the list stays visible behind it
 * (docs/DESIGN.md §42).
 *
 * The interesting part is the duplicate refusal. The server answers a likely
 * duplicate with 409 and a message naming who it matched; this turns that
 * into a decision rather than an error, because only the person at the desk
 * can tell twins from a double registration (docs/PHASES.md §13). Confirming
 * re-submits with `allowDuplicate`, which is the record of that judgement.
 *
 * Editing sends `expectedVersion`, so an edit made against a record someone
 * else has already changed is refused rather than silently overwriting them
 * (docs/DATABASE.md §38).
 */
export function PatientForm({
  open,
  patient,
  known,
  onClose,
  onSaved,
}: {
  open: boolean;
  /** Null to register a new patient. */
  patient: Patient | null;
  /** For a new patient: what is already known. Read when the form is mounted. */
  known?: PatientFields;
  onClose: () => void;
  onSaved: (patient: Patient) => void;
}) {
  const [form, setForm] = useState<FormState>(() => initialState(patient, known));
  /**
   * Whether the age box is showing instead of the date box.
   *
   * Plenty of people know their age and not their birth date, and Phase 11
   * needs an age to pick a reference range — so "I don't know" must not mean
   * "record nothing". The server converts a stated age into a date of birth
   * and flags it as an estimate; there is still exactly one column to
   * compute an age from afterwards.
   */
  const [byAge, setByAge] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState<string[]>([]);
  /** Set when the server reported a likely duplicate and is awaiting a decision. */
  const [duplicate, setDuplicate] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  /** Begins afresh on every opening, or a cancelled edit would wait in the boxes. */
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setForm(initialState(patient, known));
      setByAge(false);
      setError(null);
      setDetails([]);
      setDuplicate(null);
    }
  }

  const set = (name: string) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [name]: event.target.value }));

  async function submit(event: React.FormEvent, allowDuplicate = false) {
    event.preventDefault();
    if ((form.firstName ?? "").trim() === "") {
      setError("Enter the first name.");
      return;
    }
    setSaving(true);
    setError(null);
    setDetails([]);

    const body: Record<string, unknown> = patient
      ? changesTo(patient, form)
      : Object.fromEntries(Object.entries(form).filter(([, value]) => value.trim() !== ""));
    // The server refuses both together, so only one ever leaves here.
    delete body.ageValue;
    delete body.ageUnit;
    if (byAge && (form.ageValue ?? "").trim() !== "") {
      delete body.dateOfBirth;
      body.age = { value: Number(form.ageValue), unit: form.ageUnit ?? "YEAR" };
    }

    if (allowDuplicate) body.allowDuplicate = true;
    if (patient && Object.keys(body).length === 0) {
      setSaving(false);
      onClose();
      return;
    }
    if (patient) body.expectedVersion = patient.version;

    try {
      const saved = patient
        ? await apiData<Patient>(`/api/v1/patients/${patient.id}`, { method: "PATCH", body })
        : await apiData<Patient>("/api/v1/patients", { method: "POST", body });

      setDuplicate(null);
      onSaved(saved);
    } catch (caught) {
      if (caught instanceof ApiError) {
        // A conflict on a new patient is the duplicate check; on an edit it
        // is a stale version. The two need different offers.
        if (caught.status === 409 && !patient) setDuplicate(caught.message);
        else setError(caught.message);
        setDetails(caught.details);
      } else {
        setError("Could not save. Try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer
      open={open}
      title={patient ? `Edit ${patient.firstName}` : "Register patient"}
      onClose={onClose}
      footer={
        <>
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="patient-form"
            variant="primary"
            loading={saving}
            loadingLabel="Saving…"
          >
            {patient ? "Save changes" : "Register"}
          </Button>
        </>
      }
    >
      <form id="patient-form" onSubmit={(event) => void submit(event)} noValidate>
        <div className="flex flex-col gap-lg">
          {duplicate ? (
            <div
              role="alert"
              className="flex flex-col gap-sm rounded-sm bg-warning-soft px-md py-sm text-small text-ink"
            >
              <p className="font-medium">Possible duplicate</p>
              <p>{duplicate}</p>
              <div>
                <Button
                  type="button"
                  disabled={saving}
                  onClick={(event) => void submit(event, true)}
                >
                  This is a different person — register anyway
                </Button>
              </div>
            </div>
          ) : null}

          {error ? (
            <Alert tone="error">
              <p>{error}</p>
              {details.length > 0 ? (
                <ul className="mt-xs list-disc pl-lg">
                  {details.map((detail) => (
                    <li key={detail}>{detail}</li>
                  ))}
                </ul>
              ) : null}
            </Alert>
          ) : null}

          <div className="grid grid-cols-1 gap-lg tablet:grid-cols-2">
            <TextField
              label="First name"
              required
              autoComplete="off"
              value={form.firstName ?? ""}
              onChange={set("firstName")}
            />
            <TextField
              label="Last name"
              autoComplete="off"
              value={form.lastName ?? ""}
              onChange={set("lastName")}
            />
          </div>

          <div className="grid grid-cols-1 gap-lg tablet:grid-cols-2">
            <SelectField label="Sex" required value={form.gender ?? ""} onChange={set("gender")}>
              {PATIENT_GENDERS.map((gender) => (
                <option key={gender} value={gender}>
                  {genderLabel(gender)}
                </option>
              ))}
            </SelectField>
            <div className="flex flex-col gap-xs">
              {byAge ? (
                <div className="flex items-end gap-sm">
                  <TextField
                    label="Age"
                    type="number"
                    min={0}
                    inputMode="numeric"
                    hint="For when the date of birth is not known."
                    value={form.ageValue ?? ""}
                    onChange={set("ageValue")}
                  />
                  <SelectField
                    label="Unit"
                    value={form.ageUnit ?? "YEAR"}
                    onChange={set("ageUnit")}
                  >
                    <option value="YEAR">Years</option>
                    <option value="MONTH">Months</option>
                    <option value="DAY">Days</option>
                  </SelectField>
                </div>
              ) : (
                <TextField
                  label="Date of birth"
                  type="date"
                  hint={
                    patient?.dobIsEstimated
                      ? `Not recorded. The age on record is ${formatAge(patient.dateOfBirth)}.`
                      : "Used to tell patients with the same name apart."
                  }
                  value={form.dateOfBirth ?? ""}
                  onChange={set("dateOfBirth")}
                />
              )}

              {/* A link, not a second set of fields: offering both at once
                  invites someone to fill in both, and they would disagree. */}
              <button
                type="button"
                onClick={() => setByAge((current) => !current)}
                className="self-start text-caption text-primary hover:underline"
              >
                {byAge ? "Enter a date of birth instead" : "Date of birth unknown — enter age"}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-lg tablet:grid-cols-2">
            <TextField
              label="Phone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              hint="Checked against existing patients to avoid a duplicate record."
              value={form.phone ?? ""}
              onChange={set("phone")}
            />
            <TextField
              label="Email"
              type="email"
              autoComplete="off"
              value={form.email ?? ""}
              onChange={set("email")}
            />
          </div>

          <div className="grid grid-cols-1 gap-lg tablet:grid-cols-2">
            <SelectField
              label="Blood group"
              value={form.bloodGroup ?? ""}
              onChange={set("bloodGroup")}
            >
              <option value="">Not known</option>
              {BLOOD_GROUPS.map((group) => (
                <option key={group} value={group}>
                  {group}
                </option>
              ))}
            </SelectField>
          </div>

          <TextField
            label="Address"
            autoComplete="off"
            value={form.address ?? ""}
            onChange={set("address")}
          />
        </div>
      </form>
    </Drawer>
  );
}
