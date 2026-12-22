"use client";

import Link from "next/link";
import { ClipboardList, PanelRightClose, PanelRightOpen, TestTube, UserRound } from "lucide-react";
import type { ReactNode } from "react";

import { formatAge, formatDate, formatDateTime } from "@/lib/format";
import { IconButton } from "@/components/ui/icon-button";
import { createPortal, useRightPanel } from "@/components/shell/right-panel";
import { StatusBadge } from "@/components/status-badge";
import { genderLabel, patientName } from "@/features/patients/types";
import { SAMPLE_LABEL, SAMPLE_TONE } from "@/features/samples/types";
import { useSheetContextCollapsed } from "./context-preference";
import type { SheetHeader } from "./types";

/**
 * The context sidebar beside a result sheet — who this is, what was
 * registered, and which tube it came out of.
 * docs/UI_IMPLEMENTATION_PLAN.md §Z.
 *
 * ## Why a sidebar, and why a collapsible one
 *
 * A technologist filling in a sheet needs the facts the values are read
 * against — age and sex above all, because the reference range in the next
 * column was resolved from them — *at the same time* as the values, not
 * after scrolling past them. So it is the shell's right sidebar
 * (`components/shell/right-panel.tsx`), the same slot the bill screen's
 * rail lives in and the one asked for here on 2026-12-22: pinned beside
 * `main`, full height, scrolling on its own, and claimed only by the
 * screens that have one.
 *
 * It minimises to a 56px strip, and three properties come with that:
 *
 * - **Minimised is not gone.** The strip keeps one labelled control per
 *   section, so a minimised rail still says what it holds.
 * - **It is remembered per browser**, and it starts open on a desktop and
 *   minimised below one — `context-preference.ts` carries that argument.
 * - **It draws no card.** The outlet supplies the left border and the
 *   surface; a panel that drew its own rounded outline would look like a
 *   tile dropped into a sidebar.
 *
 * ## It is the identity surface now
 *
 * `SheetHeaderPanel` used to pin a strip of four facts — patient,
 * registration, test, specimen — to the top of the scrollport. That strip
 * was removed by explicit instruction once this sidebar carried the same
 * four (§Z.5), so the division is now:
 *
 * - **The header states who and what**, in the furniture it already has:
 *   the patient as its description, the registration as the middle crumb,
 *   the test as the `h1`. None of those scrolls away and none can be
 *   minimised.
 * - **This sidebar states everything about them** — the age and sex the
 *   range was resolved from, the date of birth behind them, who referred
 *   the patient, which tube and when it was drawn.
 *
 * The specimen is the one fact that lives only here, and that is a real
 * consequence of the removal: minimised, nothing on screen names the tube.
 * It is the right one of the four to put behind a control, because the
 * technologist is holding it.
 *
 * ## Every fact is real data or absent
 *
 * Nothing here fetches and nothing here composes a figure:
 *
 * - **Age is stated as at the draw date**, not as at today, because the
 *   range beside the value was resolved for the patient's age on that date
 *   (`ReferenceRangesService.resolveForParameters`). An age that drifted
 *   past the band it was interpreted against would be worse than no age.
 * - **An estimated date of birth is marked**, in both facts it feeds.
 *   `patients.dob_is_estimated` records that an age was *stated* rather
 *   than read off a document, and reference-range selection reads the date
 *   either way — so the reader is told which kind of date interpreted this
 *   result.
 * - **"Self" is a real answer** to who referred the patient; an em dash is
 *   not the same claim, and appears only where no visit was loaded.
 *
 * There is no "entered by" or "verified by" section. The sheet carries
 * those as user ids and nothing resolves them to names here; a panel of
 * UUIDs would be worse than none, and the printed attribution is resolved
 * server-side through `report_signatories`.
 */
export function SheetContext({
  sheet,
  referenceRanges = false,
}: {
  sheet: SheetHeader;
  /**
   * Whether this discipline interprets its values against reference ranges
   * — true for the quantitative sheet and false for the other two.
   *
   * A culture and a narrative are not read against a band, so stating the
   * date ranges were resolved for would be a fact about machinery those
   * screens do not use.
   */
  referenceRanges?: boolean;
}) {
  const host = useRightPanel();
  const [collapsed, toggle] = useSheetContextCollapsed();

  // Null until the outlet exists, which is one extra render on these three
  // routes and nothing at all on the other forty.
  if (host === null) return null;

  return createPortal(
    <SheetContextPanel
      sheet={sheet}
      referenceRanges={referenceRanges}
      collapsed={collapsed}
      onToggleCollapsed={toggle}
    />,
    host,
  );
}

/**
 * The sidebar itself, with no opinion about where it is mounted.
 *
 * Separate from `SheetContext` so these facts can be rendered and read in a
 * test without a shell around them: the portal and the remembered state are
 * the two things a test of what the rail *says* should not have to stand
 * up.
 */
export function SheetContextPanel({
  sheet,
  referenceRanges = false,
  collapsed,
  onToggleCollapsed,
}: {
  sheet: SheetHeader;
  referenceRanges?: boolean;
  collapsed: boolean;
  onToggleCollapsed: () => void;
}) {
  const { orderItem, sample } = sheet;
  const patient = orderItem.order.patient;
  const drawn = new Date(sheet.drawnAt);
  const doctor = orderItem.order.visit?.doctor ?? null;

  const sections: Section[] = [
    {
      id: "patient",
      label: "Patient",
      tone: "blue",
      icon: <UserRound aria-hidden="true" className="size-4" />,
      body: (
        <>
          <Fact label="Name">
            {patient ? (
              <Link href={`/patients/${patient.id}`} className="text-primary hover:underline">
                {patientName(patient)}
              </Link>
            ) : (
              "—"
            )}
          </Fact>

          <Fact label="Patient ID" mono>
            {patient?.patientCode ?? "—"}
          </Fact>

          {patient ? (
            <>
              {/* The pair the range was chosen from, on one line, in the
                  order a report prints them. */}
              <Fact
                label="Age / Sex"
                numeric
                note={
                  patient.dobIsEstimated ? "The age was stated, not read off a document." : null
                }
              >
                {formatAge(patient.dateOfBirth, drawn)} / {genderLabel(patient.gender)}
              </Fact>

              <Fact
                label={patient.dobIsEstimated ? "Date of birth (estimated)" : "Date of birth"}
                numeric
              >
                {formatDate(patient.dateOfBirth)}
              </Fact>

              <Fact label="Phone" numeric>
                {patient.phone ?? "—"}
              </Fact>

              {/* "Not known" rather than an em dash: an unrecorded blood
                  group is a gap in the record, and a laboratory reads that
                  differently from a field that does not apply. */}
              <Fact label="Blood group">{patient.bloodGroup ?? "Not known"}</Fact>
            </>
          ) : null}
        </>
      ),
    },
    {
      id: "registration",
      label: "Registration",
      tone: "violet",
      icon: <ClipboardList aria-hidden="true" className="size-4" />,
      body: (
        <>
          {/* The registration number as a fact rather than a link into the
              order screen — §V withdrew those from the operational path,
              and this is the number printed on the bill and spoken at the
              counter. */}
          <Fact label="Reg. no." mono>
            {orderItem.order.orderNumber}
          </Fact>

          <Fact label="Registered" numeric>
            {formatDateTime(orderItem.order.createdAt)}
          </Fact>

          <Fact label="Referred by">
            {doctor ? doctor.name : orderItem.order.visit === undefined ? "—" : "Self"}
          </Fact>

          {orderItem.order.priority === "ROUTINE" ? null : (
            <Fact label="Priority">
              <StatusBadge tone="verification" size="sm">
                {orderItem.order.priority}
              </StatusBadge>
            </Fact>
          )}
        </>
      ),
    },
    {
      id: "specimen",
      label: "Specimen",
      tone: "green",
      icon: <TestTube aria-hidden="true" className="size-4" />,
      body: (
        <>
          <Fact label="Barcode">
            {sample ? (
              <span className="flex flex-wrap items-center gap-sm">
                <Link
                  href={`/samples/${sample.id}`}
                  className="font-mono text-primary hover:underline"
                >
                  {sample.barcode}
                </Link>
                <StatusBadge tone={SAMPLE_TONE[sample.status]} size="sm">
                  {SAMPLE_LABEL[sample.status]}
                </StatusBadge>
              </span>
            ) : (
              // "Not recorded", never "not required": the sheet carries the
              // specimen, not the test's `requires_specimen`, and with
              // specimen tracking off (§V) a configured test routinely has
              // no tube.
              "No specimen recorded"
            )}
          </Fact>

          {sample ? (
            <Fact label="Collected" numeric>
              {formatDateTime(sample.collectedAt)}
            </Fact>
          ) : null}

          {referenceRanges ? (
            /* The note says which date this is, because "when the specimen
               was taken" about a specimen nobody drew is a claim this
               screen cannot support. */
            <Fact
              label="Reference ranges"
              numeric
              note={
                sample === null
                  ? "In force when the test was registered — no specimen is recorded."
                  : "In force when the specimen was taken."
              }
            >
              {formatDateTime(sheet.drawnAt)}
            </Fact>
          ) : null}
        </>
      ),
    },
  ];

  if (collapsed) {
    return (
      <aside
        aria-label="About this result"
        className="flex w-[56px] flex-none flex-col items-center gap-xs p-sm"
      >
        <IconButton
          label="Show details"
          aria-expanded={false}
          icon={<PanelRightOpen aria-hidden="true" className="size-4" />}
          onClick={onToggleCollapsed}
        />
        <span className="h-px w-full bg-border" />

        {/* One labelled control per section, so a minimised sidebar still
            says what it holds. None of them is a *different* destination —
            the open rail shows all three at once — so each simply opens it,
            and the label is what the tile is for. */}
        {sections.map((section) => (
          <button
            key={section.id}
            type="button"
            aria-label={`Show ${section.label.toLowerCase()} details`}
            title={section.label}
            onClick={onToggleCollapsed}
            className={
              "flex size-[36px] shrink-0 items-center justify-center rounded-md " +
              "transition-opacity duration-fast hover:opacity-80 " +
              TILE[section.tone]
            }
          >
            {section.icon}
          </button>
        ))}
      </aside>
    );
  }

  return (
    <aside aria-label="About this result" className="flex w-[300px] flex-none flex-col">
      <div className="flex items-center justify-between gap-sm border-b border-border py-sm pr-sm pl-lg">
        <h2 className="text-card-title text-ink">About this result</h2>
        <IconButton
          label="Minimise details"
          aria-expanded={true}
          icon={<PanelRightClose aria-hidden="true" className="size-4" />}
          onClick={onToggleCollapsed}
        />
      </div>

      {/* All three sections open, unlike the bill's rail of collapsible
          rows. Its rows hold lists somebody consults; these hold the half
          dozen facts the sheet beside them is read against, and a reader
          who has to click to see an age is a reader who will not look. */}
      <ul className="flex flex-col">
        {sections.map((section) => (
          <li key={section.id} className="border-b border-border last:border-b-0">
            <h3 className="flex items-center gap-sm px-lg pt-md pb-xs text-label text-ink-secondary">
              <span className="text-ink-muted">{section.icon}</span>
              {section.label}
            </h3>
            <div className="flex flex-col gap-sm px-lg pt-xs pb-md">{section.body}</div>
          </li>
        ))}
      </ul>
    </aside>
  );
}

/**
 * The tile palette, by name — the same tokens the bill's rail uses.
 *
 * Deliberately **not** the status palette: a status colour is a claim about
 * a record, and these only help the eye find a tile among three. Every tile
 * carries its name as an accessible label, so §6's rule — status is never
 * communicated by colour alone — is untouched.
 */
const TILE = {
  violet: "bg-tile-violet-bg text-tile-violet-fg",
  green: "bg-tile-green-bg text-tile-green-fg",
  blue: "bg-tile-blue-bg text-tile-blue-fg",
} as const;

interface Section {
  id: string;
  label: string;
  tone: keyof typeof TILE;
  icon: ReactNode;
  body: ReactNode;
}

/**
 * One labelled fact, with an optional sentence under it.
 *
 * The note sits **outside** the value's element rather than inside it:
 * `data-numeric` sets tabular figures, which give every digit the width of
 * a zero, and a sentence set in them reads as a table of letters.
 */
function Fact({
  label,
  mono,
  numeric,
  note,
  children,
}: {
  label: string;
  mono?: boolean;
  numeric?: boolean;
  note?: string | null;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-label text-ink-muted">{label}</span>
      <span
        data-numeric={numeric ? "" : undefined}
        className={`text-small text-ink ${mono ? "font-mono" : ""}`}
      >
        {children}
      </span>
      {note ? <span className="text-caption text-ink-muted">{note}</span> : null}
    </div>
  );
}
