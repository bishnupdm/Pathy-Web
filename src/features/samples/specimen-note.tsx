import Link from "next/link";

import { SAMPLE_LABEL } from "./types";
import type { SpecimenSituation } from "./lineage";

/**
 * A rejected specimen, said on the line whose results it is holding up —
 * §R.2 A-4.
 *
 * ## Why here and not only on the sample
 *
 * The order is where somebody asks "why is this test not back yet", and
 * until now the answer was two screens away: the Samples section below lists
 * the tubes and their statuses, but nothing connected a rejected tube to the
 * test that was waiting on it. On a panel of six tests sharing three tubes
 * that is not a connection a reader should be asked to make.
 *
 * ## Two sentences, not a badge
 *
 * It names the barcode, because the next thing anybody does is find that
 * tube or the paperwork for it. And it says whose move it is — nobody's,
 * when a replacement is already on its way, which is the more useful of the
 * two states to be told.
 *
 * In the business-status palette (UI-16 task 6): a rejection is a fact about
 * a tube. `text-status-rejected-fg` rather than a `Statement` block, because
 * this one lives inside a table cell and a block would break the row — the
 * five columns here are the money, and §F.8 keeps them that way.
 *
 * ## The barcode links are underlined, not just coloured
 *
 * Everywhere else in this product a link is `text-primary hover:underline`,
 * which carries its affordance in its colour. These two cannot: they sit
 * inside statement-coloured text and inherit it, so colour says "this is
 * part of the sentence" rather than "this is a link". The underline is the
 * affordance (§6's rule against colour alone, applied to a link rather than
 * to a status). The replacement link is `text-primary` and keeps the
 * ordinary convention.
 */
export function SpecimenNote({ situation }: { situation: SpecimenSituation }) {
  if (situation === null) return null;

  if (situation.kind === "awaiting-recollection") {
    return (
      <p className="mt-xs text-caption text-status-rejected-fg">
        <span aria-hidden="true">! </span>
        Specimen{" "}
        <Link href={`/samples/${situation.rejected.id}`} className="font-mono underline">
          {situation.rejected.barcode}
        </Link>{" "}
        was rejected and not yet redrawn. No result can be reported until a replacement is drawn and
        received.
      </p>
    );
  }

  return (
    <p className="mt-xs text-caption text-ink-secondary">
      Specimen{" "}
      <Link href={`/samples/${situation.rejected.id}`} className="font-mono underline">
        {situation.rejected.barcode}
      </Link>{" "}
      was rejected; redrawn as{" "}
      <Link
        href={`/samples/${situation.replacement.id}`}
        className="font-mono text-primary hover:underline"
      >
        {situation.replacement.barcode}
      </Link>{" "}
      ({SAMPLE_LABEL[situation.replacement.status].toLowerCase()}).
    </p>
  );
}
