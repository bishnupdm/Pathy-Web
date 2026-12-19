"use client";

import { useId } from "react";
import { CirclePlus, Search, X } from "lucide-react";

import { ageInYears } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CONTROL_BASE, SelectField, TextField, controlBorder } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { PATIENT_GENDERS, genderLabel, patientName } from "@/features/patients/types";
import type { Patient, PatientGender } from "@/features/patients/types";
import { AGE_UNITS, OPTIONAL_PATIENT_FIELDS, QUICK_BILL_TITLES, sexForTitle } from "./form-state";
import type { OptionalFieldId, QuickBillPatient } from "./form-state";
import { PHONE_DIGITS, nationalNumber } from "./phone";
import type { PatientLookup } from "./use-patient-lookup";

/**
 * Stage ① of the quick-bill sheet — who the patient is.
 *
 * ## The number comes first, and it decides
 *
 * Searching the mobile number is the first gesture, because its answer is
 * the only thing that changes what the rest of the sheet does: an existing
 * patient is filled in from their record, and a number nobody holds means
 * the person at the counter gets registered without anybody having to ask
 * for a second screen. `usePatientLookup` owns that decision; this renders
 * it and reports the gestures back.
 *
 * ## Registration fires on leaving the section
 *
 * Not on the search — `POST /patients` requires a first name and a sex, and
 * neither exists at the moment a number is looked up. So the create waits
 * until the sheet holds what the API demands and focus has gone somewhere
 * else, which is the point at which the clerk has finished with the
 * patient and the next thing they do should not be clicking a button to
 * confirm what they have already typed.
 *
 * "Focus went somewhere else" has to tell two things apart: a click on a
 * part of the page that takes no focus, which *is* leaving the section, and
 * the window losing focus, which is not. `document.hasFocus()` is what
 * separates them — without it, alt-tabbing out of a half-filled sheet would
 * register somebody.
 *
 * ## Age, not date of birth
 *
 * The counter asks "how old are you", and for a walk-in paying cash that is
 * usually the only answer available. `PatientForm` offers the date first
 * and the age as a fallback; this sheet inverts that, because the fallback
 * is the common case here. Three boxes rather than one number and a unit
 * select: an infant's age is "0 years, 7 months, 12 days", and a single
 * value cannot say that. `ageForApi` is what puts the three back into the
 * one figure the API takes.
 *
 * It is still only ever **one** stored date. The server converts a stated
 * age to a date of birth and flags it through `patients.dob_is_estimated` —
 * there is deliberately one column to compute an age from (AGENTS.md), and
 * nothing here adds a second.
 *
 * ## The units are labels, not placeholders
 *
 * docs/DESIGN.md §20 is explicit that a placeholder is not a label, and a
 * box reading "35" with nothing beside it says nothing about what 35 is.
 * The unit sits to the right of its box as a real `<label>` — visible after
 * typing, and still the control's accessible name.
 *
 * ## Four details start hidden
 *
 * Email, address, Aadhaar and history are asked for rarely, so they are
 * chips until somebody wants one (`OPTIONAL_PATIENT_FIELDS`). They are also
 * exactly the fields a registration leaves empty: the create sends what was
 * filled in and mentions nothing else, because a request that names a field
 * asserts something about it.
 */
const SEX_SEGMENTS = PATIENT_GENDERS.map((gender) => ({
  value: gender,
  label: genderLabel(gender),
}));

export function PatientDetails({
  value,
  onChange,
  shown,
  onShownChange,
  lookup,
}: {
  value: QuickBillPatient;
  /** A patch, merged by the page that owns the sheet. */
  onChange: (patch: Partial<QuickBillPatient>) => void;
  /** Which optional details are revealed. Held by the page so adopting a
   *  patient can open the ones their record fills in. */
  shown: readonly OptionalFieldId[];
  onShownChange: (next: readonly OptionalFieldId[]) => void;
  lookup: PatientLookup;
}) {
  const phoneId = useId();
  const sexLabelId = useId();
  const ageLabelId = useId();
  const ageBoxId = useId();

  const digits = value.phone.replace(/\D/g, "");
  const searchable = digits.length === PHONE_DIGITS;
  const { state } = lookup;

  const hidden = OPTIONAL_PATIENT_FIELDS.filter((field) => !shown.includes(field.id));

  /**
   * Focus has left stage ①, so register the patient if there is one to
   * register. `relatedTarget` is null both when a click landed on something
   * unfocusable and when the window itself went away; only the first is
   * leaving the section.
   */
  function onSectionBlur(event: React.FocusEvent<HTMLDivElement>) {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    if (next === null && !document.hasFocus()) return;
    lookup.registerIfReady(value);
  }

  function setPhone(raw: string) {
    // `nationalNumber`, not a bare cap: the field's prefix already says
    // +91, so a pasted international number has to lose its country code
    // rather than its last two digits.
    onChange({ phone: nationalNumber(raw) });
    // Whatever was resolved was resolved about a different number.
    if (state.kind !== "idle") lookup.reset();
  }

  return (
    <div className="flex flex-col gap-xl" onBlur={onSectionBlur}>
      <div className="flex flex-col gap-sm">
        <div className="flex flex-col gap-xs">
          <label htmlFor={phoneId} className="text-label text-ink">
            Mobile number
          </label>

          {/* One control made of three parts, so the country code reads as
              part of the number rather than as a field of its own. The focus
              ring is moved to the group because the input inside has no edge
              of its own to draw it against — a replacement for the base ring
              in `globals.css`, not a removal of it. */}
          <div
            className={
              "flex h-(--control-height-desktop) w-full max-w-[26rem] items-center overflow-hidden " +
              "rounded-md border border-border-strong bg-surface transition-colors duration-fast " +
              "hover:border-ink-muted " +
              "has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 " +
              "has-[input:focus-visible]:outline-primary"
            }
          >
            <span
              data-numeric
              className="flex h-full shrink-0 items-center border-r border-border-strong bg-surface-subtle px-md text-body text-ink-secondary"
            >
              +91
            </span>

            <input
              id={phoneId}
              type="tel"
              inputMode="numeric"
              autoComplete="off"
              value={value.phone}
              onChange={(event) => setPhone(event.target.value)}
              onKeyDown={(event) => {
                // The counter's whole gesture is type-the-number-and-look,
                // and a scanner or a fast typist ends it with Enter. There
                // is no form to submit here, so this is the only thing that
                // would.
                if (event.key === "Enter" && searchable) {
                  event.preventDefault();
                  lookup.search(digits);
                }
              }}
              className="h-full min-w-0 flex-1 bg-transparent px-md text-body text-ink placeholder:text-ink-disabled focus-visible:outline-none"
            />

            <IconButton
              size="sm"
              label="Find this patient"
              icon={<Search aria-hidden="true" className="size-4" />}
              disabled={!searchable || state.kind === "searching"}
              onClick={() => lookup.search(digits)}
              className="mr-xs"
            />
          </div>
        </div>

        <LookupStatus lookup={lookup} sheet={value} />
      </div>

      <div className="flex flex-wrap items-start gap-lg">
        <div className="w-[9rem] shrink-0">
          <SelectField
            label="Title"
            required
            value={value.title}
            onChange={(event) => {
              const title = event.target.value;
              // Last gesture wins: a title states the sex, and a title that
              // states none leaves whatever is there alone rather than
              // clearing an answer somebody already gave.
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
        </div>

        <div className="min-w-[10rem] flex-1">
          <TextField
            label="First name"
            required
            autoComplete="off"
            value={value.firstName}
            onChange={(event) => onChange({ firstName: event.target.value })}
          />
        </div>

        <div className="min-w-[12rem] flex-[2]">
          <TextField
            label="Last name"
            autoComplete="off"
            value={value.lastName}
            onChange={(event) => onChange({ lastName: event.target.value })}
          />
        </div>

        {/* Pushed to the far edge of the row on a wide counter screen, and
            dropping to its own line below that rather than squeezing the
            three names. */}
        <div className="flex flex-col gap-xs desktop:ml-auto">
          <span id={sexLabelId} className="text-label text-ink">
            Sex
            <span className="text-error" aria-hidden="true">
              {" *"}
            </span>
          </span>
          <SegmentedControl<PatientGender | "">
            label="Sex"
            value={value.gender}
            segments={SEX_SEGMENTS}
            onChange={(gender) => onChange({ gender })}
          />
        </div>
      </div>

      <div role="group" aria-labelledby={ageLabelId} className="flex flex-col gap-xs">
        <span id={ageLabelId} className="text-label text-ink">
          Age
          <span className="text-error" aria-hidden="true">
            {" *"}
          </span>
        </span>

        <div className="flex flex-wrap items-center gap-md">
          {AGE_UNITS.map((unit) => {
            const id = `${ageBoxId}-${unit.key}`;

            return (
              <div key={unit.key} className="flex items-center gap-sm">
                {/* The width is on the wrapper: `CONTROL_BASE` carries
                    `w-full`, and two width utilities on one element leave
                    the winner to stylesheet order. */}
                <div className="w-[4.5rem]">
                  <input
                    id={id}
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={value[unit.key]}
                    onChange={(event) => onChange({ [unit.key]: event.target.value })}
                    className={`${CONTROL_BASE} ${controlBorder()} px-sm text-center`}
                  />
                </div>
                <label htmlFor={id} className="text-small text-ink-secondary">
                  {unit.label}
                </label>
              </div>
            );
          })}
        </div>
      </div>

      <label className="flex w-fit items-center gap-sm text-body text-ink">
        <input
          type="checkbox"
          checked={value.onlineReport}
          onChange={(event) => onChange({ onlineReport: event.target.checked })}
          className="size-4 shrink-0 accent-primary"
        />
        Online report requested
      </label>

      {shown.length === 0 ? null : (
        <div className="flex flex-col gap-lg">
          {OPTIONAL_PATIENT_FIELDS.filter((field) => shown.includes(field.id)).map((field) => (
            <OptionalField
              key={field.id}
              label={field.label}
              multiline={field.multiline}
              type={"type" in field ? field.type : undefined}
              inputMode={"inputMode" in field ? field.inputMode : undefined}
              maxLength={"maxLength" in field ? field.maxLength : undefined}
              value={value[field.id]}
              onValueChange={(next) => onChange({ [field.id]: next })}
              onRemove={() => onShownChange(shown.filter((id) => id !== field.id))}
            />
          ))}
        </div>
      )}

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
    </div>
  );
}

/**
 * What the mobile number turned out to mean.
 *
 * The quiet answers sit in one polite live region so a screen reader hears
 * the result of a search it did not watch happen. The two that need a
 * decision — a duplicate refusal and a failure — carry their own
 * `role="alert"` and stay outside it, because nesting live regions makes
 * announcements arrive twice or not at all.
 */
function LookupStatus({ lookup, sheet }: { lookup: PatientLookup; sheet: QuickBillPatient }) {
  const { state } = lookup;

  return (
    <div className="flex max-w-[26rem] flex-col gap-sm">
      <div aria-live="polite" className="text-small">
        {state.kind === "searching" ? (
          <p className="text-ink-muted">Looking this number up…</p>
        ) : null}

        {state.kind === "new" ? (
          <p className="text-ink-secondary">
            Nobody is registered on this number. They will be registered automatically once the
            title, name, sex and age are filled in.
          </p>
        ) : null}

        {state.kind === "existing" ? (
          <p className="text-ink-secondary">
            Already registered — <span className="text-ink">{patientName(state.patient)}</span>
            {", "}
            <span data-numeric>{state.patient.patientCode}</span>.
          </p>
        ) : null}

        {state.kind === "registering" ? <p className="text-ink-muted">Registering…</p> : null}

        {state.kind === "registered" ? (
          <p className="text-success">
            Registered as <span data-numeric>{state.patient.patientCode}</span>.
          </p>
        ) : null}
      </div>

      {state.kind === "choosing" ? (
        <div className="flex flex-col gap-xs rounded-md border border-border p-sm">
          {/* Families share a number, so this is the common case rather than
              an edge one. Picking is the clerk's call: taking the newest
              match would bill the wrong relative without ever saying so. */}
          <p className="px-sm text-caption text-ink-muted">
            {state.matches.length} patients are registered on this number.
          </p>

          {state.matches.map((match) => (
            <button
              key={match.id}
              type="button"
              onClick={() => lookup.choose(match)}
              className="flex flex-wrap items-baseline justify-between gap-sm rounded-sm px-sm py-xs text-left text-small transition-colors duration-fast hover:bg-surface-subtle"
            >
              <span className="text-ink">{patientName(match)}</span>
              <span className="text-caption text-ink-muted">{demographics(match)}</span>
            </button>
          ))}

          <button
            type="button"
            onClick={lookup.declineMatches}
            className="rounded-sm px-sm py-xs text-left text-small text-primary transition-colors duration-fast hover:bg-surface-subtle hover:underline"
          >
            None of these — register a new patient
          </button>
        </div>
      ) : null}

      {state.kind === "duplicate" ? (
        <div
          role="alert"
          className="flex flex-col gap-sm rounded-sm bg-warning-soft px-md py-sm text-small text-ink"
        >
          <p className="font-medium">Possible duplicate</p>
          <p>{state.message}</p>
          <div>
            {/* The same offer `PatientForm` makes, for the same reason: only
                the person at the desk can tell twins from a double
                registration. */}
            <Button type="button" onClick={() => lookup.registerAnyway(sheet)}>
              This is a different person — register anyway
            </Button>
          </div>
        </div>
      ) : null}

      {state.kind === "failed" ? <Alert tone="error">{state.message}</Alert> : null}
    </div>
  );
}

/** "Female, 34" — enough to tell one family member from another. */
function demographics(patient: Patient): string {
  const years = ageInYears(patient.dateOfBirth);
  const parts = [patient.patientCode, genderLabel(patient.gender)];
  if (years !== null) parts.push(`${String(years)}y`);
  return parts.join(" · ");
}

/**
 * One revealed optional detail.
 *
 * Built from `CONTROL_BASE` rather than `TextField` because the remove
 * control belongs on the label row, where the eye already is, and
 * `FieldShell` owns that row. The two exports exist for exactly this kind
 * of caller, so the control itself is still the shared one.
 */
function OptionalField({
  label,
  multiline,
  type,
  inputMode,
  maxLength,
  value,
  onValueChange,
  onRemove,
}: {
  label: string;
  multiline: boolean;
  type?: string;
  inputMode?: "email" | "numeric" | "tel" | "text";
  maxLength?: number;
  value: string;
  onValueChange: (next: string) => void;
  onRemove: () => void;
}) {
  const id = useId();

  return (
    <div className="flex max-w-[32rem] flex-col gap-xs">
      <div className="flex items-center justify-between gap-sm">
        <label htmlFor={id} className="text-label text-ink">
          {label}
        </label>
        <IconButton
          size="sm"
          label={`Remove ${label.toLowerCase()}`}
          icon={<X aria-hidden="true" className="size-4" />}
          onClick={onRemove}
        />
      </div>

      {multiline ? (
        <textarea
          id={id}
          rows={3}
          maxLength={maxLength}
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          className={
            "w-full rounded-md border bg-surface px-md py-sm text-body text-ink " +
            `transition-colors duration-fast ${controlBorder()}`
          }
        />
      ) : (
        <input
          id={id}
          type={type ?? "text"}
          inputMode={inputMode}
          maxLength={maxLength}
          autoComplete="off"
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          className={`${CONTROL_BASE} ${controlBorder()}`}
        />
      )}
    </div>
  );
}
