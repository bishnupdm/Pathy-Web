import { ApiError, apiData } from "@/lib/api-client";
import { SAMPLE_LABEL } from "./types";
import type { Sample, SampleStatus } from "./types";

/**
 * Moving one specimen along its lifecycle, and saying truthfully what
 * happened — docs/PHASES.md §16, docs/UI_IMPLEMENTATION_PLAN.md §S.10
 * (UI-17, criteria 4–7).
 *
 * Shared by the collection list and the reception desk, because both do the
 * same thing to one tube and both have to report per tube.
 *
 * ## The event id is an idempotency key, and it already existed
 *
 * `CollectSampleDto.id` is the **event's** identity rather than the
 * sample's, and `labman-server/src/samples/dto/sample.dto.ts` says what it
 * is for: "A device recording a collection offline needs the event
 * identified from the moment it happens, so that replaying it after
 * reconnection appends it once rather than twice."
 *
 * A batch run mints one per specimen per attempt. If a response is lost and
 * the request is replayed, the unique constraint on the event refuses the
 * second append and the server answers 409 — so a double submission cannot
 * double-record. On a deliberate **retry** the key is fresh, because a
 * retry is a new attempt at something that did not land.
 *
 * ## Why a 409 is answered by re-reading rather than by reading its message
 *
 * Three different 409s can come back here: the event already landed, the
 * sample's status moved under the operator, or the order was cancelled. They
 * share `ApiErrorCode.CONFLICT`, so the only thing separating them in the
 * response is English prose — and branching on prose breaks silently the
 * first time somebody improves the wording.
 *
 * So a conflict is resolved by **asking the server what the specimen's
 * status actually is**. If it reached the status we were moving it to, the
 * work is done however it got there — our replay, or a colleague at the next
 * bench — and nothing needs retrying. If it did not, this is a real refusal
 * and it is reported with the status the server holds. That is also exactly
 * what "reflect the server's confirmed state" requires: nothing here infers
 * an outcome it was not told.
 */

/** What one specimen's transition ended up being. */
export type TransitionResult =
  /** The server moved it, and returned it. */
  | { kind: "moved"; sample: Sample }
  /**
   * It is already in the target status. A replayed event, or somebody else
   * got there first. Either way it is done and must not be retried.
   */
  | { kind: "already"; status: SampleStatus }
  /**
   * The server refused, and the specimen is not in the target status — a
   * cancelled order, or a status that moved to something else entirely.
   * Not retryable without the operator looking at it.
   */
  | { kind: "refused"; message: string; status: SampleStatus | null }
  /** The request did not complete. Retryable. */
  | { kind: "failed"; message: string };

/** Whether this outcome means the specimen no longer needs the action. */
export function isSettled(result: TransitionResult): boolean {
  return result.kind === "moved" || result.kind === "already";
}

/**
 * A fresh event identity.
 *
 * `crypto.randomUUID()` is a v4 UUID, which is what `@IsUUID("4")` on the
 * DTO requires. It is available in every browser this application supports
 * and in the test environment; there is deliberately no hand-rolled
 * fallback, because a non-v4 value would be refused by the server and a
 * non-unique one would defeat the point.
 */
export function mintEventId(): string {
  return crypto.randomUUID();
}

/** `collect` and `receive` take the same shape; `reject` needs a reason. */
type Action = "collect" | "receive";

const TARGET: Record<Action, SampleStatus> = {
  collect: "COLLECTED",
  receive: "RECEIVED",
};

/**
 * Move one specimen, and answer with what the server confirmed.
 *
 * Never throws: a batch run needs every specimen's outcome, and one
 * rejected promise would lose the rest.
 */
export async function transitionSample(
  sample: Pick<Sample, "id">,
  action: Action,
  eventId: string,
): Promise<TransitionResult> {
  try {
    const moved = await apiData<Sample>(`/api/v1/samples/${sample.id}/${action}`, {
      method: "POST",
      body: { id: eventId },
    });
    return { kind: "moved", sample: moved };
  } catch (caught) {
    if (!(caught instanceof ApiError)) {
      return {
        kind: "failed",
        message: "The request did not complete. Check the connection and try again.",
      };
    }

    // A conflict is ambiguous in the response and unambiguous in the data.
    if (caught.status === 409) {
      const confirmed = await currentStatus(sample.id);
      if (confirmed === TARGET[action]) return { kind: "already", status: confirmed };
      return { kind: "refused", message: caught.message, status: confirmed };
    }

    // 400, 403, 404 — the server's own words, which name the specimen's
    // problem better than anything this layer could invent.
    return { kind: "refused", message: caught.message, status: null };
  }
}

/**
 * The status the server holds for a specimen, or null if even that cannot
 * be read.
 *
 * A failure here is not reported as the transition's failure: the
 * transition's own response is what is being interpreted, and an
 * unreadable follow-up only means the interpretation has to stay cautious.
 */
async function currentStatus(sampleId: string): Promise<SampleStatus | null> {
  try {
    const sample = await apiData<Sample>(`/api/v1/samples/${sampleId}`);
    return sample.status;
  } catch {
    return null;
  }
}

/**
 * Move several specimens, one request at a time.
 *
 * **Sequential on purpose.** There is no bulk endpoint and adding one is a
 * server change (§S.9 R-4 / the UI-17 risk note); firing N requests in
 * parallel would also make the per-specimen report arrive in an order
 * nobody can follow, and would hit the order-row contention that
 * `SamplesService.startWork` takes a lock for.
 *
 * Every specimen gets an outcome, in the order given. Nothing short-circuits
 * on a failure: a tray where tube three is clotted still has tubes four and
 * five to draw.
 */
export async function transitionEach(
  samples: readonly Pick<Sample, "id" | "barcode">[],
  action: Action,
): Promise<Map<string, TransitionResult>> {
  const outcomes = new Map<string, TransitionResult>();

  for (const sample of samples) {
    // One key per specimen per attempt — see the note above.
    outcomes.set(sample.id, await transitionSample(sample, action, mintEventId()));
  }

  return outcomes;
}

/**
 * One specimen's outcome, in the words the room uses.
 *
 * `already` is phrased as a fact rather than as a problem, because it is
 * one: the tube is where it needs to be, however it got there. Only
 * `refused` and `failed` are failures, and both carry the server's own
 * words — which name the specimen's problem better than anything this
 * layer could invent — plus the status the server actually holds, so an
 * operator is never left guessing what the tube is now.
 */
export function describeTransition(result: TransitionResult, action: Action): string {
  const done = action === "collect" ? "Collected" : "Received";

  switch (result.kind) {
    case "moved":
      return done;
    case "already":
      return `Already ${done.toLowerCase()}`;
    case "refused":
      return result.status === null
        ? result.message
        : `${result.message} It is now ${SAMPLE_LABEL[result.status].toLowerCase()}.`;
    case "failed":
      return result.message;
  }
}
