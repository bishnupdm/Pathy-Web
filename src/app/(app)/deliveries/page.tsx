"use client";

import { useState } from "react";
import Link from "next/link";

import { apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { DeliveryRow } from "@/features/reports/delivery-panel";
import {
  DELIVERY_CHANNELS,
  DELIVERY_LABEL,
  DELIVERY_STATUSES,
  CHANNEL_LABEL,
} from "@/features/reports/delivery-types";
import type { Delivery, DeliveryChannel, DeliveryStatus } from "@/features/reports/delivery-types";

type StatusFilter = DeliveryStatus | "ALL";

/**
 * Deliveries — docs/PHASES.md Phase 12.3, docs/DESIGN.md §36.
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
 * attempts have been made, whether a link stands, and who has opened it — and
 * the same row renders on the report screen, so the two cannot drift apart.
 *
 * The filter is the API's, not this page's: narrowing a page in the browser
 * would leave the row count describing a different set from the rows.
 */
export default function DeliveriesPage() {
  const { user, can } = useAuth();
  const branches = user?.activeTenant?.branches ?? [];

  const [status, setStatus] = useState<StatusFilter>("FAILED");
  const [channel, setChannel] = useState<DeliveryChannel | "">("");
  const [branchId, setBranchId] = useState("");

  const list = usePaginatedList<Delivery>("deliveries", {
    status,
    channel: channel === "" ? undefined : channel,
    branchId: branchId === "" ? undefined : branchId,
  });

  if (!can("report:read")) {
    return (
      <p className="text-body text-ink-secondary">You do not have permission to view deliveries.</p>
    );
  }

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Deliveries"
        description="Reports on their way to patients, and the ones that did not arrive."
      />

      <div className="flex flex-wrap items-end gap-md">
        <div className="min-w-[240px] flex-1">
          <SearchInput
            label="Search deliveries"
            placeholder="Report number or destination…"
            value={list.search}
            onChange={(event) => list.setSearch(event.target.value)}
          />
        </div>

        <Filter label="Status">
          <select
            aria-label="Status"
            value={status}
            onChange={(event) => setStatus(event.target.value as StatusFilter)}
            className={CONTROL}
          >
            {DELIVERY_STATUSES.map((value) => (
              <option key={value} value={value}>
                {DELIVERY_LABEL[value]}
              </option>
            ))}
            <option value="ALL">All</option>
          </select>
        </Filter>

        <Filter label="Channel">
          <select
            aria-label="Channel"
            value={channel}
            onChange={(event) => setChannel(event.target.value as DeliveryChannel | "")}
            className={CONTROL}
          >
            <option value="">Every channel</option>
            {DELIVERY_CHANNELS.map((value) => (
              <option key={value} value={value}>
                {CHANNEL_LABEL[value]}
              </option>
            ))}
          </select>
        </Filter>

        {branches.length > 1 ? (
          <Filter label="Branch">
            <select
              aria-label="Branch"
              value={branchId}
              onChange={(event) => setBranchId(event.target.value)}
              className={CONTROL}
            >
              <option value="">All branches</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </Filter>
        ) : null}
      </div>

      {list.error ? (
        <p role="alert" className="rounded-sm bg-error-soft px-md py-sm text-small text-error">
          {list.error}
        </p>
      ) : null}

      {list.loading ? (
        <p className="text-body text-ink-secondary">Loading…</p>
      ) : list.rows.length === 0 ? (
        <p className="rounded-sm border border-border bg-surface px-xxl py-xl text-body text-ink-secondary">
          {status === "FAILED"
            ? "Nothing has failed to reach a patient. A delivery appears here when the queue has given up on it."
            : "No deliveries match these filters."}
        </p>
      ) : (
        <ol className="flex flex-col gap-sm">
          {list.rows.map((delivery) => (
            <DeliveryRow
              key={delivery.id}
              delivery={delivery}
              busy={false}
              onRetry={
                can("report:deliver") && delivery.status === "FAILED"
                  ? () => {
                      void retry(delivery.id).then(list.reload);
                    }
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
        page={list.page}
        pageSize={list.meta.pageSize ?? 25}
        total={list.meta.total ?? 0}
        onPageChange={list.setPage}
      />
    </div>
  );
}

/**
 * Put one delivery back on the queue.
 *
 * Failures are swallowed here on purpose: the reload that follows shows the
 * row as it now stands, which is a truer answer than a message claiming
 * something about a state this screen has not re-read.
 */
async function retry(deliveryId: string): Promise<void> {
  await apiData(`/api/v1/deliveries/${deliveryId}/retry`, { method: "POST", body: {} }).catch(
    () => undefined,
  );
}

const CONTROL =
  "h-[40px] rounded-sm border border-border-strong bg-surface px-md text-body text-ink";

/** A labelled filter control — the label is always present (docs/DESIGN.md §20). */
function Filter({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-xs">
      <span className="text-label text-ink-muted">{label}</span>
      {children}
    </div>
  );
}
