"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { ApiError, apiData } from "@/lib/api-client";
import { recallData } from "@/lib/last-answers";
import { useAuth } from "@/lib/auth-context";
import { tabHref } from "@/features/operations/tabs";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { todayIso } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { landingPath } from "@/components/shell/landing";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";
import { DashboardSkeleton } from "@/features/dashboard/dashboard-skeleton";
import { DayOverview } from "@/features/dashboard/metric-strip";
import type { Metric, Stage } from "@/features/dashboard/metric-strip";
import { ClearQueues, QueuePanel } from "@/features/dashboard/queue-panel";
import type { QueueRow } from "@/features/dashboard/queue-panel";
import { QuickActions } from "@/features/dashboard/quick-actions";
import { derivePersona, metricRank, orderBy, panelRank } from "@/features/dashboard/use-persona";
import type { PanelKey } from "@/features/dashboard/use-persona";
import type { DashboardSummary } from "@/features/dashboard/types";

/** Today, as `YYYY-MM-DD` in the operator's own timezone. */
function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${String(now.getFullYear())}-${month}-${day}`;
}

/** How long something has been waiting, at the coarseness a person reads. */
function waitingFor(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return `${String(minutes)}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${String(hours)}h`;
  return `${String(Math.round(hours / 24))}d`;
}

/**
 * The operational dashboard — docs/PHASES.md §25, docs/DESIGN.md §25,
 * docs/UI_IMPLEMENTATION_PLAN.md §E.
 *
 * It answers one question: **what requires attention right now?** So it is
 * the day's figures, a few ways to start, and short lists of records that
 * open directly.
 *
 * ## No charts, and no greeting
 *
 * There are no charts: §25 requires actionable information over decorative,
 * none of these figures is a trend, and the only aggregate endpoint returns
 * scalars anyway. There is no hero greeting either — the reference has one,
 * the session has no display name to put in it, and a greeting block on an
 * operational screen is the marketing inheritance §4 prohibits. The date is
 * context, and it stays.
 *
 * ## Absent is not empty
 *
 * A section the caller has no permission for is **missing from the
 * payload**, not zeroed, and this screen renders what the server actually
 * sent. `useAuth().can(...)` is not consulted to decide that: it is for
 * hiding actions the server would refuse anyway and never authorises
 * anything. The rule holds within a section too —
 * `samples.awaitingResults` follows `result:read` while its two neighbours
 * follow `sample:read`.
 *
 * ## The persona only orders
 *
 * What a viewer leads with is derived from their permissions rather than
 * their role name, which is tenant-arbitrary beyond the one seeded role
 * (see `use-persona.ts`). It reorders sections and never removes one:
 * everything the server sent is rendered, always.
 */
export default function DashboardPage() {
  const router = useRouter();
  const { user, can } = useAuth();
  const canRead = can("dashboard:read");

  /**
   * The branch comes from the shell, not from a picker on this screen.
   *
   * It used to own a `<select>` of its own, as five other screens still do.
   * Moving between them reset the choice each time, which is the problem
   * `BranchProvider` exists to fix (docs/DESIGN.md §15). The request this
   * screen sends is unchanged — the same `branchId` parameter, omitted when
   * all branches are in scope.
   */
  const { branchId } = useBranch();

  const [summary, setSummary] = useState<DashboardSummary | null>(
    () =>
      recallData<DashboardSummary>("/api/v1/dashboard", {
        date: today(),
        branchId: branchFilter(branchId),
      }) ?? null,
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(summary === null);

  const persona = useMemo(() => derivePersona(can), [can]);

  /**
   * Somebody without `dashboard:read` is sent on to their own first screen.
   *
   * A receptionist holds no dashboard grant in the default roles, and the
   * root route lands here — so without this redirect the first thing they
   * would see each morning is a refusal. Decided in the browser because
   * that is the only place the session is known; the server component at
   * `/` cannot read a token held in memory.
   *
   * It used to be `/patients` outright, which is only right for the two
   * roles that register patients; `landingPath` asks the permissions
   * instead (docs/UI_UX.md §4.2).
   *
   * **It cannot bounce back here.** `/dashboard` is a candidate only for a
   * caller who may read it, and this runs only when they may not — so the
   * answer is either another screen or `null`, and `null` is rendered
   * below rather than redirected.
   */
  const onward = useMemo(() => (canRead ? null : landingPath(can)), [canRead, can]);

  useEffect(() => {
    if (user && !canRead && onward !== null) router.replace(onward);
  }, [user, canRead, onward, router]);

  useEffect(() => {
    if (!canRead) return;

    const controller = new AbortController();

    apiData<DashboardSummary>("/api/v1/dashboard", {
      query: { date: today(), branchId: branchFilter(branchId) },
      signal: controller.signal,
    })
      .then((data) => {
        if (controller.signal.aborted) return;
        setSummary(data);
        setError(null);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof ApiError ? caught.message : "Could not load the dashboard.");
        setLoading(false);
      });

    return () => controller.abort();
  }, [canRead, branchId]);

  // Nothing is rendered while the redirect above is in flight. When there
  // is nowhere to send them, this screen is the one that says so — an empty
  // membership is a thing an administrator has to fix, not a blank page.
  if (!canRead) {
    return onward === null ? (
      <Alert tone="info" title="No screens available">
        Your role includes none of this laboratory&rsquo;s screens. An administrator can grant
        access.
      </Alert>
    ) : null;
  }

  if (loading) return <DashboardSkeleton />;

  if (error) {
    return (
      <Alert tone="error" title="The dashboard could not be loaded">
        {error}
      </Alert>
    );
  }
  if (!summary) return null;

  const { orders, samples, results, reports, billing } = summary;
  const nothingToShow =
    orders === undefined &&
    samples === undefined &&
    results === undefined &&
    reports === undefined &&
    billing === undefined;

  /**
   * The day's totals, in the order this persona reads them.
   *
   * Here and in `stages`, each entry is conditional on its own section being
   * present, which is what keeps "omitted, never zeroed" true.
   */
  const totals: Metric[] = [
    ...(orders
      ? [
          {
            key: "ordersToday" as const,
            label: "Cases today",
            value: String(orders.today),
            support: `${String(orders.active)} still in progress`,
            // The list opens on a week, and this figure is one day.
            href: `/orders?from=${todayIso()}&to=${todayIso()}`,
          },
        ]
      : []),
    ...(billing
      ? [
          {
            key: "outstanding" as const,
            // Formatted straight from the decimal string the server
            // derived in NUMERIC — never parsed to a number on the way
            // (AGENTS.md, Money).
            label: "Outstanding",
            value: formatMoney(billing.outstanding),
            support: `${String(billing.unpaidCount)} unpaid bill${
              billing.unpaidCount === 1 ? "" : "s"
            }`,
            href: "/billing",
          },
        ]
      : []),
  ];

  /**
   * The specimen's journey, always in this order — see `metric-strip.tsx`.
   *
   * `samples.awaitingResults` is absent on its own for a caller who cannot
   * open a result sheet, even when its two neighbours are there.
   */
  const stages: Stage[] = [
    ...(samples
      ? [
          {
            key: "awaitingCollection" as const,
            label: "Collection",
            count: samples.awaitingCollection,
            support: "Not yet drawn",
            href: tabHref("collection"),
          },
          {
            key: "awaitingReception" as const,
            label: "Reception",
            count: samples.awaitingReception,
            support: "Drawn, not received",
            href: tabHref("collection"),
          },
        ]
      : []),
    ...(samples?.awaitingResults === undefined
      ? []
      : [
          {
            key: "awaitingResults" as const,
            label: "Results",
            count: samples.awaitingResults,
            support: "Received, not reported",
            href: tabHref("collection", { status: "RECEIVED" }),
          },
        ]),
    ...(results
      ? [
          {
            key: "awaitingVerification" as const,
            label: "Verification",
            count: results.awaitingVerification,
            support: "Reported, not signed off",
            href: tabHref("laboratory", { stage: "AWAITING_VERIFICATION" }),
          },
        ]
      : []),
    ...(reports
      ? [
          {
            key: "awaitingRelease" as const,
            label: "Release",
            count: reports.awaitingRelease,
            support: "Generated, not released",
            href: tabHref("reports", { status: "AWAITING_RELEASE" }),
          },
        ]
      : []),
  ];

  interface Queue {
    key: PanelKey;
    title: string;
    empty: string;
    /** Absent where the server sends rows without a count. */
    total?: number;
    trailingLabel: string;
    viewAllHref: string;
    rows: QueueRow[];
  }

  const queues: Queue[] = [
    ...(samples
      ? [
          {
            key: "specimens" as const,
            title: "Specimens awaiting collection",
            empty: "Nothing is waiting to be drawn.",
            total: samples.awaitingCollection,
            trailingLabel: "Waiting",
            viewAllHref: tabHref("collection"),
            rows: samples.oldestPending.map((sample) => ({
              key: sample.id,
              href: `/samples/${sample.id}`,
              title: sample.patientName ?? "—",
              details: [sample.barcode, sample.sampleTypeName, sample.orderNumber],
              flag: sample.priority,
              trailing: waitingFor(sample.createdAt),
            })),
          },
        ]
      : []),
    ...(orders
      ? [
          {
            key: "urgentOrders" as const,
            title: "Urgent and STAT cases",
            empty: "No urgent cases are open.",
            trailingLabel: "Waiting",
            // Any date: an urgent case left from last week is still urgent.
            viewAllHref: "/orders?sort=URGENT&from=&to=",
            rows: orders.urgent.map((order) => ({
              key: order.id,
              href: `/orders/${order.id}`,
              title: order.patientName ?? "—",
              details: [order.orderNumber, order.patientCode],
              flag: order.priority,
              trailing: waitingFor(order.createdAt),
            })),
          },
        ]
      : []),
    ...(results
      ? [
          {
            key: "verification" as const,
            title: "Results awaiting verification",
            empty: "Nothing is waiting to be signed off.",
            total: results.awaitingVerification,
            trailingLabel: "Waiting",
            viewAllHref: tabHref("laboratory", { stage: "AWAITING_VERIFICATION" }),
            rows: results.oldestAwaiting.map((row) => ({
              key: row.orderItemId,
              href: `/results/${row.orderItemId}`,
              title: row.patientName ?? "—",
              details: [row.testName, row.departmentName, row.orderNumber],
              flag: row.priority,
              // Since it was reported, not since the order was placed:
              // what a verifier is late on is the sign-off.
              trailing: row.submittedAt === null ? "—" : waitingFor(row.submittedAt),
            })),
          },
        ]
      : []),
    ...(reports
      ? [
          {
            key: "release" as const,
            title: "Reports awaiting release",
            empty: "Nothing is waiting to go out.",
            total: reports.awaitingRelease,
            trailingLabel: "Waiting",
            viewAllHref: tabHref("reports", { status: "AWAITING_RELEASE" }),
            rows: reports.oldestAwaiting.map((row) => ({
              key: row.id,
              href: `/reports/${row.id}`,
              title: row.patientName ?? "—",
              details: [row.reportNumber, row.patientCode],
              // An amended report is flagged like an urgent order: the
              // patient is holding something the laboratory has superseded,
              // which is worse than one never sent.
              flag: row.status === "AMENDED" ? "AMENDED" : null,
              trailing: row.generatedAt === null ? "—" : waitingFor(row.generatedAt),
            })),
          },
        ]
      : []),
    ...(billing
      ? [
          {
            key: "invoices" as const,
            title: "Bills with a balance",
            empty: "Every bill is settled.",
            total: billing.unpaidCount,
            trailingLabel: "Balance",
            viewAllHref: "/billing",
            rows: billing.unpaid.map((invoice) => ({
              key: invoice.id,
              href: `/billing/${invoice.id}`,
              title: invoice.patientName ?? "—",
              details: [invoice.invoiceNumber, invoice.patientCode],
              flag: null,
              trailing: formatMoney(invoice.balanceAmount),
            })),
          },
        ]
      : []),
  ];

  const orderedTotals = orderBy(totals, (key) => metricRank(persona, key));
  const orderedQueues = orderBy(queues, (key) => panelRank(persona, key));
  const waiting = orderedQueues.filter((queue) => queue.rows.length > 0);
  const clear = orderedQueues.filter((queue) => queue.rows.length === 0);

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Dashboard"
        description="What needs attention right now."
        meta={
          <time dateTime={today()}>
            {new Date().toLocaleDateString(undefined, {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </time>
        }
      />

      {summary.branchIds.length === 0 ? (
        <Alert tone="info" title="No branch access">
          You have no branch access in this laboratory, so there is nothing to show. An
          administrator can grant it.
        </Alert>
      ) : null}

      {nothingToShow ? (
        <Alert tone="info" title="Nothing to summarise">
          Your role does not include cases, samples, results, reports or billing, so there is
          nothing to summarise here.
        </Alert>
      ) : (
        <>
          <DayOverview totals={orderedTotals} stages={stages} />

          <QuickActions />

          <section aria-labelledby="attention-heading" className="flex flex-col gap-md">
            <h2 id="attention-heading" className="text-section-title text-ink">
              Needs attention
            </h2>

            {waiting.length > 0 ? (
              // `items-start`, so a queue of two is not stretched to the
              // height of the queue of five beside it.
              <div className="grid items-start gap-lg desktop:grid-cols-2">
                {waiting.map((queue) => (
                  <QueuePanel
                    key={queue.key}
                    title={queue.title}
                    total={queue.total}
                    trailingLabel={queue.trailingLabel}
                    viewAllHref={queue.viewAllHref}
                    rows={queue.rows}
                  />
                ))}
              </div>
            ) : null}

            <ClearQueues queues={clear} />
          </section>
        </>
      )}
    </div>
  );
}
