"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { tabHref } from "@/features/operations/tabs";
import { resultHref } from "@/features/results/types";
import { formatDateTime } from "@/lib/format";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DescriptionList, Fact } from "@/components/ui/description-list";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { Statement } from "@/components/ui/statement";
import { Surface } from "@/components/ui/surface";
import { Timeline } from "@/components/ui/timeline";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/status-badge";
import { patientName } from "@/features/patients/types";
import { labelsOffered } from "@/features/samples/labels-offered";
import { RejectSampleForm } from "@/features/samples/reject-form";
import { sampleLineage } from "@/features/samples/lineage";
import { SpecimenLineage } from "@/features/samples/lineage-panel";
import { EVENT_LABEL, SAMPLE_LABEL, SAMPLE_TONE } from "@/features/samples/types";
import type { Sample, SampleEvent } from "@/features/samples/types";

/**
 * One sample, and everything that has happened to it.
 *
 * The barcode is the largest thing on the page, because the job this screen
 * supports is holding a tube and confirming it is the right one. "Print
 * label", where labels are offered (HIDDEN_PAGES.md), puts the same code on
 * A4 label stock (Phase 10.1) — the browser's
 * own print pipeline, which needs none of the server-side PDF machinery
 * that arrives with reports in Phase 12.
 *
 * ## The history is the point
 *
 * Phase 10's completion criterion is that the sample lifecycle is
 * *traceable* (docs/PHASES.md §16), so the timeline is not a detail at the
 * bottom — it is what the screen is for. Every entry names who did it and
 * when it happened, and the list is append-only: a mistake is corrected by
 * the next event, never by editing the last.
 *
 * Nothing here decides anything. Each action posts to the server and the
 * page reloads from the response; no status is advanced optimistically.
 */
export default function SampleDetailPage({ params }: { params: Promise<{ sampleId: string }> }) {
  const { sampleId } = use(params);
  const { can } = useAuth();
  const toast = useToast();

  const [sample, setSample] = useState<Sample | null>(null);
  const [events, setEvents] = useState<SampleEvent[]>([]);
  /**
   * Every specimen on this one's order — the forward half of its lineage.
   *
   * `null` means **not known**, which is not the same as none: until the
   * order's specimens have been read, this screen cannot say whether a
   * rejected tube has been redrawn, and it must not guess. An empty array
   * means the order genuinely has no other specimen.
   */
  const [siblings, setSiblings] = useState<Sample[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  /** Bumped to refetch after a mutation. */
  const [refreshToken, setRefreshToken] = useState(0);

  const reload = useCallback(() => setRefreshToken((token) => token + 1), []);

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      apiData<Sample>(`/api/v1/samples/${sampleId}`, { signal: controller.signal }),
      apiData<SampleEvent[]>(`/api/v1/samples/${sampleId}/events`, { signal: controller.signal }),
    ])
      .then(([loaded, history]) => {
        if (controller.signal.aborted) return;
        setSample(loaded);
        setEvents(history);
        setError(null);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          caught instanceof ApiError && caught.status === 404
            ? "That sample does not exist in this laboratory."
            : "Could not load this sample.",
        );
        setLoading(false);
      });

    return () => controller.abort();
  }, [sampleId, refreshToken]);

  /**
   * The order's other specimens, for the forward half of the lineage
   * (§R.2 A-3).
   *
   * `samples.replaces_sample_id` points backwards only and no endpoint
   * filters on it, so "what replaced this tube" is answered by looking at
   * the order — which is sound because a recollection is always created on
   * the order the rejected tube belonged to.
   *
   * A second request rather than a field on the sample: the forward link
   * needs the sibling's barcode and status, and the sample endpoint has no
   * reason to carry its siblings. Its failure is swallowed — a chain that
   * cannot be drawn must not put an error over the tube in somebody's hand,
   * and the specimen's own backward link still renders from the id it
   * already has.
   *
   * No permission gate: reading this page is `sample:read` already, which is
   * the same grant this route needs.
   */
  useEffect(() => {
    if (!sample?.orderId) return;

    const controller = new AbortController();

    apiData<Sample[]>(`/api/v1/orders/${sample.orderId}/samples`, { signal: controller.signal })
      .then((loaded) => {
        if (!controller.signal.aborted) setSiblings(loaded);
      })
      .catch(() => {
        // Back to not-known rather than to empty. A failed read is not
        // evidence that nothing replaced this tube.
        if (!controller.signal.aborted) setSiblings(null);
      });

    return () => controller.abort();
  }, [sample?.orderId, refreshToken]);

  async function advance(action: "collect" | "receive") {
    setBusy(true);
    setActionError(null);

    try {
      await apiData<Sample>(`/api/v1/samples/${sampleId}/${action}`, { method: "POST", body: {} });
      // Toasted only once the server has confirmed it — never on intent.
      // Receiving also opens the laboratory's work on the order behind
      // this specimen (`SamplesService.startWork`), which is why it says
      // so rather than just "saved".
      toast.success(
        action === "collect" ? "Specimen collected" : "Specimen received — work is now open",
        sample?.barcode,
      );
      reload();
    } catch (caught) {
      setActionError(
        caught instanceof ApiError
          ? caught.message
          : "Could not update the sample. Reload it and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <DetailSkeleton label="Loading the sample" />;

  if (error || !sample) {
    return (
      <Alert tone="error" title="Sample not available">
        {error ?? "Could not load this sample."}
      </Alert>
    );
  }

  // The links, not just the names: a result is entered against the **order
  // line**, which is what `sample_items` points at. Deriving it from the
  // test would be ambiguous the moment a rejected sample has a replacement.
  const lines = (sample.items ?? []).filter((item) => item.orderItem?.test);

  // Null when this tube replaced nothing and was replaced by nothing, which
  // is the ordinary case and shows no empty forward slot.
  const lineage = siblings === null ? null : sampleLineage(siblings, sample.id);
  /** Whether an *absence* of a replacement means anything yet. */
  const lineageKnown = siblings !== null;

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        crumbs={[{ label: "Collection", href: tabHref("collection") }, { label: sample.barcode }]}
        // The barcode is the title, in mono, because the job this screen
        // supports is holding a tube and confirming it is the right one.
        title={sample.barcode}
        status={
          <StatusBadge tone={SAMPLE_TONE[sample.status]}>{SAMPLE_LABEL[sample.status]}</StatusBadge>
        }
        description={
          sample.order?.patient
            ? `${patientName(sample.order.patient)} · ${sample.sampleType?.name ?? "Specimen"}`
            : (sample.sampleType?.name ?? "Specimen")
        }
        action={
          <div className="flex items-center gap-sm">
            {/* Available at every status: a label is re-printed far more
                often than it is first printed — tubes get wet, and a
                rejected sample's replacement needs its own. */}
            {labelsOffered() ? (
              <Link href={`/samples/labels?ids=${sample.id}`}>
                <Button type="button">Print label</Button>
              </Link>
            ) : null}

            {sample.status === "PENDING" && can("sample:collect") ? (
              <Button
                type="button"
                variant="primary"
                loading={busy}
                loadingLabel="Saving…"
                onClick={() => void advance("collect")}
              >
                Mark collected
              </Button>
            ) : null}

            {sample.status === "COLLECTED" && can("sample:receive") ? (
              <Button
                type="button"
                variant="primary"
                loading={busy}
                loadingLabel="Saving…"
                onClick={() => void advance("receive")}
              >
                Receive
              </Button>
            ) : null}

            {(sample.status === "COLLECTED" || sample.status === "RECEIVED") &&
            can("sample:reject") ? (
              <Button type="button" variant="destructive" onClick={() => setRejecting(true)}>
                Reject
              </Button>
            ) : null}
          </div>
        }
      />

      {actionError ? <Alert tone="error">{actionError}</Alert> : null}

      {/* A rejection is a fact about a tube, not a fault in the software,
          so it is stated in the business-status palette and never in the
          feedback one (UI-16 task 6). What has to happen next is part of the
          statement: refusing without saying what to do is what A-4 is. */}
      {sample.status === "REJECTED" ? (
        <Statement tone="rejected" title="This specimen was rejected">
          {sample.rejectionReason}
          {lineage?.replacement ? (
            <>
              {" "}
              It was redrawn as{" "}
              <Link
                href={`/samples/${lineage.replacement.id}`}
                className="text-primary hover:underline"
              >
                {lineage.replacement.barcode}
              </Link>
              , which is the tube the laboratory will work.
            </>
          ) : lineageKnown ? (
            " No replacement has been drawn. These tests cannot be reported until one is drawn and received."
          ) : null}
        </Statement>
      ) : null}

      {/* Only when the chain could not be read: the panel below says it
          better, in draw order and with the status of every link. This keeps
          the backward link alive when the order's specimens did not load. */}
      {lineage === null && sample.replacesSampleId ? (
        <Statement tone="processing" title="Recollection">
          Drawn to replace a rejected sample.{" "}
          <Link
            href={`/samples/${sample.replacesSampleId}`}
            className="text-primary hover:underline"
          >
            See the original
          </Link>
          .
        </Statement>
      ) : null}

      <Surface level="outline" padding="lg">
        <DescriptionList columns={4}>
          <Fact label="Specimen">{sample.sampleType?.name}</Fact>
          <Fact label="Container">{sample.container?.name}</Fact>
          <Fact label="Branch">{sample.branch?.name}</Fact>
          <Fact label="Reg. no." mono>
            {sample.order ? (
              <Link href={`/orders/${sample.order.id}`} className="text-primary hover:underline">
                {sample.order.orderNumber}
              </Link>
            ) : null}
          </Fact>
          <Fact label="Patient">
            {sample.order?.patient ? (
              <Link
                href={`/patients/${sample.order.patient.id}`}
                className="text-primary hover:underline"
              >
                {patientName(sample.order.patient)}
              </Link>
            ) : null}
          </Fact>
          <Fact label="Collected" numeric>
            {sample.collectedAt ? formatDateTime(sample.collectedAt) : "Not yet"}
          </Fact>
          <Fact label="Received" numeric>
            {sample.receivedAt ? formatDateTime(sample.receivedAt) : "Not yet"}
          </Fact>
        </DescriptionList>
      </Surface>

      <section className="flex flex-col gap-md">
        <h2 className="text-section-title text-ink">Tests on this sample</h2>
        {lines.length === 0 ? (
          <p className="text-small text-ink-secondary">
            No tests are riding on this sample. That is unusual — it may have been superseded.
          </p>
        ) : (
          <Surface level="outline" as="ul" className="flex flex-col divide-y divide-border">
            {lines.map((line) => (
              <li
                key={line.id}
                className="flex flex-wrap items-baseline justify-between gap-sm px-lg py-md text-body text-ink"
              >
                <span className="flex items-baseline gap-sm">
                  <span className="font-mono text-caption text-ink-muted">
                    {line.orderItem?.test?.code}
                  </span>
                  {line.orderItem?.test?.name}
                </span>

                {/* One of three entry screens, chosen by the test's own
                    discipline (docs/PHASES.md Phase 11.1). The worklist is
                    the other way in; the specimen in hand is this one. */}
                {can("result:read") ? (
                  <Link
                    href={resultHref(line.orderItemId, line.orderItem?.test?.resultType)}
                    className="text-small text-primary hover:underline"
                  >
                    {sample.status === "RECEIVED" ? "Enter results" : "Results"}
                  </Link>
                ) : null}
              </li>
            ))}
          </Surface>
        )}
      </section>

      {/* Above the history, because the chain is about *other* tubes and the
          history is about this one. Below the tests, because the tests are
          what the tube is for. */}
      {lineage ? <SpecimenLineage lineage={lineage} /> : null}

      <section className="flex flex-col gap-md">
        <h2 className="text-section-title text-ink">History</h2>
        {/* Append-only, and that is the point: Phase 10's completion
            criterion is that the lifecycle is traceable, so a mistake is
            corrected by the next event and never by editing the last one
            (docs/PHASES.md §16). */}
        <Surface level="outline" padding="lg">
          <Timeline
            label={`History of sample ${sample.barcode}`}
            entries={events.map((event) => ({
              id: event.id,
              tone:
                event.eventType === "REJECTED"
                  ? "error"
                  : event.eventType === "RECEIVED"
                    ? "success"
                    : "neutral",
              title: EVENT_LABEL[event.eventType],
              meta: (
                <>
                  {formatDateTime(event.eventTime)}
                  {event.performer ? ` · ${event.performer.name}` : ""}
                </>
              ),
              detail: event.notes ?? undefined,
            }))}
          />
        </Surface>
      </section>

      <RejectSampleForm
        open={rejecting}
        sample={sample}
        onClose={() => setRejecting(false)}
        onRejected={() => {
          setRejecting(false);
          toast.success("Specimen rejected", sample.barcode);
          reload();
        }}
      />
    </div>
  );
}
