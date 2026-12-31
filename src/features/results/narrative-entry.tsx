"use client";

import { useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CONTROL_BASE, TextAreaField, controlBorder } from "@/components/ui/field";
import { Surface } from "@/components/ui/surface";
import { Select } from "@/components/ui/select";
import { BlockedNotice } from "./blocked-notice";
import { SheetDocumentHead } from "./sheet-document-head";
import { SheetHeaderPanel } from "./sheet-header";
import { StaleSheet, isStale } from "./stale-sheet";
import { NARRATIVE_SECTIONS, signedOff, submitWording } from "./types";
import type { NarrativeSection, NarrativeSheet } from "./types";

type Sections = Record<NarrativeSection, string>;

/**
 * Prose, at a measure somebody can read — docs/DESIGN.md §9.
 *
 * 15px at 1.7 line height, capped at 72 characters. This is the one screen
 * in the application where reading beats density: a pathologist writes and
 * re-reads a diagnosis here, and a line that runs the width of a 27-inch
 * monitor loses the reader on the way back to the left margin.
 *
 * The cap is on the control as well as on the reading view, so the text
 * does not reflow when it stops being editable.
 */
const PROSE = "text-prose max-w-(--measure-prose)";

/**
 * Narrative result entry — docs/PHASES.md Phase 11.4, docs/DESIGN.md §33.
 *
 * ## Four plain textareas, deliberately
 *
 * No rich-text editor. The phase stores these as plain text with explicit
 * paragraph breaks because a released report has to render identically
 * years later, and an editor's markup is not a stable format to promise
 * that against — so offering formatting here would be offering something
 * the report cannot keep.
 *
 * ## The template is copied once, then it is yours
 *
 * Applying one fills the sections and forgets where the text came from.
 * Editing the template afterwards changes nothing here, which is the whole
 * point: a released report must not re-word itself because somebody tidied
 * a template in 2029.
 *
 * ## The impression is the one required section
 *
 * It is the diagnosis. The server refuses a submission without one, and so
 * does a CHECK constraint; the button is disabled to say so before the
 * round trip rather than instead of it.
 */
export function NarrativeEntry({
  sheet,
  amending,
  onSaved,
  onSubmitted,
  onReleased,
  onCancelAmend,
}: {
  sheet: NarrativeSheet;
  /** Correcting a verified report rather than writing a new one. */
  amending: boolean;
  onSaved: (sheet: NarrativeSheet) => void;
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
  const { can } = useAuth();
  const toast = useToast();

  const [sections, setSections] = useState<Sections>(() => seedSections(sheet));
  const [templateId, setTemplateId] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<"save" | "submit" | "template" | "amend" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState<string | null>(null);

  /** Whether this laboratory signs off separately — see `submitWording`. */
  const wording = submitWording(sheet);

  /**
   * An amendment re-opens a verified report, which entry rules alone would
   * refuse. What makes it legitimate is the reason travelling with it.
   */
  const editable =
    amending || (sheet.enterable && (sheet.result === null || sheet.result.status === "DRAFT"));
  const hasImpression = sections.impression.trim() !== "";

  function payload() {
    return Object.fromEntries(
      NARRATIVE_SECTIONS.map((section) => [
        section.key,
        sections[section.key].trim() === "" ? null : sections[section.key],
      ]),
    );
  }

  async function send(action: "save" | "submit" | "amend"): Promise<boolean> {
    setBusy(action);
    setError(null);
    setStale(null);

    const path = action === "save" ? "" : `/${action}`;

    try {
      const saved = await apiData<NarrativeSheet>(
        `/api/v1/order-items/${sheet.orderItem.id}/narrative-result${path}`,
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
      setSections(seedSections(saved));
      if (action === "submit") onSubmitted?.();
      if (action === "amend") {
        setReason("");
        onCancelAmend();
      }
      // Only once the server has stored it (docs/DESIGN.md §46).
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
          : "Could not save this report. Check the connection and try again.",
      );
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function applyTemplate() {
    if (templateId === "") return;

    setBusy("template");
    setError(null);

    try {
      const saved = await apiData<NarrativeSheet>(
        `/api/v1/order-items/${sheet.orderItem.id}/narrative-result/apply-template`,
        { method: "POST", body: { narrativeTemplateId: templateId } },
      );

      onSaved(saved);
      setSections(seedSections(saved));
      setTemplateId("");
      toast.success("Template applied — the text is yours to edit");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not apply that template.");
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
                canSubmit: hasImpression,
                complete: hasImpression,
                changed: NARRATIVE_SECTIONS.some(
                  ({ key }) => sections[key].trim() !== seedSections(sheet)[key].trim(),
                ),
                onSend: send,
              }
            : null
        }
        signed={amending || sheet.result === null ? null : signedOff([sheet.result])}
        onReleased={onReleased}
      >
        {editable && !amending && !hasImpression && can("result:submit") ? (
          <p className="text-small text-ink-secondary tablet:text-right">
            The impression is the diagnosis, and a report cannot be submitted without one.
          </p>
        ) : null}
        {error ? <Alert tone="error">{error}</Alert> : null}
        {stale ? (
          <StaleSheet<NarrativeSheet>
            reason={stale}
            path={`/api/v1/order-items/${sheet.orderItem.id}/narrative-result`}
            onTheirs={(latest) => {
              onSaved(latest);
              setSections(seedSections(latest));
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

        {/* Applying a template overwrites what it has text for and leaves the
            rest alone, so the warning is about overwriting rather than losing
            everything. */}
        {editable && sheet.templates.length > 0 && can("result:enter") ? (
          <Surface className="flex flex-wrap items-end gap-md px-lg py-md">
            <label className="flex min-w-65 flex-1 flex-col gap-xs">
              <span className="text-label text-ink">Start from a template</span>
              <Select
                value={templateId}
                onChange={(event) => setTemplateId(event.target.value)}
                className={`${CONTROL_BASE} ${controlBorder(false)}`}
              >
                <option value="">Choose a template…</option>
                {sheet.templates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name}
                  </option>
                ))}
              </Select>
            </label>

            <Button
              type="button"
              loading={busy === "template"}
              loadingLabel="Applying…"
              disabled={busy !== null || templateId === ""}
              onClick={() => void applyTemplate()}
            >
              Apply
            </Button>

            <p className="w-full text-caption text-ink-muted">
              The template&rsquo;s text is copied in and becomes yours to edit. Sections it says
              nothing about are left as they are.
            </p>
          </Surface>
        ) : null}

        <div className="flex flex-col gap-xl">
          {NARRATIVE_SECTIONS.map((section) => (
            <div key={section.key} className="flex flex-col gap-xs">
              {editable ? (
                <TextAreaField
                  label={section.label}
                  required={section.required}
                  value={sections[section.key]}
                  onChange={(event) =>
                    setSections((current) => ({ ...current, [section.key]: event.target.value }))
                  }
                  rows={section.key === "microscopy" ? 10 : 5}
                  className={PROSE}
                />
              ) : (
                <>
                  <span className="text-label text-ink">{section.label}</span>
                  {/* `whitespace-pre-wrap` is the whole rendering contract: the
                      paragraph breaks somebody typed are the paragraph breaks
                      the report prints. */}
                  <p
                    className={`rounded-md border border-border bg-surface px-md py-sm whitespace-pre-wrap text-ink ${PROSE}`}
                  >
                    {sections[section.key] || "—"}
                  </p>
                </>
              )}
            </div>
          ))}
        </div>

        {amending ? (
          <div className="flex flex-col gap-md rounded-xl border border-error bg-error-soft p-xl">
            {/* Still on the sheet rather than in a drawer: a narrative report
                is written **whole**, so the values an amendment collects are
                the four sections above. Only the reason is new. */}
            <TextAreaField
              label="Reason for the amendment"
              required
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              hint={
                sheet.requiresVerification
                  ? "The corrected report becomes a new version carrying this reason. The previous one is kept exactly as it read, and the correction has to be verified again."
                  : "The corrected report becomes a new version carrying this reason. The previous one is kept exactly as it read, and the correction is signed off in your name as you submit it."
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
                disabled={busy !== null || reason.trim() === "" || !hasImpression}
                onClick={() => void send("amend")}
              >
                Amend report
              </Button>
            </div>
          </div>
        ) : null}
      </section>
    </>
  );
}

function seedSections(sheet: NarrativeSheet): Sections {
  return {
    grossDescription: sheet.result?.grossDescription ?? "",
    microscopy: sheet.result?.microscopy ?? "",
    impression: sheet.result?.impression ?? "",
    note: sheet.result?.note ?? "",
  };
}
