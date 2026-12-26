"use client";

import { useState } from "react";
import Link from "next/link";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useUrlFilters } from "@/lib/use-url-filter";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/data-table";
import { FILTER_CONTROL, FilterBar, FilterChip, FilterField } from "@/components/ui/filter-bar";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { Select } from "@/components/ui/select";
import { DeliveryRow } from "@/features/reports/delivery-panel";
import {
  CHANNEL_LABEL,
  DELIVERY_CHANNELS,
  DELIVERY_LABEL,
  DELIVERY_STATUSES,
} from "@/features/reports/delivery-types";
import type { Delivery, DeliveryChannel, DeliveryStatus } from "@/features/reports/delivery-types";

type StatusFilter = DeliveryStatus | "ALL";

const STATUS_FILTER_LABEL: Record<StatusFilter, string> = {
  ...DELIVERY_LABEL,
  ALL: "All",
};

/**
 * The status a link asked for, when it asked for one this screen knows.
 *
 * The navigation surfaces land here already filtered — pending deliveries
 * and failed ones are two different pieces of work — and a link that landed
 * on the default would show a different set from the figure that was
 * clicked (docs/UI_UX.md §5.3).
 */
const channelFrom = (raw: string | null): DeliveryChannel | "" =>
  DELIVERY_CHANNELS.includes(raw as DeliveryChannel) ? (raw as DeliveryChannel) : "";

function statusFrom(requested: string | null): StatusFilter {
  if (requested === "ALL") return "ALL";
  if (DELIVERY_STATUSES.includes(requested as DeliveryStatus)) return requested as DeliveryStatus;
  return "FAILED";
}

/**
 * Deliveries — docs/PHASES.md Phase 12.3, docs/DESIGN.md §36.
 *
 * The `deliveries` tab of `/operations` since the four queues were merged
 * (§S.4.5). Lifted out of `app/(app)/deliveries/page.tsx` unchanged but for
 * its export and the queue strip. It still defaults to `FAILED`, still
 * retries through `POST /deliveries/:id/retry`, and `/deliveries` redirects
 * here.
 *
 * ## It opens on what has failed
 *
 * The phase's completion criterion is that a failed delivery is **visible and
 * retryable**. This screen is the visible half, and it defaults to `FAILED`
 * for the same reason the reports screen defaults to what is waiting: a list
 * of everything that has ever been sent buries the handful of patients who
 * have not received their report.
 *
 * ## Rows rather than a table
 *
 * A failure is not one cell. It carries the provider's own words, how many
 * attempts have been made and what the queue will do next, whether a link
 * stands, and who has opened it — and the same `DeliveryRow` renders on the
 * report screen, so the two cannot drift apart.
 *
 * The filter is the API's, not this page's: narrowing a page in the browser
 * would leave the row count describing a different set from the rows.
 */
export function DeliveriesScreen() {
  const { can } = useAuth();
  const { branchId } = useBranch();
  const toast = useToast();

  // Queued and Failed are two of the queue strip's entries, so the status
  // is the URL's rather than this screen's alone (UI-15).
  const [{ status, channel }, setFilters] = useUrlFilters({
    status: statusFrom,
    channel: channelFrom,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const list = usePaginatedList<Delivery>(
    "deliveries",
    {
      status,
      channel: channel === "" ? undefined : channel,
      branchId: branchFilter(branchId),
    },
    { urlState: true },
  );

  if (!can("report:read")) {
    return (
      <Alert tone="info" title="No access to deliveries">
        You do not have permission to view deliveries. An administrator can grant it.
      </Alert>
    );
  }

  /**
   * Put one delivery back on the queue.
   *
   * The server's refusal is shown rather than swallowed — this used to
   * reload and say nothing, on the argument that the reloaded row was a
   * truer answer than a message. The row is still reloaded; a refusal is
   * now also read out, because "nothing appeared to happen" is the one
   * outcome a receptionist cannot act on.
   */
  async function retry(delivery: Delivery) {
    setBusy(delivery.id);
    setError(null);

    try {
      await apiData(`/api/v1/deliveries/${delivery.id}/retry`, { method: "POST", body: {} });
      list.reload();
      // Queued, which is all that has happened. The patient has not
      // received anything yet (docs/DESIGN.md §46).
      toast.success("Queued again", delivery.report?.reportNumber);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Could not put that delivery back on the queue. Check the connection and try again.",
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Deliveries"
        description="Reports on their way to patients, and the ones that did not arrive."
      />

      <FilterBar
        search={
          <SearchInput
            label="Search deliveries"
            placeholder="Report number or destination…"
            value={list.search}
            onChange={(event) => list.setSearch(event.target.value)}
            onClear={() => list.setSearch("")}
          />
        }
        chips={
          <>
            {status === "FAILED" ? null : (
              <FilterChip
                label="Status"
                value={STATUS_FILTER_LABEL[status]}
                onRemove={() => setFilters({ status: "FAILED" })}
              />
            )}
            {channel === "" ? null : (
              <FilterChip
                label="Channel"
                value={CHANNEL_LABEL[channel]}
                onRemove={() => setFilters({ channel: "" })}
              />
            )}
          </>
        }
      >
        {/* The three questions asked of this screen: what failed, what is
            still waiting, and what went out. */}
        <SegmentedControl<StatusFilter>
          label="Status"
          value={status}
          onChange={(next) => setFilters({ status: next })}
          segments={[
            { value: "FAILED", label: "Failed" },
            { value: "PENDING", label: "Queued" },
            { value: "SENT", label: "Sent" },
          ]}
        />

        <FilterField label="Status">
          <Select
            aria-label="Status"
            value={status}
            onChange={(event) => setFilters({ status: event.target.value as StatusFilter })}
            className={FILTER_CONTROL}
          >
            {DELIVERY_STATUSES.map((value) => (
              <option key={value} value={value}>
                {DELIVERY_LABEL[value]}
              </option>
            ))}
            <option value="ALL">All</option>
          </Select>
        </FilterField>

        <FilterField label="Channel">
          <Select
            aria-label="Channel"
            value={channel}
            onChange={(event) =>
              setFilters({ channel: event.target.value as DeliveryChannel | "" })
            }
            className={FILTER_CONTROL}
          >
            <option value="">Every channel</option>
            {DELIVERY_CHANNELS.map((value) => (
              <option key={value} value={value}>
                {CHANNEL_LABEL[value]}
              </option>
            ))}
          </Select>
        </FilterField>
      </FilterBar>

      {list.error ? <Alert tone="error">{list.error}</Alert> : null}
      {error ? <Alert tone="error">{error}</Alert> : null}

      {list.loading ? (
        <SkeletonRegion label="Loading deliveries" className="flex flex-col gap-sm">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-25 rounded-xl" />
          ))}
        </SkeletonRegion>
      ) : list.rows.length === 0 ? (
        <Surface level="outline" className="px-xxl py-huge">
          <EmptyState
            title={
              status === "FAILED"
                ? "Nothing has failed to reach a patient."
                : "No deliveries match these filters."
            }
            description={
              status === "FAILED"
                ? "A delivery appears here when the queue has given up on it."
                : "A delivery is created when a released report is sent."
            }
          />
        </Surface>
      ) : (
        <ol className="flex flex-col gap-sm">
          {list.rows.map((delivery) => (
            <DeliveryRow
              key={delivery.id}
              delivery={delivery}
              busy={busy !== null}
              onRetry={
                can("report:deliver") && delivery.status === "FAILED"
                  ? () => void retry(delivery)
                  : undefined
              }
              reportHref={
                <Link
                  href={`/reports/${delivery.reportId}`}
                  className="font-mono text-small text-primary hover:underline"
                >
                  {delivery.report?.reportNumber ?? "Open report"}
                </Link>
              }
            />
          ))}
        </ol>
      )}

      <Pagination
        page={list.meta.page ?? 1}
        pageSize={list.meta.pageSize ?? 25}
        total={list.meta.total ?? 0}
        onPageChange={list.setPage}
      />
    </div>
  );
}
