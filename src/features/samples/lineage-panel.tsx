import Link from "next/link";

import { StatusBadge } from "@/components/status-badge";
import { SAMPLE_LABEL, SAMPLE_TONE } from "./types";
import type { Lineage } from "./lineage";

/**
 * A recollection chain, read as a chain — §R.2 A-3, UI-16 tasks 1 and 2.
 *
 * ## Why a chain rather than two links
 *
 * The screen used to carry one sentence pointing backwards: "drawn to
 * replace a rejected sample — see the original". With a second recollection
 * that became two unrelated sentences on two screens, and the only way to
 * learn that a tube had been redrawn *twice* was to open each one and read
 * the next sentence. A chain says it in one place, in draw order, with the
 * specimen in hand marked.
 *
 * Every link names its own status, because the question somebody has this
 * panel open to answer is "so where is the specimen now" — and in a
 * three-link chain the answer is on the last link, not the one they are
 * looking at.
 *
 * ## It is an ordered list, and that is the markup
 *
 * `<ol>`, because the order is the information: it is the sequence the tubes
 * were drawn in. A screen reader announces the count, which is the fact a
 * sighted reader gets from the arrows.
 */
export function SpecimenLineage({ lineage }: { lineage: Lineage }) {
  return (
    <section aria-labelledby="lineage-heading" className="flex flex-col gap-md">
      <h2 id="lineage-heading" className="text-section-title text-ink">
        Recollection chain
      </h2>

      {/* A statement of fact above the chain, so the panel does not depend
          on the reader inferring the story from three rows. */}
      <p className="text-small text-ink-secondary">{describe(lineage)}</p>

      <ol
        aria-labelledby="lineage-heading"
        className="flex flex-col divide-y divide-border rounded-xl border border-border bg-surface"
      >
        {lineage.chain.map((step, index) => (
          <li
            key={step.id}
            className="flex flex-wrap items-baseline justify-between gap-md px-lg py-md"
          >
            <span className="flex min-w-0 flex-wrap items-baseline gap-sm">
              <span aria-hidden="true" className="text-caption text-ink-muted">
                {index + 1}.
              </span>

              {step.current ? (
                // Not a link to the page it is already on. The marker is a
                // word rather than only a weight, so it survives a reader
                // that does not convey font-weight.
                <>
                  <span className="font-mono text-body text-ink">{step.barcode}</span>
                  <span className="text-caption text-ink-muted">this specimen</span>
                </>
              ) : (
                <Link
                  href={`/samples/${step.id}`}
                  className="font-mono text-body text-primary hover:underline"
                >
                  {step.barcode}
                </Link>
              )}

              {step.rejectionReason ? (
                <span className="min-w-0 text-caption text-ink-secondary">
                  {step.rejectionReason}
                </span>
              ) : null}
            </span>

            <StatusBadge tone={SAMPLE_TONE[step.status]} size="sm">
              {SAMPLE_LABEL[step.status]}
            </StatusBadge>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * The chain in one sentence.
 *
 * Both halves are stated when both exist, because a middle link is the case
 * the old backward-only sentence could not express at all: this tube
 * replaced one, and has itself been replaced.
 */
function describe(lineage: Lineage): string {
  const position = lineage.chain.findIndex((step) => step.current) + 1;
  const place = `Specimen ${String(position)} of ${String(lineage.chain.length)} in this chain.`;

  if (lineage.replaces && lineage.replacement) {
    return `${place} It replaced ${lineage.replaces.barcode} and has itself been replaced by ${lineage.replacement.barcode}, so the work now follows the newest tube.`;
  }

  if (lineage.replacement) {
    // The rejection statement at the head of the page has already named the
    // replacement and said it is the tube to work — this is the same screen,
    // and saying it twice in different words invites the reader to look for
    // a difference. Here the chain supplies only what the statement cannot:
    // the sequence.
    return `${place} The tubes are listed in the order they were drawn.`;
  }

  if (lineage.replaces) {
    return `${place} It was drawn to replace ${lineage.replaces.barcode}, which was rejected.`;
  }

  return place;
}
