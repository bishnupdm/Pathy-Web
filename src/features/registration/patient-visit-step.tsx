"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, RotateCcw, UserPlus } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { ageInYears, formatDateTime } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DescriptionList, Fact } from "@/components/ui/description-list";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { Statement } from "@/components/ui/statement";
import { Surface } from "@/components/ui/surface";
import { SearchInput } from "@/components/ui/search-input";
import { StatusBadge } from "@/components/status-badge";
import { PatientForm } from "@/features/patients/patient-form";
import { PatientIdentityCard } from "@/features/patients/patient-identity-card";
import { VISIT_LABEL, VISIT_TONE, genderLabel, patientName } from "@/features/patients/types";
import type { Patient, Visit } from "@/features/patients/types";
import { VisitFields, useVisitDraft } from "@/features/visits/visit-fields";
import { PreviousVisits } from "./previous-visits";

/**
 * Stage ① — the patient, and the visit their work belongs to.
 *
 * ## Why these were two steps and are now one
 *
 * They were steps ① and ②, and step ② was an empty state with one button that
 * opened a drawer with three fields in it. Finding a patient and opening their
 * attendance is **one thing a receptionist does**, not two: the second step
 * asked nothing the first could not have asked, and charged a tab switch, a
 * drawer open and a second submit for the privilege. The visit is now created
 * by continuing, which is the gesture that meant "I am done here" anyway.
 *
 * Merging the screens merges no entity. The requests are unchanged and still
 * strictly ordered — `POST /patients` (only for somebody new), then
 * `POST /visits`, each with the body its standalone screen sends, nothing
 * created ahead of its parent (§S.6.1, R-1).
 *
 * ## What is composed rather than rebuilt
 *
 * - `PatientForm`, unchanged: the same drawer, the same duplicate 409, the
 *   same `allowDuplicate` re-submission. **That decision is never
 *   reimplemented** — it is the one refusal in this product only a person at
 *   the desk can resolve (docs/PHASES.md §13).
 * - `useVisitDraft` / `VisitFields`, shared with `VisitForm`'s drawer, so the
 *   visit body is written in one place and the two callers cannot drift.
 * - `PatientIdentityCard`, the same identity block the patient profile uses.
 *
 * ## Search is a real combobox
 *
 * The rows were a `DataTable` with a `Choose` button per row, which a mouse
 * could use and a keyboard could only tab through. It is now the same
 * listbox the order builder's catalogue is: `↓` `↑` move the active row,
 * `Enter` selects it, `Esc` clears the box, focus never leaves the input, and
 * the active row is announced through `aria-activedescendant` rather than
 * merely coloured. A registration should be possible without the mouse.
 */
export function PatientVisitStep({
  patient,
  visit,
  pending,
  onChosen,
  onCleared,
  onVisitCreated,
  onContinue,
}: {
  patient: Patient | null;
  /** The visit this registration already opened, if it has. */
  visit: Visit | null;
  /**
   * A patient is named in the URL and their record has not arrived yet.
   *
   * The distinction matters: `patient` is null both before anybody has been
   * chosen and while the chosen one is being read, and those are completely
   * different screens. Without it, clicking a row flashed the search list
   * back up for the length of a request — and reloading a resumed
   * registration opened on the search box, as if the link had carried
   * nothing.
   */
  pending: boolean;
  onChosen: (patient: Patient) => void;
  onCleared: () => void;
  /** A visit was created; the workspace stores its id and moves on. */
  onVisitCreated: (visit: Visit) => void;
  /**
   * Open the next stage without writing anything — used when the visit
   * already exists. Absent when this caller has no next stage, which is what
   * keeps a role holding no `order:create` from being offered one.
   */
  onContinue?: () => void;
}) {
  const { can } = useAuth();

  const canCreateVisit = can("visit:create");
  const canSeeHistory = can("visit:read");
  const hasNext = onContinue !== undefined;

  /**
   * The visit being opened.
   *
   * Declared before the early return below, because hooks are not
   * conditional. `active` keeps the referrer read from firing while there is
   * no patient, or while a visit already exists.
   */
  const draft = useVisitDraft({
    active: patient !== null && visit === null && canCreateVisit,
  });

  /**
   * A different patient starts a fresh visit draft.
   *
   * Reconciled during render rather than in an effect, which would leave the
   * previous patient's branch and referrer on screen for a frame — the same
   * reasoning `PatientForm` re-seeds its fields with.
   */
  const [draftFor, setDraftFor] = useState<string | null>(patient?.id ?? null);
  if ((patient?.id ?? null) !== draftFor) {
    setDraftFor(patient?.id ?? null);
    draft.reset();
  }

  if (!patient) return pending ? <PatientArriving /> : <PatientSearch onChosen={onChosen} />;

  async function proceed() {
    if (!patient) return;

    // Already opened — continuing writes nothing. A resumed registration must
    // not be able to open a second visit by passing through this stage again.
    if (visit) {
      onContinue?.();
      return;
    }

    const created = await draft.create(patient.id);
    if (created) onVisitCreated(created);
  }

  return (
    <div className="flex flex-col gap-xxl">
      <section aria-labelledby="registration-patient-heading" className="flex flex-col gap-md">
        <div className="flex flex-wrap items-center justify-between gap-md">
          <h2 id="registration-patient-heading" className="text-section-title text-ink">
            Patient
          </h2>

          <div className="flex flex-wrap items-center gap-md">
            <Button
              type="button"
              size="sm"
              icon={<RotateCcw aria-hidden="true" className="size-4" />}
              onClick={onCleared}
            >
              Change patient
            </Button>
            <Link
              href={`/patients/${patient.id}`}
              className="text-small text-primary hover:underline"
            >
              View patient profile
            </Link>
          </div>
        </div>

        <PatientIdentityCard patient={patient} />

        {/* Needs `visit:read` as well as `patient:read` — the endpoint
            demands both — so it is asked for rather than discovered as a
            refusal. */}
        {canSeeHistory ? (
          <PreviousVisits patientId={patient.id} exclude={visit?.id ?? null} />
        ) : null}
      </section>

      <section aria-labelledby="registration-visit-heading" className="flex flex-col gap-md">
        <h2 id="registration-visit-heading" className="text-section-title text-ink">
          Visit
        </h2>

        {visit ? (
          <Surface level="band" padding="md">
            <DescriptionList>
              <Fact label="Visit" mono>
                {visit.visitNumber}
              </Fact>
              <Fact label="Status">
                <StatusBadge tone={VISIT_TONE[visit.status]} size="sm">
                  {VISIT_LABEL[visit.status]}
                </StatusBadge>
              </Fact>
              <Fact label="Opened" numeric>
                {formatDateTime(visit.visitDate)}
              </Fact>
              <Fact label="Branch">{visit.branch?.name ?? "—"}</Fact>
              <Fact label="Referring doctor">{visit.doctor?.name ?? "Walk-in"}</Fact>
            </DescriptionList>
          </Surface>
        ) : canCreateVisit ? (
          <>
            <p className="text-small text-ink-secondary">
              The visit is what the order and its invoice belong to. One visit covers everything
              ordered at this counter now, and it is opened when you continue.
            </p>

            {/* Two columns from `desktop` up: branch and referrer are one
                decision each, and stacking three full-width controls on a
                dense stage wastes the room the identity above it needs. */}
            <div className="grid grid-cols-1 gap-lg desktop:grid-cols-2">
              <VisitFields draft={draft} />
            </div>
          </>
        ) : (
          <Statement tone="pending" title="Somebody else opens the visit">
            Your role cannot open a visit, so the rest of this registration is taken from here by
            whoever can. The patient is registered either way.
          </Statement>
        )}
      </section>

      {draft.error ? <Alert tone="error">{draft.error}</Alert> : null}

      {/* The stage's one primary action, at the end of the reading order and
          nowhere else: steps ① to ③ each advance on their own submission, and
          this is this stage's. */}
      {visit && !hasNext ? (
        <Statement tone="completed" title={`Visit ${visit.visitNumber} is open`}>
          Ordering happens elsewhere for your role. Use{" "}
          <strong className="font-semibold">Start another registration</strong> above for the next
          person.
        </Statement>
      ) : visit || canCreateVisit ? (
        <div className="flex flex-wrap items-center gap-md">
          <Button
            type="button"
            variant="primary"
            size="lg"
            loading={draft.saving}
            loadingLabel="Opening the visit…"
            icon={hasNext ? <ArrowRight aria-hidden="true" className="size-4" /> : undefined}
            onClick={() => void proceed()}
          >
            {hasNext ? "Continue to Test Selection" : "Open the visit"}
          </Button>

          {visit ? null : (
            <p className="text-caption text-ink-muted">
              This opens the visit. Nothing is ordered or billed yet.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The stage's shape while the patient named in the URL is being read.
 *
 * The geometry of what is coming — an identity band, a history line, a visit
 * section — so nothing jumps when it arrives (docs/DESIGN.md §47), and
 * `SkeletonRegion` announces the wait to somebody who cannot see it.
 */
function PatientArriving() {
  return (
    <SkeletonRegion label="Reading the patient" className="flex flex-col gap-xxl">
      <div className="flex flex-col gap-md">
        <Skeleton className="h-4 w-[90px]" />
        <Surface level="band" className="flex flex-wrap gap-x-xxl gap-y-md px-xl py-lg">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="flex flex-col gap-xs">
              <Skeleton className="h-3 w-[70px]" />
              <Skeleton className="h-4 w-[120px]" />
            </div>
          ))}
        </Surface>
        <Skeleton className="h-3 w-[220px]" />
      </div>

      <div className="flex flex-col gap-md">
        <Skeleton className="h-4 w-[60px]" />
        <Skeleton className="h-10 w-full max-w-[420px]" />
      </div>
    </SkeletonRegion>
  );
}

/** How a patient's sex and age read on one line. */
function demographics(patient: Patient): string {
  const age = ageInYears(patient.dateOfBirth);
  if (age === null) return genderLabel(patient.gender);
  return `${genderLabel(patient.gender)} · ${patient.dobIsEstimated ? "≈" : ""}${String(age)}y`;
}

/**
 * Find the patient, or register them.
 *
 * Search-first, exactly as `/patients` is and for the same reason: a
 * duplicate patient is two clinical histories, so finding beats browsing and
 * registering is the secondary action (docs/DESIGN.md §28). One box covers
 * code, name, phone and email, because a receptionist has *something* the
 * patient said rather than a field name (`PatientsService.applySearch`).
 *
 * Four states, kept distinct: searching, unreadable **with a retry**, nothing
 * matched, and matched. A read that failed is not an empty laboratory, and
 * the only recovery for the first is to ask again.
 */
function PatientSearch({ onChosen }: { onChosen: (patient: Patient) => void }) {
  const { can } = useAuth();
  const [registering, setRegistering] = useState(false);
  /**
   * The row the keyboard is on, by **id** rather than by index: the rows are
   * replaced on every debounced keystroke, and an index would point at a
   * different person each time one arrived.
   */
  const [wanted, setWanted] = useState<string | null>(null);

  const searchRef = useRef<HTMLInputElement | null>(null);
  const baseId = useId();
  const listId = `${baseId}-patients`;
  const optionDomId = useCallback((id: string) => `${baseId}-patient-${id}`, [baseId]);

  const list = usePaginatedList<Patient>("patients");
  const rows = list.rows;
  const total = list.meta.total ?? rows.length;

  /**
   * The active option, resolved during render — no clamping and no reset
   * effect, so there is never a render in which the highlight sits on a row
   * that is not there.
   */
  const activeId =
    wanted !== null && rows.some((row) => row.id === wanted) ? wanted : (rows[0]?.id ?? null);

  useEffect(() => {
    if (activeId === null) return;
    const node = document.getElementById(optionDomId(activeId));
    // jsdom has no layout engine and does not implement `scrollIntoView`.
    if (node && typeof node.scrollIntoView === "function") {
      node.scrollIntoView({ block: "nearest" });
    }
  }, [activeId, optionDomId]);

  function move(delta: 1 | -1) {
    if (rows.length === 0) return;
    const at = rows.findIndex((row) => row.id === activeId);
    const next = (at + delta + rows.length) % rows.length;
    setWanted(rows[next]?.id ?? null);
  }

  function onSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      move(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      move(-1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = rows.find((row) => row.id === activeId);
      if (target) onChosen(target);
    } else if (event.key === "Escape" && list.search !== "") {
      // Only when there is something to clear, so this never swallows the
      // key from whatever opened the screen.
      event.preventDefault();
      list.setSearch("");
    }
  }

  const listOpen = list.error === null && rows.length > 0;

  return (
    <div className="flex flex-col gap-lg">
      <div className="flex flex-wrap items-end justify-between gap-md">
        <div className="min-w-[280px] flex-1">
          {/* A heading rather than a `<label>`: `SearchInput` generates the
              input's id and carries its own visually-hidden label, so a
              second `htmlFor` here would point at nothing. */}
          <p className="mb-xs text-label text-ink">Find the patient</p>
          <SearchInput
            ref={searchRef}
            label="Find the patient"
            placeholder="Patient ID, name, phone or email…"
            autoFocus
            value={list.search}
            onChange={(event) => list.setSearch(event.target.value)}
            onClear={() => {
              list.setSearch("");
              searchRef.current?.focus();
            }}
            onKeyDown={onSearchKeyDown}
            // The combobox half of the listbox below — this is what makes the
            // active row announced rather than only highlighted.
            role="combobox"
            aria-expanded={listOpen}
            aria-controls={listOpen ? listId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={
              listOpen && activeId !== null ? optionDomId(activeId) : undefined
            }
            className="max-w-none"
          />
        </div>

        {can("patient:create") ? (
          <Button
            type="button"
            variant="primary"
            icon={<UserPlus aria-hidden="true" className="size-4" />}
            onClick={() => setRegistering(true)}
          >
            Register New Patient
          </Button>
        ) : null}
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-x-md gap-y-xs">
        {/* Announced as well as drawn: somebody typing a search gets the
            count rather than silence. */}
        <p className="text-caption text-ink-muted" role="status" aria-live="polite">
          {list.loading
            ? "Searching patients…"
            : list.error !== null
              ? "The patient list could not be read."
              : list.search === ""
                ? "Search by patient ID, name, phone or email."
                : total === 0
                  ? "Nobody matches that."
                  : total > rows.length
                    ? `Showing the first ${String(rows.length)} of ${String(total)} matches — narrow the search to reach the rest.`
                    : total === 1
                      ? "1 match"
                      : `${String(total)} matches`}
        </p>

        <p className="text-caption text-ink-muted">
          <kbd className="rounded-sm border border-border bg-surface-subtle px-xs">↑</kbd>{" "}
          <kbd className="rounded-sm border border-border bg-surface-subtle px-xs">↓</kbd> move ·{" "}
          <kbd className="rounded-sm border border-border bg-surface-subtle px-xs">Enter</kbd>{" "}
          selects ·{" "}
          <kbd className="rounded-sm border border-border bg-surface-subtle px-xs">Esc</kbd> clears
        </p>
      </div>

      {list.error !== null ? (
        /* A read that failed, said as one — with the only recovery that
           helps, rather than leaving somebody to retype a search that was
           never going to answer. */
        <Alert tone="error" title="The patient list could not be read">
          <p>{list.error}</p>
          <Button
            type="button"
            size="sm"
            className="mt-sm"
            icon={<RotateCcw aria-hidden="true" className="size-4" />}
            onClick={list.reload}
          >
            Try again
          </Button>
        </Alert>
      ) : list.loading ? (
        <SkeletonRegion
          label="Searching patients"
          className="overflow-hidden rounded-xl border border-border bg-surface"
        >
          {Array.from({ length: 5 }, (_, index) => (
            <div
              key={index}
              className="flex items-center gap-md border-b border-border px-lg py-md last:border-b-0"
            >
              <Skeleton className="h-3 w-[130px]" />
              <Skeleton className="h-4 max-w-[40%] flex-1" />
              <Skeleton className="h-3 w-[90px]" />
              <Skeleton className="h-3 w-[110px]" />
            </div>
          ))}
        </SkeletonRegion>
      ) : rows.length === 0 ? (
        <Surface level="outline" className="px-xxl py-huge text-center">
          <p className="text-body text-ink">
            {list.search === "" ? "Search for the patient." : "Nobody matches that."}
          </p>
          <p className="mt-xs text-small text-ink-secondary">
            {list.search === ""
              ? "A patient ID, a name, a phone number or an email address."
              : "Check the spelling, or register them as a new patient."}
          </p>
        </Surface>
      ) : (
        <Surface level="outline" className="overflow-hidden">
          {/* Outside the listbox, deliberately: a column header is neither an
              option nor a group, and putting one inside would make the list
              announce a row that cannot be chosen. */}
          <div className="flex items-center gap-md border-b border-border bg-surface-subtle px-lg py-xs text-caption font-semibold text-ink-muted">
            <span className="w-[140px] shrink-0">Patient ID</span>
            <span className="min-w-0 flex-1">Name</span>
            <span className="w-[120px] shrink-0">Sex · Age</span>
            <span className="w-[130px] shrink-0">Phone</span>
            <span className="w-14 shrink-0" />
          </div>

          <div
            id={listId}
            role="listbox"
            aria-label="Matching patients"
            className="max-h-[52vh] overflow-y-auto"
          >
            {rows.map((row) => {
              const active = row.id === activeId;

              return (
                <div
                  key={row.id}
                  id={optionDomId(row.id)}
                  role="option"
                  aria-selected={active}
                  onClick={() => onChosen(row)}
                  className={
                    "flex cursor-pointer items-center gap-md border-b border-border px-lg py-sm transition-colors duration-fast last:border-b-0 " +
                    (active ? "bg-primary-soft text-ink" : "text-ink hover:bg-surface-subtle")
                  }
                >
                  <span className="w-[140px] shrink-0 font-mono text-small">{row.patientCode}</span>
                  <span className="min-w-0 flex-1 truncate text-body">{patientName(row)}</span>
                  <span className="w-[120px] shrink-0 text-small text-ink-secondary">
                    {demographics(row)}
                  </span>
                  <span className="w-[130px] shrink-0 text-small text-ink-secondary" data-numeric>
                    {row.phone ?? "—"}
                  </span>
                  {/* The row's action, as the hint it is: the option itself is
                      what `Enter` and a click select, and a real button inside
                      an option would be interactive content the listbox
                      cannot describe. */}
                  <span className="flex w-14 shrink-0 items-center justify-end gap-xs text-caption text-ink-muted">
                    Select
                  </span>
                </div>
              );
            })}
          </div>
        </Surface>
      )}

      {/* Composed unchanged — the same `POST /api/v1/patients`, the same
          duplicate decision, the same `allowDuplicate` re-submission.
          Registering somebody selects them, which is what the person at the
          desk just said they wanted. */}
      <PatientForm
        open={registering}
        patient={null}
        onClose={() => setRegistering(false)}
        onSaved={(saved) => {
          setRegistering(false);
          onChosen(saved);
        }}
      />
    </div>
  );
}
