"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatDateTime } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { StatusBadge } from "@/components/status-badge";
import {
  ACCESS_LABEL,
  ACCESS_TONE,
  CHANNEL_LABEL,
  DELIVERY_LABEL,
  DELIVERY_TONE,
  attemptSummary,
} from "./delivery-types";
import type { Delivery, LinkAccess } from "./delivery-types";
import type { Report, ReportVersion } from "./types";

/**
 * What has been sent to the patient, and what became of it — docs/PHASES.md
 * Phase 12.3, docs/DESIGN.md §36.
 *
 * Sending is `SendReport`, in the page's header. A failed send is put right
 * here, beside the provider's own words about it.
 *
 * It never shows a link: only a digest is stored, so there is nothing to show.
 * What matters is whether one stands, until when, and who has opened it. A run
 * of refusals against one link is what a forwarded link looks like.
 */
export function DeliveryHistory({
  report,
  versions = [],
}: {
  report: Report;
  /** Names the version each delivery was for, once there is more than one. */
  versions?: readonly ReportVersion[];
}) {
  const { can } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const { data, loading } = useApi<Delivery[]>(
    can("report:read") ? `/api/v1/reports/${report.id}/deliveries` : null,
  );

  async function retry(delivery: Delivery) {
    setBusy(true);
    setRefused(null);
    try {
      await apiData<Delivery>(`/api/v1/deliveries/${delivery.id}/retry`, {
        method: "POST",
        body: {},
      });
      toast.success("Queued again", report.reportNumber);
    } catch (caught) {
      setRefused(
        caught instanceof ApiError
          ? caught.message
          : "Could not do that. Check the connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!can("report:read")) return null;

  return (
    <section aria-labelledby="sent-heading" className="flex flex-col gap-md">
      <h2 id="sent-heading" className="text-card-title text-ink">
        Sent to the patient
      </h2>

      {refused ? <Alert tone="error">{refused}</Alert> : null}

      {loading ? (
        <SkeletonRegion label="Loading what has been sent">
          <Skeleton className="h-20 rounded-xl" />
        </SkeletonRegion>
      ) : data === undefined ? (
        <p className="text-small text-ink-secondary">What has been sent could not be loaded.</p>
      ) : data.length === 0 ? (
        <p className="text-small text-ink-secondary">This report has not been sent yet.</p>
      ) : (
        <ol className="flex flex-col gap-sm">
          {data.map((delivery) => (
            <DeliveryRow
              key={delivery.id}
              delivery={delivery}
              version={
                versions.length < 2
                  ? undefined
                  : versions.find((one) => one.id === delivery.reportVersionId)?.versionNumber
              }
              busy={busy}
              onRetry={
                can("report:deliver") && delivery.status === "FAILED"
                  ? () => void retry(delivery)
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
  version,
}: {
  delivery: Delivery;
  busy: boolean;
  onRetry?: () => void;
  /** Rendered on the cross-report list, where the report is not implied. */
  reportHref?: React.ReactNode;
  /** Which version it was, where the report has had more than one. */
  version?: number;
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
            {version === undefined ? null : (
              <span className="text-small text-ink-secondary">Version {version}</span>
            )}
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
