import { StatusBadge } from "@/components/status-badge";
import { STAGE_LABEL, STAGE_TONE } from "./types";
import type { RegisterRow } from "./types";

/**
 * What a registration is for and how far it has got, as the reports list, the
 * cases list and a patient's history show it.
 */
type StageRow = Pick<RegisterRow, "stage" | "report">;

/**
 * What was ordered on one line, and how much of it is reported.
 *
 * The full list is on the title. The bar repeats the figure beside it and is
 * hidden from assistive technology.
 */
export function TestsCell({
  row,
}: {
  row: { items: readonly { name: string }[]; lines: RegisterRow["lines"] };
}) {
  const names = row.items.map((item) => item.name).join(", ");
  const { reported, total } = row.lines;

  if (names === "") {
    // An order of packages only, or one whose every line was withdrawn.
    return <span className="text-small text-ink-muted">No test lines</span>;
  }

  return (
    <span className="flex w-32 max-tablet:w-full flex-col min-[1280px]:w-auto min-[1280px]:max-w-56 gap-xs">
      <span className="truncate text-small text-ink" title={names}>
        {names}
      </span>
      {total === 0 ? null : (
        <span className="flex items-center gap-sm text-caption whitespace-nowrap text-ink-muted">
          <span
            aria-hidden="true"
            className="h-1 w-10 overflow-hidden min-[1280px]:w-16 rounded-pill bg-border"
          >
            <span
              className="block h-full rounded-pill bg-status-completed-fg"
              style={{ width: `${String((reported / total) * 100)}%` }}
            />
          </span>
          <span data-numeric>
            {reported}/{total} reported
          </span>
        </span>
      )}
    </span>
  );
}

export function StageCell({ row }: { row: StageRow }) {
  return (
    <span className="flex flex-col items-start gap-xs">
      <StatusBadge tone={STAGE_TONE[row.stage]} size="sm">
        {STAGE_LABEL[row.stage]}
      </StatusBadge>
      <StageSignal row={row} />
    </span>
  );
}

/**
 * The one sentence a stage leaves unsaid.
 *
 * Each is a fact the badge cannot carry and somebody acting on the row
 * needs: a released report nobody sent is not with the patient, and a
 * `FINAL` order with no document is waiting on a different person from one
 * that has one.
 *
 * It says nothing about the specimen. That was built and removed by
 * explicit instruction — register item **B-24**, §U.5 — because "awaiting
 * specimen" as one bit is a weaker answer than the collection queue already
 * gives, on a screen that would then disagree with it.
 */
function StageSignal({ row }: { row: StageRow }) {
  if (row.stage === "AMENDED") {
    return (
      <span className="text-caption font-semibold text-error">Patient has the old report</span>
    );
  }

  if (row.stage === "SIGNED_OFF" && row.report !== null && !row.report.delivered) {
    return <span className="text-caption text-ink-muted">Not sent yet</span>;
  }

  if (row.stage === "FINAL" && row.report === null) {
    return <span className="text-caption text-ink-muted">Not generated yet</span>;
  }

  if (row.report?.versionNumber != null && row.report.versionNumber > 1) {
    return (
      <span className="text-caption text-ink-muted" data-numeric>
        Version {row.report.versionNumber}
      </span>
    );
  }

  return null;
}
