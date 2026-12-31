"use client";

import { useId, useMemo, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatDateTime, formatDecimal } from "@/lib/format";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CONTROL_BASE, controlBorder } from "@/components/ui/field";
import { Surface } from "@/components/ui/surface";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/status-badge";
import {
  FLAG_GLYPH,
  FLAG_LABEL,
  FLAG_TONE,
  ROW_STATE_LABEL,
  ROW_STATE_TONE,
  amendable,
  formatDelta,
  formatRange,
  isCritical,
  measurementInput,
  rangeOf,
  rowState,
  sheetStatus,
  signedOff,
  submitWording,
  typedUnit,
  unitChoicesOf,
  unitOf,
} from "./types";
import { BlockedNotice } from "./blocked-notice";
import { SheetDocumentHead } from "./sheet-document-head";
import { SheetHeaderPanel } from "./sheet-header";
import { StaleSheet, isStale } from "./stale-sheet";
import { UnitChoice, UnitQuestion } from "./unit-choice";
import type { PickedUnit } from "./unit-choice";
import type { EntrySheet, RowState, SheetRow } from "./types";

/**
 * What a `NUMERIC` parameter will accept — the same expression the server
 * enforces, for the same reason it enforces it: `numeric(14,4)` holds ten
 * integer digits and four decimal places.
 *
 * Checked here as well as there because "validation must be immediate"
 * (docs/DESIGN.md §33). It is a courtesy to the person typing, never the
 * authority: the server refuses the same value whatever this says.
 */
const NUMERIC_VALUE = /^-?\d{1,10}(\.\d{1,4})?$/;

/**
 * The left rail, by row state (docs/UI_IMPLEMENTATION_PLAN.md §F.14).
 *
 * Every row keeps a four-pixel rail, transparent where there is nothing to
 * say, so a value does not shift sideways as its state changes. The rail is
 * a second reading of the badge beneath the value and carries no meaning of
 * its own — a laboratory where half the staff cannot separate red from
 * green still reads this grid from the words (docs/DESIGN.md §6).
 *
 * `BLANK` is deliberately the same as an ordinary unstated row: a
 * calculated parameter waiting for its inputs is normal work in progress,
 * not a problem to flag.
 */
const ROW_RAIL: Record<RowState, string> = {
  BLANK: "border-l-transparent",
  DRAFT: "border-l-border-strong",
  RETURNED: "border-l-error",
  SUBMITTED: "border-l-info",
  UNDER_VERIFICATION: "border-l-warning",
  VERIFIED: "border-l-success",
  RELEASED: "border-l-success",
};

/**
 * A column heading, in the printed report's idiom.
 *
 * `.report-values th` in `globals.css` sets its headings in small
 * letter-spaced capitals over a rule, and the entry grid now says
 * `PARAMETER RESULT UNIT REFERENCE` the same way — so a technologist is
 * reading the shape of the page they will sign rather than a different
 * table of the same numbers.
 *
 * The rule under it is `border-strong`: it separates the headings from the
 * values, where the hairlines between rows only separate one value from
 * the next.
 */
const HEADING =
  "border-b border-border-strong px-lg py-md text-caption font-semibold tracking-[0.06em] " +
  "text-ink-secondary uppercase";

/**
 * The result-entry sheet — docs/DESIGN.md §33.
 *
 * Parameter, result, unit, reference range: the four columns §33 names, in
 * that order, plus the patient's previous value where there is one
 * ("historical values may be shown where clinically appropriate") and the
 * flag once a value has been stated.
 *
 * ## What it does not decide
 *
 * Nothing here interprets a value. The flag, the calculated parameters and
 * the delta are all computed by the server in SQL on submission, and this
 * screen renders what comes back — it does not predict them while typing.
 * A screen that guessed would eventually disagree with the report, and the
 * report is the document that leaves the building.
 *
 * ## A critical value is unmistakable, three times over
 *
 * The row is tinted, the figure gains weight, and the flag says
 * "Critically high" in words — because a value a clinician has to be
 * telephoned about must not depend on anybody noticing a colour
 * (docs/UI_UX.md §11.5).
 *
 * `can(...)` hides the actions the server would refuse anyway. It
 * authorises nothing.
 */
export function ResultEntry({
  sheet,
  onSaved,
  onSubmitted,
  onReleased,
  onAcknowledge,
  onAmend,
}: {
  sheet: EntrySheet;
  onSaved: (sheet: EntrySheet) => void;
  /**
   * A submission landed — the page offers the next job in the worklist.
   *
   * Fired from the server's answer, on the submit path only. Saving a draft
   * does not finish anything, so it does not offer a next.
   */
  onSubmitted?: () => void;
  /** The case's report was released from this sheet. */
  onReleased: () => void;
  onAcknowledge: (row: SheetRow) => void;
  onAmend: () => void;
}) {
  const { can } = useAuth();
  const toast = useToast();

  /** What has been typed, keyed by parameter. Seeded from what is stored. */
  const [typed, setTyped] = useState<Record<string, string>>(() => seedValues(sheet));
  /** The unit a box was typed for, where the parameter has changed to another since. */
  const [typedFor, setTypedFor] = useState<Record<string, string>>({});
  const [picked, setPicked] = useState<PickedUnit | null>(null);
  const [busy, setBusy] = useState<"save" | "submit" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState<string | null>(null);

  /** Whether this laboratory signs off separately — see `submitWording`. */
  const wording = submitWording(sheet);

  const editable = useMemo(() => sheet.rows.filter((row) => isEditable(sheet, row)), [sheet]);

  const invalid = useMemo(() => {
    const problems: Record<string, string> = {};

    for (const row of editable) {
      const value = (typed[row.parameter.id] ?? "").trim();
      if (value === "") continue;

      if (row.parameter.dataType === "NUMERIC" && !NUMERIC_VALUE.test(value)) {
        problems[row.parameter.id] = "Enter a number with at most four decimal places.";
      }
    }

    return problems;
  }, [editable, typed]);

  const hasInvalid = Object.keys(invalid).length > 0;
  const isTyped = (row: SheetRow) => (typed[row.parameter.id] ?? "").trim() !== "";
  const hasAnything = editable.some(isTyped);

  const signed = useMemo(
    () =>
      signedOff(
        sheet.rows.flatMap(({ result }) => (result && result.value !== null ? [result] : [])),
        editable.length,
      ),
    [sheet, editable],
  );

  /** Every editable parameter's current value, as the API takes them. */
  function payload() {
    return editable.map((row) => {
      const value = (typed[row.parameter.id] ?? "").trim();
      return {
        testParameterId: row.parameter.id,
        value: value === "" ? null : value,
        // What this screen was showing, so the server can tell a correction
        // from overwriting a value this person never saw.
        was: row.result?.value ?? null,
        ...typedUnit(row),
      };
    });
  }

  /** Show the sheet as the server has it, with nothing of this person's on it. */
  function show(latest: EntrySheet) {
    onSaved(latest);
    setTyped(seedValues(latest));
    setTypedFor({});
  }

  /**
   * Show it with what this person typed kept: a box they left alone takes the
   * value that is stored now.
   */
  function showKeepingMine(latest: EntrySheet) {
    const [before, after] = [seedValues(sheet), seedValues(latest)];
    const isMine = (id: string) => typed[id] !== undefined && typed[id] !== before[id];
    const units = new Map(sheet.rows.map((row) => [row.parameter.id, row.parameter.unit]));

    onSaved(latest);
    setTyped(
      Object.fromEntries(
        Object.entries(after).map(([id, value]) => [id, isMine(id) ? (typed[id] ?? "") : value]),
      ),
    );
    setTypedFor((current) =>
      Object.fromEntries(
        latest.rows.flatMap(({ parameter: { id, unit } }) => {
          const meant = current[id] ?? units.get(id);
          return isMine(id) && typed[id]?.trim() && meant && meant !== unit ? [[id, meant]] : [];
        }),
      ),
    );
  }

  async function send(action: "save" | "submit"): Promise<boolean> {
    setBusy(action);
    setError(null);
    setStale(null);

    try {
      const saved = await apiData<EntrySheet>(
        action === "save"
          ? `/api/v1/order-items/${sheet.orderItem.id}/results`
          : `/api/v1/order-items/${sheet.orderItem.id}/results/submit`,
        { method: "POST", body: { values: payload() } },
      );

      show(saved);
      // Toasted from the response, never from the intent: until the server
      // has answered, nothing has been stated (docs/DESIGN.md §46).
      toast.success(
        action === "save" ? "Draft saved" : wording.submitted,
        sheet.orderItem.test?.name,
      );
      if (action === "submit") onSubmitted?.();
      return true;
    } catch (caught) {
      if (caught instanceof ApiError && isStale(caught)) {
        setStale(caught.message);
        return false;
      }
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Could not save these results. Check the connection and try again.",
      );
      return false;
    } finally {
      setBusy(null);
    }
  }

  const criticalUnacknowledged = sheet.rows.filter(
    (row) => isCritical(row.result?.flag ?? null) && !row.criticalAcknowledged,
  );

  return (
    <>
      <SheetHeaderPanel
        sheet={sheet}
        entry={
          // Boxes left empty on purpose do not stand in the way of the report.
          // Typing in one brings its buttons back.
          editable.length > 0 && (signed === null || hasAnything)
            ? {
                busy,
                canSave: !hasInvalid,
                canSubmit: hasAnything,
                // No value is marked as required, so it is all of them.
                complete: editable.every(isTyped),
                changed: editable.some(
                  ({ parameter: { id }, result }) =>
                    (typed[id] ?? "").trim() !== measurementInput(result?.value),
                ),
                onSend: send,
              }
            : null
        }
        signed={signed}
        onReleased={onReleased}
      >
        {hasInvalid ? (
          <p className="text-small text-error tablet:text-right">
            Correct the highlighted values before saving.
          </p>
        ) : null}
        {error ? <Alert tone="error">{error}</Alert> : null}
        {stale ? (
          <StaleSheet<EntrySheet>
            reason={stale}
            path={`/api/v1/order-items/${sheet.orderItem.id}/results`}
            onTheirs={(latest) => {
              show(latest);
              setStale(null);
            }}
            onMine={(latest) => {
              showKeepingMine(latest);
              setStale(null);
            }}
          />
        ) : null}
      </SheetHeaderPanel>

      <section className="flex flex-col gap-lg">
        <BlockedNotice sheet={sheet} />

        {/* A critical value is a telephone call, not a bold number. The alert
            stays until the call has been recorded, because Phase 12 refuses to
            release a report carrying an unacknowledged one. */}
        {criticalUnacknowledged.length > 0 ? (
          <Alert
            tone="error"
            title="A clinician has to be told"
            action={
              can("result:enter") ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    const first = criticalUnacknowledged[0];
                    if (first) onAcknowledge(first);
                  }}
                >
                  Record the call
                </Button>
              ) : null
            }
          >
            {criticalUnacknowledged.length === 1
              ? `${criticalUnacknowledged[0]?.parameter.name ?? "A parameter"} is a critical value. A clinician has to be told before this report can be released.`
              : `${String(criticalUnacknowledged.length)} critical values need a clinician told before this report can be released.`}
          </Alert>
        ) : null}

        {/* The sheet reads as the page of a report it will become: the test
            named at the head, then the four columns §33 names, set the way
            the printed document sets them
            (docs/UI_IMPLEMENTATION_PLAN.md §Z).

            It is **not** a second rendering of the report. The report's
            layout belongs to `ReportHtmlService` and `report-sheet.tsx`, and
            nothing here is derived from the document model: these are the
            laboratory's own working columns — the previous value and the
            flag among them — set in the printed document's idiom so that a
            technologist is reading the same shape they will sign. */}
        <Surface level="outline" className="overflow-hidden">
          {/* The section heading a report prints above its columns — the
              test, its status and its method, said once for all three
              disciplines (`sheet-document-head.tsx`). */}
          <SheetDocumentHead
            sheet={sheet}
            status={sheetStatus(sheet)}
            trailing={
              sheet.rows.length === 0 ? null : (
                <span data-numeric>
                  {sheet.rows.length} {sheet.rows.length === 1 ? "parameter" : "parameters"}
                </span>
              )
            }
          />

          {/* Wide content scrolls inside its own container, with the parameter
              column frozen: below 1024px the grid is read sideways, and a
              number is meaningless once its parameter name has scrolled off
              (docs/UI_IMPLEMENTATION_PLAN.md §H.1). */}
          <div className="isolate overflow-x-auto">
            <table className="w-full border-collapse text-body">
              <caption className="sr-only-label">
                Results for {sheet.orderItem.test?.name ?? "this test"}
              </caption>
              <thead>
                <tr className="text-left">
                  <th
                    scope="col"
                    // The rail of the rows under it, or the band has a notch there.
                    className={`sticky left-0 z-(--z-table-header) border-l-4 border-l-table-header bg-table-header ${HEADING}`}
                  >
                    Parameter
                  </th>
                  {["Result", "Unit", "Reference", "Previous", "Flag"].map((heading) => (
                    <th
                      key={heading}
                      scope="col"
                      style={heading === "Result" ? { width: "220px" } : undefined}
                      className={`bg-table-header whitespace-nowrap ${HEADING}`}
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sheet.rows.map((row) => (
                  <ParameterRow
                    key={row.parameter.id}
                    row={row}
                    sheet={sheet}
                    typed={typed[row.parameter.id] ?? ""}
                    error={invalid[row.parameter.id]}
                    typedFor={typedFor[row.parameter.id]}
                    onChange={(value) => {
                      setTyped((current) => ({ ...current, [row.parameter.id]: value }));
                      setTypedFor((current) =>
                        Object.fromEntries(
                          Object.entries(current).filter(([id]) => id !== row.parameter.id),
                        ),
                      );
                    }}
                    onPickUnit={setPicked}
                    onAcknowledge={() => onAcknowledge(row)}
                  />
                ))}
              </tbody>
            </table>
          </div>

          {/* Which date the Reference column was read at, for whoever checks one: a
              child's range picked against today and not the draw date is a wrong
              report. A quiet line at the foot, because it is not read to enter a
              value (§Z.8).

              With no tube the date is the registration's (§V), and it says so:
              nobody took a specimen then. */}
          {sheet.rows.length === 0 ? null : (
            <p className="border-t border-border px-lg py-sm text-caption text-ink-muted">
              Reference ranges as of <span data-numeric>{formatDateTime(sheet.drawnAt)}</span>,{" "}
              {sheet.sample === null
                ? "when the test was registered"
                : "when the specimen was taken"}
            </p>
          )}
        </Surface>

        {sheet.rows.length === 0 ? (
          <p className="text-small text-ink-secondary">
            This test has no parameters configured, so there is nothing to enter against it. Add
            them under Tests in master data.
          </p>
        ) : null}

        {/* A verified value is corrected by amendment, never by editing. The
            button appears only when there is something verified to correct,
            so the ordinary path — enter, submit — is never cluttered by it. */}
        {amendable(sheet).length > 0 && can("result:enter") && can("result:submit") ? (
          <Surface className="flex flex-wrap items-center justify-between gap-md px-lg py-md">
            <p className="text-small text-ink-secondary">
              Signed-off values on this test can only be superseded by an amendment carrying a
              reason.
            </p>
            <Button type="button" onClick={onAmend}>
              Amend results
            </Button>
          </Surface>
        ) : null}
      </section>

      {/* Out here and not in its row: what is drawn inside the grid stays under
          the pinned buttons, a dialog included. */}
      {picked ? (
        <UnitQuestion
          orderItemId={sheet.orderItem.id}
          picked={picked}
          onClose={() => setPicked(null)}
          onChanged={showKeepingMine}
        />
      ) : null}
    </>
  );
}

/**
 * One parameter's line.
 *
 * A submitted value is text, not an input: it has been stated, and it is
 * superseded by a new version carrying a reason rather than edited in
 * place — sent back to draft by a verifier, or amended once verified.
 */
function ParameterRow({
  row,
  sheet,
  typed,
  error,
  typedFor,
  onChange,
  onPickUnit,
  onAcknowledge,
}: {
  row: SheetRow;
  sheet: EntrySheet;
  typed: string;
  error?: string;
  /** The unit the number in the box was typed for, when it is not this one. */
  typedFor?: string;
  onChange: (value: string) => void;
  onPickUnit: (picked: PickedUnit) => void;
  onAcknowledge: () => void;
}) {
  const { can } = useAuth();
  const { parameter, result } = row;
  const critical = isCritical(result?.flag ?? null);
  const delta = formatDelta(result?.deltaPercent ?? null);
  const state = rowState(row);
  const units = can("result:enter") ? unitChoicesOf(sheet, row) : [];

  // A critical value takes the rail from the lifecycle state: the badge
  // under the value still says whether it is submitted or verified, and the
  // thing the rail is for is catching the eye of somebody scanning twenty
  // rows for the one that needs a telephone.
  const tint = critical ? "bg-error-soft" : "";

  return (
    <tr className={`border-b border-border last:border-b-0 ${tint}`}>
      {/* The rail is on the cell rather than on the row so that it stays
          put when the grid is scrolled sideways — which is how the grid is
          read below 1024px, and the rail is no use once it has scrolled
          out of the frame. */}
      <th
        scope="row"
        className={`sticky left-0 z-10 border-l-4 px-lg py-md text-left align-baseline font-normal ${critical ? "border-l-error bg-error-soft" : `${ROW_RAIL[state]} bg-surface`}`}
      >
        <span className="text-body text-ink">{parameter.name}</span>
        <span className="ml-sm font-mono text-caption text-ink-muted">{parameter.code}</span>
        {parameter.isCalculated ? (
          <span className="mt-xs block text-caption text-ink-muted">
            Calculated on submission — not keyed in.
          </span>
        ) : null}
      </th>

      <td className="px-lg py-md align-baseline">
        {/* Why a verifier sent it back. It sits against the value rather
            than at the top of the screen because a panel comes back one
            parameter at a time, and "repeat the albumin" is unusable if it
            is not beside the albumin. */}
        {row.returnedReason ? (
          <p className="mb-sm rounded-md bg-error-soft px-sm py-xs text-caption text-error">
            Sent back: {row.returnedReason}
          </p>
        ) : null}

        {isEditable(sheet, row) ? (
          <ValueInput row={row} typed={typed} error={error} onChange={onChange} />
        ) : (
          <span
            data-numeric={parameter.dataType === "NUMERIC" ? "" : undefined}
            className={critical ? "text-body font-semibold text-error" : "text-body text-ink"}
          >
            {formatDecimal(result?.value)}
          </span>
        )}

        {typedFor ? (
          <p role="status" className="mt-xs text-caption text-ink-secondary">
            Typed for {typedFor}. Check that it is in {parameter.unit}.
          </p>
        ) : null}

        {/* The value's own state, against the value. The sheet's state is in
            the header and is the furthest-behind of these — a panel with one
            parameter still submitted is not a verified panel, and each row
            has to be able to say so for itself. */}
        {state === "BLANK" ? null : (
          <span className="mt-xs block">
            <StatusBadge tone={ROW_STATE_TONE[state]} variant="dot">
              {ROW_STATE_LABEL[state]}
            </StatusBadge>
          </span>
        )}
      </td>

      <td className="px-lg py-md align-baseline text-ink-secondary">
        {units.length > 1 ? (
          <UnitChoice parameter={parameter} choices={units} onPick={onPickUnit} />
        ) : (
          (unitOf(row) ?? "—")
        )}
      </td>

      <td className="px-lg py-md align-baseline text-ink-secondary" data-numeric>
        {formatRange(rangeOf(row))}
      </td>

      <td className="px-lg py-md align-baseline text-ink-secondary">
        {row.previous ? (
          <span className="flex flex-col">
            <span data-numeric>{formatDecimal(row.previous.value)}</span>
            <span className="text-caption text-ink-muted">{formatDateTime(row.previous.at)}</span>
          </span>
        ) : (
          "—"
        )}
      </td>

      <td className="px-lg py-md align-baseline">
        <div className="flex flex-col items-start gap-xs">
          {result?.flag ? (
            <StatusBadge tone={FLAG_TONE[result.flag]}>
              {FLAG_GLYPH[result.flag]
                ? `${FLAG_GLYPH[result.flag]} ${FLAG_LABEL[result.flag]}`
                : FLAG_LABEL[result.flag]}
            </StatusBadge>
          ) : state === "BLANK" ? (
            <span className="text-caption whitespace-nowrap text-ink-muted">Not entered</span>
          ) : state === "DRAFT" || state === "RETURNED" ? (
            // Flags are assigned in SQL on submission, so a draft has none
            // yet. Saying so is better than an em dash the reader has to
            // interpret, and better still than guessing the flag here.
            <span className="text-caption text-ink-muted">Flagged on submission</span>
          ) : (
            // The server's own distinction: "nothing to compare against"
            // and "within the reference range" are different statements,
            // and a null flag is the first of them.
            <span className="text-caption text-ink-muted">Nothing to compare against</span>
          )}

          {/* The delta is a flag for a human to look at, never a refusal. */}
          {delta ? (
            <span className="text-caption text-ink-muted">{delta} on the previous value</span>
          ) : null}

          {critical ? (
            row.criticalAcknowledged ? (
              <span className="text-caption text-ink-muted">Clinician informed</span>
            ) : can("result:enter") ? (
              <button
                type="button"
                onClick={onAcknowledge}
                className="text-caption font-semibold text-error hover:underline"
              >
                Record the call
              </button>
            ) : null
          ) : null}
        </div>
      </td>
    </tr>
  );
}

/** The control a parameter's `data_type` calls for. */
function ValueInput({
  row,
  typed,
  error,
  onChange,
}: {
  row: SheetRow;
  typed: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const { parameter } = row;
  const messageId = useId();
  const label = `${parameter.name} result`;
  const shell = `${CONTROL_BASE} ${controlBorder(Boolean(error))}`;

  if (parameter.dataType === "OPTION" || parameter.dataType === "BOOLEAN") {
    const options =
      parameter.dataType === "BOOLEAN"
        ? [
            { id: "true", value: "true", label: "Yes" },
            { id: "false", value: "false", label: "No" },
          ]
        : row.options;

    return (
      <Select
        aria-label={label}
        value={typed}
        onChange={(event) => onChange(event.target.value)}
        className={shell}
      >
        <option value="">—</option>
        {options.map((option) => (
          <option key={option.id} value={option.value}>
            {option.label ?? option.value}
          </option>
        ))}
      </Select>
    );
  }

  return (
    <div className="flex flex-col gap-xs">
      <input
        aria-label={label}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? messageId : undefined}
        // `inputMode` rather than `type="number"`: a number input drops a
        // trailing decimal point while it is being typed and silently
        // rounds what it cannot represent. The value is a decimal string
        // from the keyboard to the database (docs/DATABASE.md §2).
        inputMode={parameter.dataType === "NUMERIC" ? "decimal" : undefined}
        value={typed}
        onChange={(event) => onChange(event.target.value)}
        className={shell}
        data-numeric={parameter.dataType === "NUMERIC" ? "" : undefined}
      />
      {error ? (
        <span id={messageId} role="alert" className="text-caption text-error">
          {error}
        </span>
      ) : null}
    </div>
  );
}

/** A value can be keyed in only while it is a draft on a live specimen. */
function isEditable(sheet: EntrySheet, row: SheetRow): boolean {
  if (!sheet.enterable) return false;
  if (row.parameter.isCalculated) return false;

  return row.result === null || row.result.status === "DRAFT";
}

/** What is stored, as the text a person would have typed to produce it. */
function seedValues(sheet: EntrySheet): Record<string, string> {
  const values: Record<string, string> = {};

  for (const row of sheet.rows) {
    values[row.parameter.id] = measurementInput(row.result?.value);
  }

  return values;
}
