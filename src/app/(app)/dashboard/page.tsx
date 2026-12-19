"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { tabHref } from "@/features/operations/tabs";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { formatMoney } from "@/lib/money";
import { landingPath } from "@/components/shell/landing";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { MetricStrip } from "@/features/dashboard/metric-strip";
import type { Metric } from "@/features/dashboard/metric-strip";
import { QueuePanel } from "@/features/dashboard/queue-panel";
import type { QueueRow } from "@/features/dashboard/queue-panel";
import { QuickActions } from "@/features/dashboard/quick-actions";
import { derivePersona, metricRank, orderBy, panelRank } from "@/features/dashboard/use-persona";
import type { MetricKey, PanelKey } from "@/features/dashboard/use-persona";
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
 * two things and nothing else — a strip of figures, and short lists of
 * records that open directly.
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

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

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

  if (loading) return <DetailSkeleton label="Loading the dashboard" />;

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
   * Every figure the server sent, in the order this persona reads them.
   *
   * Each entry is conditional on its own section being present, which is
   * what keeps "omitted, never zeroed" true — including for
   * `samples.awaitingResults`, which is absent on its own for a caller who
   * cannot open a result sheet even when its two neighbours are there.
   */
  const metrics: (Metric & { key: MetricKey })[] = [
    ...(orders
      ? [
          {
            key: "ordersToday" as const,
            label: "Orders today",
            value: String(orders.today),
            support: `${String(orders.active)} still in progress`,
            href: "/orders",
          },
        ]
      : []),
    ...(samples
      ? [
          {
            key: "awaitingCollection" as const,
            label: "Awaiting collection",
            value: String(samples.awaitingCollection),
            support: "Specimens not yet drawn",
            href: tabHref("collection"),
          },
          {
            key: "awaitingReception" as const,
            label: "Awaiting reception",
            value: String(samples.awaitingReception),
            support: "Drawn, not yet received",
            href: tabHref("collection"),
          },
        ]
      : []),
    ...(samples?.awaitingResults === undefined
      ? []
      : [
          {
            key: "awaitingResults" as const,
            label: "Awaiting results",
            value: String(samples.awaitingResults),
            support: "Received, nothing reported yet",
            href: tabHref("collection", { status: "RECEIVED" }),
          },
        ]),
    ...(results
      ? [
          {
            key: "awaitingVerification" as const,
            label: "Awaiting verification",
            value: String(results.awaitingVerification),
            support: "Reported, not yet signed off",
            href: tabHref("laboratory", { stage: "AWAITING_VERIFICATION" }),
          },
        ]
      : []),
    ...(reports
      ? [
          {
            key: "awaitingRelease" as const,
            label: "Awaiting release",
            value: String(reports.awaitingRelease),
            support: "Generated, not yet sent",
            href: tabHref("reports", { status: "AWAITING_RELEASE" }),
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
            support: `${String(billing.unpaidCount)} unpaid invoice${
              billing.unpaidCount === 1 ? "" : "s"
            }`,
            href: "/billing",
          },
        ]
      : []),
  ];

  interface Queue {
    key: PanelKey;
    title: string;
    empty: string;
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
            viewAllHref: tabHref("collection"),
            rows: samples.oldestPending.map((sample) => ({
              key: sample.id,
              href: `/samples/${sample.id}`,
              identifier: sample.barcode,
              title: sample.patientName ?? "—",
              meta: [sample.sampleTypeName, sample.orderNumber].filter(Boolean).join(" · "),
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
            title: "Urgent and STAT orders",
            empty: "No urgent orders are open.",
            viewAllHref: "/orders",
            rows: orders.urgent.map((order) => ({
              key: order.id,
              href: `/orders/${order.id}`,
              identifier: order.orderNumber,
              title: order.patientName ?? "—",
              meta: order.patientCode ?? "",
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
            viewAllHref: tabHref("laboratory", { stage: "AWAITING_VERIFICATION" }),
            rows: results.oldestAwaiting.map((row) => ({
              key: row.orderItemId,
              href: `/results/${row.orderItemId}`,
              identifier: row.testName ?? "—",
              title: row.patientName ?? "—",
              meta: [row.departmentName, row.orderNumber].filter(Boolean).join(" · "),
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
            viewAllHref: tabHref("reports", { status: "AWAITING_RELEASE" }),
            rows: reports.oldestAwaiting.map((row) => ({
              key: row.id,
              href: `/reports/${row.id}`,
              identifier: row.reportNumber,
              title: row.patientName ?? "—",
              meta: row.patientCode ?? "",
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
            title: "Invoices with a balance",
            empty: "Every invoice is settled.",
            viewAllHref: "/billing",
            rows: billing.unpaid.map((invoice) => ({
              key: invoice.id,
              href: `/billing/${invoice.id}`,
              identifier: invoice.invoiceNumber,
              title: invoice.patientName ?? "—",
              meta: invoice.patientCode ?? "",
              flag: null,
              trailing: formatMoney(invoice.balanceAmount),
            })),
          },
        ]
      : []),
  ];

  const orderedMetrics = orderBy(metrics, (key) => metricRank(persona, key));
  const orderedQueues = orderBy(queues, (key) => panelRank(persona, key));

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
          Your role does not include orders, samples, results, reports or billing, so there is
          nothing to summarise here.
        </Alert>
      ) : (
        <>
          <section aria-labelledby="operations-heading" className="flex flex-col gap-md">
            <h2 id="operations-heading" className="sr-only-label">
              Today&rsquo;s operations
            </h2>
            <MetricStrip metrics={orderedMetrics} />
          </section>

          {/* Quick actions are `order-first` below the desktop breakpoint:
              on a narrow screen the queues are long, and burying the way to
              start something under five of them is the wrong trade
              (§E.5). */}
          <div className="grid gap-xl desktop:grid-cols-[minmax(0,1fr)_320px]">
            <section aria-labelledby="attention-heading" className="flex flex-col gap-lg">
              <h2 id="attention-heading" className="text-section-title text-ink">
                Needs attention
              </h2>

              {orderedQueues.map((queue) => (
                <QueuePanel
                  key={queue.key}
                  title={queue.title}
                  empty={queue.empty}
                  viewAllHref={queue.viewAllHref}
                  rows={queue.rows}
                />
              ))}
            </section>

            <div className="order-first desktop:order-none">
              <QuickActions />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
