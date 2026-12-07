"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { Statement } from "@/components/ui/statement";
import type { StatusTone } from "@/styles/tokens";
import { specimenSituation } from "@/features/samples/lineage";
import type { SpecimenSituation } from "@/features/samples/lineage";
import { SAMPLE_LABEL } from "@/features/samples/types";
import type { Sample } from "@/features/samples/types";
import type { SheetHeader } from "./types";

/**
 * Why this sheet cannot be filled in, and what has to happen before it can —
 * §R.2 A-4 (UI-16 task 3).
 *
 * ## It used to only refuse
 *
 * All three entry screens rendered `<Alert tone="info">{blockedReason}</Alert>`
 * and nothing else. Two things were wrong with that. The server's sentence
 * names the *kind* of problem but not the tube — "the specimen for this test
 * was rejected" does not say which specimen, or whether somebody has already
 * redrawn it — so a technologist had to open the order to find out whether
 * the work was theirs to wait on or somebody else's to do. And a rejected
 * specimen in the **feedback** palette reads as a software error, when it is
 * an operational fact about a tube (task 6).
 *
 * ## The server's sentence is kept verbatim
 *
 * It is the same sentence `assertEnterable` refuses the write with, so the
 * screen and the 409 cannot say different things. What this adds is the
 * specimen, its barcode, its state, and the one thing to do next — never a
 * replacement for the server's reason.
 *
 * ## Its own request, swallowed on failure
 *
 * The sheet carries one specimen, not the order's set, so the chain needs
 * `GET /orders/:id/samples` — the endpoint A-3 already derives lineage from,
 * with no new parameter. It is gated on `sample:read` because
 * `@RequirePermissions` is AND-ed and a technologist without the grant must
 * still see why their screen is closed. Without it, or when it fails, the
 * server's own sentence stands alone, which is what shipped before.
 */
export function BlockedNotice({ sheet }: { sheet: SheetHeader }) {
  const { can } = useAuth();
  const canSeeSamples = can("sample:read");

  /**
   * Keyed by the ordered test it answers for — UI-13's finding 1, which is a
   * rule rather than an incident: while a read for a new line is in flight,
   * this renders *no* specimen rather than the previous one. A barcode shown
   * beside the wrong test is the failure this screen must not produce.
   */
  const [answered, setAnswered] = useState<{ id: string; situation: SpecimenSituation } | null>(
    null,
  );

  const { blockedReason } = sheet;
  const orderId = sheet.orderItem.orderId;
  const orderItemId = sheet.orderItem.id;

  useEffect(() => {
    // Nothing to elaborate on while the sheet is open for entry.
    if (blockedReason === null || !canSeeSamples) return;

    const controller = new AbortController();

    apiData<Sample[]>(`/api/v1/orders/${orderId}/samples`, { signal: controller.signal })
      .then((loaded) => {
        if (!controller.signal.aborted)
          setAnswered({ id: orderItemId, situation: specimenSituation(loaded, orderItemId) });
      })
      .catch(() => {
        if (!controller.signal.aborted) setAnswered({ id: orderItemId, situation: null });
      });

    return () => controller.abort();
  }, [orderId, orderItemId, blockedReason, canSeeSamples]);

  if (blockedReason === null) return null;

  const situation = answered?.id === orderItemId ? answered.situation : null;

  // A withdrawn order or line is why the sheet is closed whatever the tubes
  // are doing, and "this sheet opens once that tube is received" would be a
  // false promise on an order nobody is going to work. The specimen detail
  // is therefore only added when the specimen is the reason.
  const withdrawn =
    sheet.orderItem.order.status === "CANCELLED" || sheet.orderItem.status === "CANCELLED";

  return (
    <Statement tone={toneFor(sheet, situation)} title="These results cannot be entered yet">
      {blockedReason}
      {situation === null || withdrawn ? null : <Detail situation={situation} />}
    </Statement>
  );
}

/**
 * The state being described, in the business-status palette.
 *
 * A withdrawn order or line is `cancelled`, a rejection with nothing redrawn
 * is `rejected`, and everything else is a tube that has not arrived yet —
 * `pending`, the same tone its own badge carries. The tone is read off the
 * data rather than parsed out of the server's sentence: matching on prose
 * would break the first time somebody improved the wording.
 */
function toneFor(sheet: SheetHeader, situation: SpecimenSituation): StatusTone {
  if (sheet.orderItem.order.status === "CANCELLED" || sheet.orderItem.status === "CANCELLED") {
    return "cancelled";
  }
  if (situation?.kind === "awaiting-recollection") return "rejected";
  return "pending";
}

/** Which tube, and whose move it is. */
function Detail({ situation }: { situation: NonNullable<SpecimenSituation> }) {
  if (situation.kind === "awaiting-recollection") {
    return (
      <>
        {" "}
        <SpecimenLink id={situation.rejected.id} barcode={situation.rejected.barcode} /> was
        rejected
        {situation.rejected.rejectionReason ? ` — ${situation.rejected.rejectionReason}` : ""}, and
        no replacement has been drawn yet. Somebody has to draw one; a recollection is raised from
        the rejected specimen.
      </>
    );
  }

  return (
    <>
      {" "}
      <SpecimenLink id={situation.rejected.id} barcode={situation.rejected.barcode} /> was rejected
      and has been redrawn as{" "}
      <SpecimenLink id={situation.replacement.id} barcode={situation.replacement.barcode} />, which
      is {SAMPLE_LABEL[situation.replacement.status].toLowerCase()}. This sheet opens once that tube
      has been received.
    </>
  );
}

function SpecimenLink({ id, barcode }: { id: string; barcode: string }) {
  return (
    <Link href={`/samples/${id}`} className="font-mono text-primary hover:underline">
      {barcode}
    </Link>
  );
}
