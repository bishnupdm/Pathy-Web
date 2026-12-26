"use client";

import { useId } from "react";
import { ChevronRight, CirclePlus, RotateCcw, UserPlus, UserRound, X } from "lucide-react";

import { formatPhone } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button, Spinner } from "@/components/ui/button";
import {
  CONTROL_BASE,
  SelectField,
  TextAreaField,
  TextField,
  controlBorder,
} from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { PATIENT_GENDERS, ageSex, genderLabel, patientName } from "@/features/patients/types";
import type { Patient, PatientGender } from "@/features/patients/types";
import type { PatientProblems } from "./create-request";
import { AGE_UNITS, OPTIONAL_PATIENT_FIELDS, QUICK_BILL_TITLES, sexForTitle } from "./form-state";
import type { OptionalFieldId, QuickBillPatient } from "./form-state";
import { PHONE_DIGITS, nationalNumber, phoneTail } from "./phone";
import type { PatientLookup } from "./use-patient-lookup";

const SEX_SEGMENTS = PATIENT_GENDERS.map((gender) => ({
  value: gender,
  label: genderLabel(gender),
}));

/**
 * Who the bill is for.
 *
 * Two faces, never both: a **card** for somebody already registered, and a
 * **form** for somebody new. An existing record is not editable here — the
 * form used to be filled from it, and anything changed in it was dropped
 * without a word.
 */
export function PatientDetails({
  value,
  onChange,
  shown,
  onShownChange,
  lookup,
  problems,
  onRegisterAnyway,
  autoFocus,
}: {
  value: QuickBillPatient;
  onChange: (patch: Partial<QuickBillPatient>) => void;
  shown: readonly OptionalFieldId[];
  onShownChange: (next: readonly OptionalFieldId[]) => void;
  lookup: PatientLookup;
  /** Empty until Create has been pressed. */
  problems: PatientProblems;
  /** Carry on past "this looks like somebody already registered". */
  onRegisterAnyway: () => void;
  autoFocus: boolean;
}) {
  const { state } = lookup;

  if (state.kind === "existing") {
    const tail = phoneTail(state.patient.phone);
    return (
      <PatientCard
        patient={state.patient}
        onChange={() => {
          onChange({ phone: "" });
          lookup.reset();
        }}
        onSomeoneElse={
          tail === ""
            ? undefined
            : () => {
                onChange({ phone: tail });
                lookup.someoneElse();
              }
        }
      />
    );
  }

  const hidden = OPTIONAL_PATIENT_FIELDS.filter((field) => !shown.includes(field.id));

  function setPhone(raw: string) {
    // `nationalNumber`, not a bare cap: the prefix already says +91, so a
    // pasted international number loses its country code, not its last digits.
    const phone = nationalNumber(raw);
    if (phone === value.phone) return;
    onChange({ phone });
    if (phone.length === PHONE_DIGITS) lookup.search(phone);
    else if (state.kind !== "idle") lookup.reset();
  }

  return (
    <div className="flex flex-col gap-lg">
      <div className="flex max-w-[28rem] flex-col gap-sm" data-patient-lookup>
        <PhoneField
          searching={state.kind === "searching"}
          value={value.phone}
          error={problems.phone}
          autoFocus={autoFocus}
          onChange={setPhone}
        />
        <LookupStatus lookup={lookup} phone={value.phone} onRegisterAnyway={onRegisterAnyway} />
      </div>

      {/* Until somebody is chosen there is nobody to fill boxes in for. */}
      {state.kind === "choosing" ? null : (
        <>
          <div className="grid grid-cols-1 items-start gap-lg tablet:grid-cols-[8rem_minmax(0,1fr)_minmax(0,1fr)]">
            <SelectField
              label="Title"
              value={value.title}
              onChange={(event) => {
                const title = event.target.value;
                // Last gesture wins: a title states the sex, and one that states
                // none leaves whatever is there alone.
                const sex = sexForTitle(title);
                onChange(sex === null ? { title } : { title, gender: sex });
              }}
            >
              <option value="" />
              {QUICK_BILL_TITLES.map((title) => (
                <option key={title.value} value={title.value}>
                  {title.value}
                </option>
              ))}
            </SelectField>
            <TextField
              label="First name"
              required
              autoComplete="off"
              maxLength={100}
              error={problems.firstName}
              value={value.firstName}
              onChange={(event) => onChange({ firstName: event.target.value })}
            />
            <TextField
              label="Last name"
              autoComplete="off"
              maxLength={100}
              value={value.lastName}
              onChange={(event) => onChange({ lastName: event.target.value })}
            />
          </div>

          <div className="flex flex-wrap items-start gap-x-xxl gap-y-lg">
            <AgeBoxes value={value} error={problems.age} onChange={onChange} />
            <div
              className="flex flex-col gap-xs"
              data-invalid={problems.gender === undefined ? undefined : true}
            >
              <RequiredLabel>Sex</RequiredLabel>
              <SegmentedControl<PatientGender | "">
                label="Sex"
                value={value.gender}
                segments={SEX_SEGMENTS}
                onChange={(gender) => onChange({ gender })}
                className={problems.gender === undefined ? "" : "border-error"}
              />
              <FieldError>{problems.gender}</FieldError>
            </div>
          </div>

          {OPTIONAL_PATIENT_FIELDS.filter((field) => shown.includes(field.id)).map((field) => {
            const Field = field.multiline ? TextAreaField : TextField;
            return (
              <div key={field.id} className="relative">
                <Field
                  label={field.label}
                  {...(field.multiline ? { rows: 2, maxLength: 2000 } : { type: field.type })}
                  autoComplete="off"
                  error={field.id === "email" ? problems.email : undefined}
                  value={value[field.id]}
                  onChange={(event: { target: { value: string } }) =>
                    onChange({ [field.id]: event.target.value })
                  }
                />
                <IconButton
                  size="sm"
                  label={`Remove ${field.label.toLowerCase()}`}
                  icon={<X aria-hidden="true" className="size-4" />}
                  className="absolute -top-xs right-0"
                  onClick={() => {
                    // Hidden and still sent would be a detail nobody can see.
                    onChange({ [field.id]: "" });
                    onShownChange(shown.filter((id) => id !== field.id));
                  }}
                />
              </div>
            );
          })}

          {hidden.length === 0 ? null : (
            <div className="flex flex-wrap gap-sm">
              {hidden.map((field) => (
                <button
                  key={field.id}
                  type="button"
                  onClick={() => onShownChange([...shown, field.id])}
                  className={
                    "inline-flex h-8 items-center gap-sm rounded-md border border-dashed " +
                    "border-border-strong px-md text-small text-ink-secondary " +
                    "transition-colors duration-fast " +
                    "hover:border-ink-muted hover:bg-surface-subtle hover:text-ink"
                  }
                >
                  <CirclePlus aria-hidden="true" className="size-4 shrink-0" />
                  {field.label}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function PatientCard({
  patient,
  onChange,
  onSomeoneElse,
}: {
  patient: Patient;
  onChange: () => void;
  onSomeoneElse?: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-md">
      <div className="flex min-w-0 items-center gap-md" role="status">
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"
        >
          <UserRound className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="text-body font-semibold text-ink">{patientName(patient)}</p>
          <p className="text-small text-ink-secondary" data-numeric>
            {[
              ageSex(patient),
              patient.phone ? formatPhone(patient.phone) : null,
              patient.patientCode,
            ]
              .filter((part) => part !== null)
              .join(" · ")}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-sm">
        {onSomeoneElse ? (
          <Button type="button" size="sm" onClick={onSomeoneElse}>
            New patient, same number
          </Button>
        ) : null}
        <Button type="button" size="sm" onClick={onChange}>
          Change
        </Button>
      </div>
    </div>
  );
}

function PhoneField({
  searching,
  value,
  error,
  autoFocus,
  onChange,
}: {
  searching: boolean;
  value: string;
  error?: string;
  autoFocus: boolean;
  onChange: (raw: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-xs">
      <label htmlFor={id} className="text-label text-ink">
        Mobile number
      </label>
      <div
        className={
          "flex h-(--control-height-desktop) w-full items-center overflow-hidden rounded-md " +
          "border bg-surface transition-colors duration-fast field-group " +
          controlBorder(error !== undefined)
        }
      >
        <span
          data-numeric
          className="flex h-full shrink-0 items-center border-r border-border-strong bg-surface-subtle px-md text-body text-ink-secondary"
        >
          +91
        </span>
        <input
          id={id}
          type="tel"
          inputMode="numeric"
          autoComplete="off"
          autoFocus={autoFocus}
          aria-invalid={error === undefined ? undefined : true}
          aria-describedby={error === undefined ? undefined : `${id}-error`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={moveBetweenRows}
          className="h-full min-w-0 flex-1 bg-transparent px-md text-body text-ink focus-visible:outline-none"
        />
        {searching ? <Spinner className="mr-md size-4 text-ink-muted" /> : null}
        {!searching && value !== "" ? (
          <IconButton
            size="sm"
            label="Clear the mobile number"
            icon={<X aria-hidden="true" className="size-4" />}
            className="mr-xs"
            onClick={() => {
              onChange("");
              document.getElementById(id)?.focus();
            }}
          />
        ) : null}
      </div>
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}

function AgeBoxes({
  value,
  error,
  onChange,
}: {
  value: QuickBillPatient;
  error?: string;
  onChange: (patch: Partial<QuickBillPatient>) => void;
}) {
  const baseId = useId();
  return (
    <div role="group" aria-label="Age" className="flex flex-col gap-xs">
      <RequiredLabel>Age</RequiredLabel>
      <div className="flex flex-wrap items-center gap-sm tablet:gap-md">
        {AGE_UNITS.map((unit) => {
          const id = `${baseId}-${unit.key}`;
          return (
            <div key={unit.key} className="flex items-center gap-xs">
              <input
                id={id}
                type="number"
                min={0}
                inputMode="numeric"
                aria-invalid={error === undefined ? undefined : true}
                value={value[unit.key]}
                onChange={(event) => onChange({ [unit.key]: event.target.value })}
                className={`${CONTROL_BASE} ${controlBorder(error !== undefined)} w-12! px-xs text-center tablet:w-16!`}
              />
              <label htmlFor={id} className="text-small text-ink-secondary">
                {unit.label}
              </label>
            </div>
          );
        })}
      </div>
      <FieldError>{error}</FieldError>
    </div>
  );
}

function RequiredLabel({ children }: { children: string }) {
  return (
    <span className="text-label text-ink">
      {children}
      <span className="text-error" aria-hidden="true">
        {" *"}
      </span>
    </span>
  );
}

function FieldError({ id, children }: { id?: string; children: string | undefined }) {
  if (children === undefined) return null;
  return (
    <p id={id} role="alert" className="text-caption text-error">
      {children}
    </p>
  );
}

/** What the number turned out to mean, and what that asks of the clerk. */
function LookupStatus({
  lookup,
  phone,
  onRegisterAnyway,
}: {
  lookup: PatientLookup;
  phone: string;
  onRegisterAnyway: () => void;
}) {
  const { state } = lookup;

  return (
    <>
      <p aria-live="polite" className="text-small text-ink-muted empty:hidden">
        {state.kind === "searching" ? "Looking this number up…" : null}
        {state.kind === "new" ? "New patient. Fill in the details below." : null}
        {state.kind === "idle" && phone === "" ? "No mobile number? Leave this empty." : null}
      </p>

      {state.kind === "choosing" ? (
        <FamilyList
          matches={state.matches}
          onChoose={lookup.choose}
          onSomeoneElse={lookup.someoneElse}
        />
      ) : null}

      {state.kind === "duplicate" ? (
        <Alert tone="warning" title="This patient may already be registered">
          <p>{state.message}</p>
          <Button type="button" size="sm" className="mt-sm" onClick={onRegisterAnyway}>
            Different person, create the bill
          </Button>
        </Alert>
      ) : null}

      {state.kind === "failed" ? (
        <Alert tone="error">
          <p>{state.message}</p>
          {phone.length === PHONE_DIGITS ? (
            <Button
              type="button"
              size="sm"
              className="mt-sm"
              icon={<RotateCcw aria-hidden="true" className="size-4" />}
              onClick={() => lookup.search(phone)}
            >
              Try again
            </Button>
          ) : null}
        </Alert>
      ) : null}
    </>
  );
}

const FAMILY_ROW =
  "flex w-full items-center gap-md px-md py-sm text-left transition-colors duration-fast " +
  "hover:bg-surface-subtle focus-visible:bg-surface-subtle focus-visible:-outline-offset-2";

/**
 * Everybody on one number, for somebody to pick from.
 *
 * Buttons rather than a listbox: each one is an answer, and Tab reaches them.
 * The arrows move between them as well, starting from the number itself.
 */
function FamilyList({
  matches,
  onChoose,
  onSomeoneElse,
}: {
  matches: readonly Patient[];
  onChoose: (patient: Patient) => void;
  onSomeoneElse: () => void;
}) {
  return (
    <div
      role="group"
      aria-label="Patients on this number"
      onKeyDown={moveBetweenRows}
      className="overflow-hidden rounded-md border border-border"
    >
      <p role="status" className="bg-surface-subtle px-md py-sm text-small text-ink-secondary">
        {matches.length} patients use this number. Who is this bill for?
      </p>
      <ul className="max-h-80 divide-y divide-border overflow-y-auto border-t border-border">
        {matches.map((match) => (
          <li key={match.id}>
            <button
              type="button"
              data-family-row
              onClick={() => onChoose(match)}
              className={FAMILY_ROW}
            >
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-small font-semibold text-primary"
              >
                {match.firstName.charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-body font-medium break-words text-ink">
                  {patientName(match)}
                </span>
                <span className="block text-small text-ink-muted" data-numeric>
                  {ageSex(match)} · {match.patientCode}
                </span>
              </span>
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        data-family-row
        onClick={onSomeoneElse}
        className={`${FAMILY_ROW} border-t border-border text-body font-medium text-primary`}
      >
        <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center">
          <UserPlus className="size-5" />
        </span>
        Add a new patient
      </button>
    </div>
  );
}

/** Up and down between the rows, from the number box or from a row. */
function moveBetweenRows(event: React.KeyboardEvent<HTMLElement>) {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const rows = [
    ...(event.currentTarget
      .closest("[data-patient-lookup]")
      ?.querySelectorAll<HTMLElement>("[data-family-row]") ?? []),
  ];
  if (rows.length === 0) return;
  event.preventDefault();
  const at = rows.findIndex((row) => row === document.activeElement);
  const next = at === -1 ? 0 : at + (event.key === "ArrowDown" ? 1 : -1);
  rows[Math.min(Math.max(next, 0), rows.length - 1)]?.focus();
}
