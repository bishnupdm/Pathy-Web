"use client";

import { useId, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CONTROL_BASE, TextAreaField, controlBorder } from "@/components/ui/field";
import { Surface } from "@/components/ui/surface";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/status-badge";
import {
  CULTURE_LABEL,
  CULTURE_RESULTS,
  SUSCEPTIBILITIES,
  SUSCEPTIBILITY_LABEL,
  SUSCEPTIBILITY_LETTER,
  SUSCEPTIBILITY_TONE,
  signedOff,
  submitWording,
} from "./types";
import { BlockedNotice } from "./blocked-notice";
import { SheetDocumentHead } from "./sheet-document-head";
import { SheetHeaderPanel } from "./sheet-header";
import { StaleSheet, isStale } from "./stale-sheet";
import type { CultureResult, MicroSheet, Susceptibility } from "./types";

/** One isolate as the screen holds it while it is being typed. */
interface DraftIsolate {
  /** Local only. The server has no identity for an isolate being added. */
  key: string;
  organismId: string;
  colonyCount: string;
  note: string;
  /** Antibiotic id → what was read. An absent key is a drug not tested. */
  cells: Record<string, { interpretation: Susceptibility; mic: string }>;
}

const CONTROL = `${CONTROL_BASE} ${controlBorder(false)}`;

/**
 * The susceptibility chip, selected, by what was read.
 *
 * The same token pairs `StatusBadge` uses for these three tones, spelled
 * here rather than imported, because this is a **control** and not a badge:
 * it needs an unselected state, a hover and a focus ring, none of which a
 * badge has. If a third caller ever wants tinted segments, the tone belongs
 * in `SegmentedControl` instead of in a third copy of this map.
 */
const CELL_SELECTED: Record<Susceptibility, string> = {
  SUSCEPTIBLE: "bg-status-verified-bg text-status-verified-fg",
  INTERMEDIATE: "bg-status-verification-bg text-status-verification-fg",
  RESISTANT: "bg-status-rejected-bg text-status-rejected-fg",
};

/**
 * Microbiology result entry — docs/PHASES.md Phase 11.3, docs/DESIGN.md §33.
 *
 * ## Why this is not the parameter grid
 *
 * A culture does not report values against parameters. It reports whether
 * anything grew, and where something did, one block per isolated organism
 * with a panel of antibiotics under it. §33's promise — that the finding,
 * its units and its interpretation are all visible — is kept here by the
 * S/I/R letter and its word appearing together on every cell, because
 * status is never carried by a glyph alone (§6).
 *
 * ## An untested drug is left out
 *
 * A cell with no interpretation is not sent, and the server stores no row
 * for it. "Not tested" is a real statement and a different one from
 * "resistant"; filling the grid with a fourth value would lose that. It is
 * the first segment of the control rather than an absent one, so clearing a
 * mistaken reading is as easy as making it.
 *
 * ## Nothing is decided here
 *
 * The sheet posts whole and the screen re-renders from the response. The
 * server rebuilds the grid inside one transaction, so what comes back is
 * what a report would print — not what this screen predicted.
 */
export function MicroEntry({
  sheet,
  amending,
  onSaved,
  onSubmitted,
  onReleased,
  onCancelAmend,
}: {
  sheet: MicroSheet;
  /** Correcting a verified culture rather than reporting a new one. */
  amending: boolean;
  onSaved: (sheet: MicroSheet) => void;
  /**
   * A submission landed — the page offers the next job in the worklist.
   *
   * Fired from the server's answer, on the submit path only. Neither a
   * saved draft nor an amendment finishes a job in the queue, so neither
   * offers a next.
   */
  onSubmitted?: () => void;
  /** The case's report was released from this sheet. */
  onReleased: () => void;
  onCancelAmend: () => void;
}) {
  const toast = useToast();

  const [cultureResult, setCultureResult] = useState<CultureResult | "">(
    sheet.result?.cultureResult ?? "",
  );
  const [colonyCount, setColonyCount] = useState(sheet.result?.colonyCount ?? "");
  const [note, setNote] = useState(sheet.result?.note ?? "");
  const [isolates, setIsolates] = useState<DraftIsolate[]>(() => seedIsolates(sheet));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<"save" | "submit" | "amend" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState<string | null>(null);

  /** Whether this laboratory signs off separately — see `submitWording`. */
  const wording = submitWording(sheet);

  /**
   * An amendment re-opens a verified culture for correction, which entry
   * rules alone would refuse — a stated finding is never edited in place.
   * What makes it legitimate is the reason travelling with it.
   */
  const editable =
    amending || (sheet.enterable && (sheet.result === null || sheet.result.status === "DRAFT"));
  const grew = cultureResult === "GROWTH" || cultureResult === "MIXED_GROWTH";

  function payload() {
    return {
      cultureResult: cultureResult === "" ? null : cultureResult,
      colonyCount: colonyCount.trim() === "" ? null : colonyCount.trim(),
      note: note.trim() === "" ? null : note.trim(),
      isolates: isolates
        .filter((isolate) => isolate.organismId !== "")
        .map((isolate, index) => ({
          organismId: isolate.organismId,
          colonyCount: isolate.colonyCount.trim() === "" ? null : isolate.colonyCount.trim(),
          note: isolate.note.trim() === "" ? null : isolate.note.trim(),
          displayOrder: index,
          susceptibilities: Object.entries(isolate.cells).map(([antibioticId, cell]) => ({
            antibioticId,
            interpretation: cell.interpretation,
            mic: cell.mic.trim() === "" ? null : cell.mic.trim(),
          })),
        })),
    };
  }

  async function send(action: "save" | "submit" | "amend"): Promise<boolean> {
    setBusy(action);
    setError(null);
    setStale(null);

    const path = action === "save" ? "" : `/${action}`;

    try {
      const saved = await apiData<MicroSheet>(
        `/api/v1/order-items/${sheet.orderItem.id}/micro-result${path}`,
        {
          method: "POST",
          body: {
            ...payload(),
            expectedRevision: sheet.revision,
            ...(action === "amend" ? { reason: reason.trim() } : {}),
          },
        },
      );

      onSaved(saved);
      setIsolates(seedIsolates(saved));
      if (action === "submit") onSubmitted?.();
      if (action === "amend") {
        setReason("");
        onCancelAmend();
      }
      // From the response, never from the intent: the culture the server
      // rebuilt is the one a report would print (docs/DESIGN.md §46).
      toast.success(
        action === "save"
          ? "Draft saved"
          : action === "submit"
            ? wording.submitted
            : wording.amended,
        sheet.orderItem.test?.name,
      );
      return true;
    } catch (caught) {
      if (caught instanceof ApiError && isStale(caught)) {
        setStale(caught.message);
        return false;
      }
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Could not save this culture. Check the connection and try again.",
      );
      return false;
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <SheetHeaderPanel
        sheet={sheet}
        entry={
          editable && !amending
            ? {
                busy,
                canSubmit: cultureResult !== "",
                // As the server has it: growth names what grew. Mixed growth may not.
                complete:
                  cultureResult !== "" &&
                  (cultureResult !== "GROWTH" ||
                    isolates.some((isolate) => isolate.organismId !== "")),
                changed:
                  cultureResult !== (sheet.result?.cultureResult ?? "") ||
                  colonyCount.trim() !== (sheet.result?.colonyCount ?? "") ||
                  note.trim() !== (sheet.result?.note ?? "") ||
                  JSON.stringify(isolates) !== JSON.stringify(seedIsolates(sheet)),
                onSend: send,
              }
            : null
        }
        signed={amending || sheet.result === null ? null : signedOff([sheet.result])}
        onReleased={onReleased}
      >
        {error ? <Alert tone="error">{error}</Alert> : null}
        {stale ? (
          <StaleSheet<MicroSheet>
            reason={stale}
            path={`/api/v1/order-items/${sheet.orderItem.id}/micro-result`}
            onTheirs={(latest) => {
              onSaved(latest);
              setCultureResult(latest.result?.cultureResult ?? "");
              setColonyCount(latest.result?.colonyCount ?? "");
              setNote(latest.result?.note ?? "");
              setIsolates(seedIsolates(latest));
              setStale(null);
            }}
            onMine={(latest) => {
              onSaved(latest);
              setStale(null);
            }}
          />
        ) : null}
      </SheetHeaderPanel>

      <section className="flex flex-col gap-lg">
        {/* The test, its status and its method — said once, by the component
            all three disciplines share. Flush rather than inset: there is no
            single table here for it to sit on. */}
        <SheetDocumentHead sheet={sheet} status={sheet.result?.status ?? null} inset={false} />

        <BlockedNotice sheet={sheet} />

        <Surface level="outline" padding="md" className="grid gap-lg tablet:grid-cols-3">
          <label className="flex flex-col gap-xs">
            <span className="text-label text-ink">Culture</span>
            {editable ? (
              <Select
                value={cultureResult}
                onChange={(event) => setCultureResult(event.target.value as CultureResult | "")}
                className={CONTROL}
              >
                <option value="">Not read yet</option>
                {CULTURE_RESULTS.map((value) => (
                  <option key={value} value={value}>
                    {CULTURE_LABEL[value]}
                  </option>
                ))}
              </Select>
            ) : (
              <span className="text-body text-ink">
                {cultureResult === "" ? "Not read yet" : CULTURE_LABEL[cultureResult]}
              </span>
            )}
          </label>

          <label className="flex flex-col gap-xs">
            <span className="text-label text-ink">Colony count</span>
            {editable ? (
              <input
                value={colonyCount}
                onChange={(event) => setColonyCount(event.target.value)}
                placeholder="10^5 CFU/mL"
                className={CONTROL}
              />
            ) : (
              <span className="text-body text-ink">{colonyCount || "—"}</span>
            )}
          </label>

          <div className="tablet:col-span-3">
            {editable ? (
              <TextAreaField
                label="Comment"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={2}
              />
            ) : (
              <div className="flex flex-col gap-xs">
                <span className="text-label text-ink">Comment</span>
                <span className="text-body whitespace-pre-wrap text-ink">{note || "—"}</span>
              </div>
            )}
          </div>
        </Surface>

        {/* No growth means there is nothing to isolate, and the server refuses
            a culture that says both. The block disappears rather than sitting
            there empty and contradicting the line above it. */}
        {grew || isolates.length > 0 ? (
          <div className="flex flex-col gap-lg">
            <div className="flex items-center justify-between gap-md">
              <h2 className="text-section-title text-ink">Isolates</h2>
              {editable ? (
                <Button
                  type="button"
                  onClick={() =>
                    setIsolates((current) => [
                      ...current,
                      {
                        key: `new-${String(current.length)}-${String(Date.now())}`,
                        organismId: "",
                        colonyCount: "",
                        note: "",
                        cells: {},
                      },
                    ])
                  }
                >
                  Add an isolate
                </Button>
              ) : null}
            </div>

            {isolates.map((isolate, index) => (
              <IsolateCard
                key={isolate.key}
                sheet={sheet}
                isolate={isolate}
                editable={editable}
                // Excluding the organisms already on the sheet: the same one
                // twice is a keying slip, and the server refuses it.
                taken={isolates.filter((_, other) => other !== index).map((row) => row.organismId)}
                onChange={(next) =>
                  setIsolates((current) =>
                    current.map((row, other) => (other === index ? next : row)),
                  )
                }
                onRemove={() =>
                  setIsolates((current) => current.filter((_, other) => other !== index))
                }
              />
            ))}

            {isolates.length === 0 ? (
              <Surface level="outline" padding="md">
                <p className="text-small text-ink-secondary">
                  A culture reported as growth has to name what grew. Add the isolate, or record it
                  as mixed growth if nothing could be isolated.
                </p>
              </Surface>
            ) : null}
          </div>
        ) : null}

        {amending ? (
          <div className="flex flex-col gap-md rounded-xl border border-error bg-error-soft p-xl">
            {/* The amendment stays on the sheet rather than moving into a
                drawer, because a culture is written **whole**: the values it
                would collect are the entire grid above (docs/DATABASE.md
                §25.1). Only the reason is new, so only the reason is here. */}
            <TextAreaField
              label="Reason for the amendment"
              required
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              hint={
                sheet.requiresVerification
                  ? "The corrected culture becomes a new version carrying this reason. The previous one is kept exactly as it read, and the correction has to be verified again."
                  : "The corrected culture becomes a new version carrying this reason. The previous one is kept exactly as it read, and the correction is signed off in your name as you submit it."
              }
            />

            <div className="flex justify-end gap-sm">
              <Button type="button" onClick={onCancelAmend}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                loading={busy === "amend"}
                loadingLabel="Amending…"
                disabled={busy !== null || reason.trim() === "" || cultureResult === ""}
                onClick={() => void send("amend")}
              >
                Amend culture
              </Button>
            </div>
          </div>
        ) : null}
      </section>
    </>
  );
}

/** One organism and the panel it was tested against. */
function IsolateCard({
  sheet,
  isolate,
  editable,
  taken,
  onChange,
  onRemove,
}: {
  sheet: MicroSheet;
  isolate: DraftIsolate;
  editable: boolean;
  taken: readonly string[];
  onChange: (isolate: DraftIsolate) => void;
  onRemove: () => void;
}) {
  const organism = sheet.organisms.find((row) => row.id === isolate.organismId);

  return (
    <Surface level="outline" padding="md" className="flex flex-col gap-md">
      <div className="grid gap-md tablet:grid-cols-3">
        <label className="flex flex-col gap-xs">
          <span className="text-label text-ink">Organism</span>
          {editable ? (
            <Select
              value={isolate.organismId}
              onChange={(event) => onChange({ ...isolate, organismId: event.target.value })}
              className={CONTROL}
            >
              <option value="">Choose an organism…</option>
              {sheet.organisms
                .filter((row) => row.id === isolate.organismId || !taken.includes(row.id))
                .map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
            </Select>
          ) : (
            <span className="text-body text-ink italic">{organism?.name ?? "—"}</span>
          )}
        </label>

        <label className="flex flex-col gap-xs">
          <span className="text-label text-ink">Colony count</span>
          {editable ? (
            <input
              value={isolate.colonyCount}
              onChange={(event) => onChange({ ...isolate, colonyCount: event.target.value })}
              className={CONTROL}
            />
          ) : (
            <span className="text-body text-ink">{isolate.colonyCount || "—"}</span>
          )}
        </label>

        <label className="flex flex-col gap-xs">
          <span className="text-label text-ink">Note</span>
          {editable ? (
            <input
              value={isolate.note}
              onChange={(event) => onChange({ ...isolate, note: event.target.value })}
              className={CONTROL}
            />
          ) : (
            <span className="text-body text-ink">{isolate.note || "—"}</span>
          )}
        </label>
      </div>

      {/* The widest grid in the product, and it always scrolls inside its own
          container with the drug name frozen: an S against a row whose
          antibiotic has scrolled out of sight is a reading nobody can use
          (docs/UI_IMPLEMENTATION_PLAN.md §H.1). */}
      <div className="isolate overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full border-collapse text-body">
          <caption className="sr-only-label">
            Susceptibilities for {organism?.name ?? "this isolate"}
          </caption>
          <thead>
            <tr className="text-left">
              <th
                scope="col"
                className="sticky left-0 z-(--z-table-header) border-b border-border bg-table-header px-lg py-sm text-caption font-semibold whitespace-nowrap text-ink-secondary"
              >
                Antibiotic
              </th>
              <th
                scope="col"
                className="border-b border-border bg-table-header px-lg py-sm text-caption font-semibold whitespace-nowrap text-ink-secondary"
              >
                Result
              </th>
              <th
                scope="col"
                className="border-b border-border bg-table-header px-lg py-sm text-caption font-semibold whitespace-nowrap text-ink-secondary"
              >
                MIC
              </th>
            </tr>
          </thead>
          <tbody>
            {sheet.antibiotics.map((antibiotic) => {
              const cell = isolate.cells[antibiotic.id];

              return (
                <tr key={antibiotic.id} className="border-b border-border last:border-b-0">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 border-r border-border bg-surface px-lg py-sm text-left font-normal"
                  >
                    <span className="text-body whitespace-nowrap text-ink">{antibiotic.name}</span>
                    {antibiotic.antibioticClass ? (
                      <span className="block text-caption text-ink-muted">
                        {antibiotic.antibioticClass}
                      </span>
                    ) : null}
                  </th>

                  <td className="px-lg py-sm">
                    {editable ? (
                      <SusceptibilityControl
                        label={`${antibiotic.name} susceptibility`}
                        value={cell?.interpretation ?? ""}
                        onChange={(next) => {
                          const cells = { ...isolate.cells };
                          // Not tested is the absence of a row, not a value.
                          if (next === "") delete cells[antibiotic.id];
                          else
                            cells[antibiotic.id] = { interpretation: next, mic: cell?.mic ?? "" };
                          onChange({ ...isolate, cells });
                        }}
                      />
                    ) : cell ? (
                      <StatusBadge tone={SUSCEPTIBILITY_TONE[cell.interpretation]}>
                        {SUSCEPTIBILITY_LETTER[cell.interpretation]} —{" "}
                        {SUSCEPTIBILITY_LABEL[cell.interpretation]}
                      </StatusBadge>
                    ) : (
                      <span className="text-caption text-ink-muted">Not tested</span>
                    )}
                  </td>

                  <td className="px-lg py-sm">
                    {editable ? (
                      <input
                        aria-label={`${antibiotic.name} MIC`}
                        value={cell?.mic ?? ""}
                        disabled={!cell}
                        placeholder="≤0.5"
                        onChange={(event) => {
                          if (!cell) return;
                          onChange({
                            ...isolate,
                            cells: {
                              ...isolate.cells,
                              [antibiotic.id]: { ...cell, mic: event.target.value },
                            },
                          });
                        }}
                        className={`${CONTROL} w-30`}
                      />
                    ) : (
                      <span className="text-body text-ink-secondary">{cell?.mic ?? "—"}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {editable ? (
        <div className="flex justify-end">
          <Button type="button" variant="ghost" onClick={onRemove}>
            Remove this isolate
          </Button>
        </div>
      ) : null}
    </Surface>
  );
}

/**
 * S, I, R — or nothing at all — as one control.
 *
 * A `<select>` hid four options behind a click, on a grid where a
 * technician reads twenty drugs off a plate in one pass; this is one
 * gesture per drug. It is a **radio group**, not a row of buttons, so it
 * carries arrow-key movement, one tab stop and the right announcement, and
 * the group's accessible name is the antibiotic — which is what the reading
 * is about.
 *
 * The letter is tinted and the **word is rendered beside it**, because a
 * bare `S` is a glyph and §6 does not allow a glyph to carry the meaning on
 * its own.
 *
 * It is not `SegmentedControl`: that primitive's selected chip is a neutral
 * raised tile, and these three readings have to be told apart at a glance
 * across a long column. The structure is deliberately the same, so merging
 * the two later is a tone prop rather than a rewrite.
 */
function SusceptibilityControl({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Susceptibility | "";
  onChange: (value: Susceptibility | "") => void;
}) {
  const name = useId();

  const segments: readonly { value: Susceptibility | ""; letter: string; title: string }[] = [
    { value: "", letter: "—", title: "Not tested" },
    ...SUSCEPTIBILITIES.map((interpretation) => ({
      value: interpretation,
      letter: SUSCEPTIBILITY_LETTER[interpretation],
      title: SUSCEPTIBILITY_LABEL[interpretation],
    })),
  ];

  return (
    <span className="flex flex-wrap items-center gap-sm">
      <span
        role="radiogroup"
        aria-label={label}
        className="inline-flex items-center gap-xs rounded-md border border-border bg-surface-subtle p-xs"
      >
        {segments.map((segment) => {
          const id = `${name}-${segment.value || "none"}`;
          const selected = segment.value === value;

          return (
            <label
              key={segment.value}
              htmlFor={id}
              className={
                "flex w-8 cursor-pointer items-center justify-center rounded-sm py-xs text-small font-semibold transition-colors duration-fast " +
                // The hidden radio's focus ring is invisible; it has to be
                // drawn on the chip (docs/DESIGN.md §57).
                "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary " +
                (selected
                  ? segment.value === ""
                    ? "bg-surface text-ink shadow-subtle"
                    : CELL_SELECTED[segment.value]
                  : "text-ink-secondary hover:text-ink")
              }
            >
              <input
                id={id}
                type="radio"
                name={name}
                value={segment.value}
                checked={selected}
                onChange={() => onChange(segment.value)}
                // Visually hidden rather than `display: none`, which would
                // take it out of the tab order and the radio group entirely.
                className="sr-only-label"
              />
              {/* The letter is decorative here: the radio's accessible name
                  is the word below, so a screen reader says "Resistant"
                  rather than "R". */}
              <span aria-hidden="true">{segment.letter}</span>
              <span className="sr-only-label">{segment.title}</span>
            </label>
          );
        })}
      </span>

      <span className="text-caption whitespace-nowrap text-ink-secondary">
        {value === "" ? "Not tested" : SUSCEPTIBILITY_LABEL[value]}
      </span>
    </span>
  );
}

/** What is stored, as the screen holds it while it is being edited. */
function seedIsolates(sheet: MicroSheet): DraftIsolate[] {
  return (sheet.result?.isolates ?? []).map((isolate) => ({
    key: isolate.id,
    organismId: isolate.organismId,
    colonyCount: isolate.colonyCount ?? "",
    note: isolate.note ?? "",
    cells: Object.fromEntries(
      isolate.susceptibilities.map((cell) => [
        cell.antibioticId,
        { interpretation: cell.interpretation, mic: cell.mic ?? "" },
      ]),
    ),
  }));
}
