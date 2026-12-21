"use client";

import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatDateTime } from "@/lib/format";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { StatusBadge } from "@/components/status-badge";
import {
  ACCESS_LABEL,
  ACCESS_TONE,
  CHANNEL_DESCRIPTION,
  CHANNEL_LABEL,
  DELIVERY_LABEL,
  DELIVERY_TONE,
  attemptSummary,
} from "./delivery-types";
import type { ChannelOffer, Delivery, DeliveryChannel, LinkAccess } from "./delivery-types";
import type { Report } from "./types";

/**
 * Getting a released report to the patient — docs/PHASES.md Phase 12.3,
 * docs/DESIGN.md §36, §44.
 *
 * ## Channels are offered with their reasons, not filtered
 *
 * A screen that simply omitted email would leave a receptionist unsure
 * whether the laboratory cannot email at all or this patient has not agreed
 * to it — and those have different fixes, one of which is a conversation they
 * can have while the patient is standing there. So every channel is listed,
 * and an unavailable one says why in words.
 *
 * ## Only a released report can be sent
 *
 * The panel says so rather than appearing empty. An unreleased document has
 * not been authorised to leave the building, and the fix is the release
 * button above this section.
 *
 * ## It never shows a token
 *
 * Only a digest is stored, so there is nothing to show. What a receptionist
 * needs is whether a link stands and when it stops working, which is what the
 * history gives them — along with who has opened it, because a run of
 * refusals against one link is what a forwarded link looks like.
 */
export function DeliveryPanel({ report }: { report: Report }) {
  const { can } = useAuth();
  const toast = useToast();

  const [offers, setOffers] = useState<readonly ChannelOffer[]>([]);
  const [deliveries, setDeliveries] = useState<readonly Delivery[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const releasable = report.status === "RELEASED";

  // Bumped after a send or a retry, which is what re-reads the offers and the
  // history. The two have to be read together: sending changes what the next
  // send may be, and a retry changes the row it is on.
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      apiData<ChannelOffer[]>(`/api/v1/reports/${report.id}/delivery-channels`, {
        signal: controller.signal,
      }),
      apiData<Delivery[]>(`/api/v1/reports/${report.id}/deliveries`, {
        signal: controller.signal,
      }),
    ])
      .then(([loadedOffers, loadedDeliveries]) => {
        if (controller.signal.aborted) return;
        setOffers(loadedOffers);
        setDeliveries(loadedDeliveries);
        setLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setError("Could not load how this report can be sent.");
        setLoading(false);
      });

    return () => controller.abort();
  }, [report.id, reloads]);

  /**
   * One POST, its toast, and the re-read that follows it.
   *
   * `body` is **required and never defaulted**, which is the whole of the
   * fix for the defect this had: it posted `{}` for every caller, so
   * `send` built the right path, labelled the right button and dropped the
   * one field the request carries. `CreateDeliveryDto.channel` is not
   * optional, so all three channels answered 400 — "channel must be one of
   * the following values" — against a body with no channel in it. A
   * defaulted parameter would let the next caller make the same omission
   * silently; an explicit one makes it a type error.
   */
  async function act(label: string, path: string, done: string, body: object) {
    setBusy(label);
    setError(null);

    try {
      await apiData<Delivery>(path, { method: "POST", body });
      setReloads((count) => count + 1);
      // The row exists on the queue now — which is a real server outcome
      // and is **not** the same as the patient having received anything.
      // The toast says queued, because that is all that has happened
      // (docs/DESIGN.md §46).
      toast.success(done, report.reportNumber);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Could not do that. Check the connection and try again.",
      );
    } finally {
      setBusy(null);
    }
  }

  const send = (channel: DeliveryChannel) =>
    act(
      channel,
      `/api/v1/reports/${report.id}/deliveries`,
      channel === "COUNTER"
        ? "Recorded as collected at the counter"
        : `Queued to send by ${CHANNEL_LABEL[channel].toLowerCase()}`,
      // The channel is the whole payload. The destination is deliberately
      // not sent: the server resolves it from the patient, so a screen
      // cannot deliver somewhere the record does not say
      // (`CreateDeliveryDto`).
      { channel },
    );

  if (!can("report:read")) return null;

  return (
    <section aria-labelledby="delivery-heading" className="flex flex-col gap-md">
      <h2 id="delivery-heading" className="text-section-title text-ink">
        Delivery
      </h2>

      {error ? <Alert tone="error">{error}</Alert> : null}

      {!releasable ? (
        <Alert tone={report.status === "AMENDED" ? "warning" : "info"}>
          {report.status === "AMENDED"
            ? "The corrected version has not been released, so it cannot be sent yet."
            : "This report has not been released, so it cannot be sent to the patient yet."}
        </Alert>
      ) : loading ? (
        <SkeletonRegion
          label="Loading how this report can be sent"
          className="grid gap-md tablet:grid-cols-3"
        >
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-35 rounded-xl" />
          ))}
        </SkeletonRegion>
      ) : (
        <ul className="grid gap-md tablet:grid-cols-3">
          {offers.map((offer) => (
            <Surface
              key={offer.channel}
              level="outline"
              as="li"
              padding="sm"
              className="flex flex-col gap-sm"
            >
              <span className="text-body font-semibold text-ink">
                {CHANNEL_LABEL[offer.channel]}
              </span>

              <span className="text-caption text-ink-muted">
                {CHANNEL_DESCRIPTION[offer.channel]}
              </span>

              {offer.destination ? (
                <span className="font-mono text-small text-ink-secondary">{offer.destination}</span>
              ) : null}

              {offer.available ? (
                can("report:deliver") ? (
                  <Button
                    type="button"
                    variant="primary"
                    // `mt-auto` so the three cards' buttons line up however
                    // long each channel's description runs.
                    className="mt-auto"
                    loading={busy === offer.channel}
                    loadingLabel="Sending…"
                    disabled={busy !== null}
                    onClick={() => void send(offer.channel)}
                  >
                    Send by {CHANNEL_LABEL[offer.channel]}
                  </Button>
                ) : (
                  <span className="text-caption text-ink-muted">
                    You do not have permission to send reports.
                  </span>
                )
              ) : (
                /* The reason, verbatim from the server: it is the only thing
                   that says what to do about it. Never filtered out — a
                   screen that omitted email leaves a receptionist unable to
                   say whether the laboratory cannot email or this patient
                   declined (docs/UI_UX.md §11.7). */
                <span className="text-small text-ink-secondary">{offer.reason}</span>
              )}
            </Surface>
          ))}
        </ul>
      )}

      <h3 className="text-label text-ink-muted">History</h3>

      {deliveries.length === 0 ? (
        <p className="text-small text-ink-secondary">This report has not been sent yet.</p>
      ) : (
        <ol className="flex flex-col gap-sm">
          {deliveries.map((delivery) => (
            <DeliveryRow
              key={delivery.id}
              delivery={delivery}
              busy={busy !== null}
              onRetry={
                can("report:deliver") && delivery.status === "FAILED"
                  ? () =>
                      void act(
                        delivery.id,
                        `/api/v1/deliveries/${delivery.id}/retry`,
                        "Queued again",
                        // Genuinely empty: a retry names its delivery in
                        // the path, and the channel is already on the row
                        // being retried. This is the one caller with
                        // nothing to say.
                        {},
                      )
                  : undefined
              }
            />
          ))}
        </ol>
      )}
    </section>
  );
}

/** One attempt, with what it was for and what became of it. */
export function DeliveryRow({
  delivery,
  busy,
  onRetry,
  reportHref,
}: {
  delivery: Delivery;
  busy: boolean;
  onRetry?: () => void;
  /** Rendered on the cross-report list, where the report is not implied. */
  reportHref?: React.ReactNode;
}) {
  const [accesses, setAccesses] = useState<readonly LinkAccess[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const attempts = attemptSummary(delivery);

  return (
    <Surface level="outline" as="li" padding="sm" className="flex flex-col gap-sm">
      <div className="flex flex-wrap items-start justify-between gap-md">
        <div className="flex flex-col gap-xs">
          <span className="flex flex-wrap items-center gap-md">
            {reportHref}
            <span className="text-body font-semibold text-ink">
              {CHANNEL_LABEL[delivery.channel]}
            </span>
            <StatusBadge tone={DELIVERY_TONE[delivery.status]}>
              {DELIVERY_LABEL[delivery.status]}
            </StatusBadge>
            {delivery.destination ? (
              <span className="font-mono text-small text-ink-secondary">
                {delivery.destination}
              </span>
            ) : null}
          </span>

          <span className="text-caption text-ink-muted">
            {delivery.sentAt === null
              ? `Requested ${formatDateTime(delivery.createdAt)}`
              : `Sent ${formatDateTime(delivery.sentAt)}`}
          </span>

          {/* What the queue has done and what it will do next. A bare
              "Queued" says nothing about whether anything is still going to
              happen, and that is the question somebody standing in front of
              a patient is asking. */}
          {attempts ? <span className="text-caption text-ink-secondary">{attempts}</span> : null}

          {delivery.status === "PENDING" ? (
            <span className="text-caption text-ink-muted" data-numeric>
              Next attempt {formatDateTime(delivery.nextAttemptAt)}
            </span>
          ) : null}

          {delivery.hasLink && delivery.linkExpiresAt !== null ? (
            <span className="text-caption text-ink-muted">
              {/* Never the token: only its digest is stored. */}
              Link expires {formatDateTime(delivery.linkExpiresAt)}
            </span>
          ) : null}

          {/* The provider's own words, never summarised and never
              truncated: they are what says what to do about it. */}
          {delivery.failureReason ? (
            <span className="text-small text-error">{delivery.failureReason}</span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-md">
          {delivery.hasLink ? (
            <button
              type="button"
              className="text-small text-primary hover:underline"
              onClick={() => {
                if (accesses !== null) {
                  setAccesses(null);
                  return;
                }

                apiData<LinkAccess[]>(`/api/v1/deliveries/${delivery.id}/accesses`)
                  .then(setAccesses)
                  .catch(() => setError("Could not load who has opened this link."));
              }}
            >
              {accesses === null ? "Who opened it" : "Hide"}
            </button>
          ) : null}

          {onRetry ? (
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={onRetry}
              icon={<RotateCcw aria-hidden="true" className="size-4" />}
            >
              Try again
            </Button>
          ) : null}
        </div>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      {accesses !== null ? (
        accesses.length === 0 ? (
          <p className="text-small text-ink-secondary">Nobody has opened this link yet.</p>
        ) : (
          <ol className="flex flex-col gap-xs border-t border-border pt-sm">
            {accesses.map((access) => (
              <li key={access.id} className="flex flex-wrap items-center gap-md text-caption">
                <StatusBadge tone={ACCESS_TONE[access.outcome]}>
                  {ACCESS_LABEL[access.outcome]}
                </StatusBadge>
                <span className="text-ink-secondary">{formatDateTime(access.accessedAt)}</span>
                {access.ipAddress ? (
                  <span className="font-mono text-ink-muted">{access.ipAddress}</span>
                ) : null}
              </li>
            ))}
          </ol>
        )
      ) : null}
    </Surface>
  );
}
