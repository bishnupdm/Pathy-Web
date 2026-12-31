"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { ApiError } from "@/lib/api-client";
import { useApi } from "@/lib/use-api";
import { useAuth } from "@/lib/auth-context";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { formatShortDateTime, todayIso } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { landingPath } from "@/components/shell/landing";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";
import { daysAgo } from "@/components/ui/filter-date-range";
import { BusinessCharts, DuesByAge } from "@/features/dashboard/business-charts";
import type { Days } from "@/features/dashboard/business-charts";
import { DashboardSkeleton } from "@/features/dashboard/dashboard-skeleton";
import { StatCards } from "@/features/dashboard/metric-strip";
import type { Metric } from "@/features/dashboard/metric-strip";
import { AttentionPanel, QueuePanel } from "@/features/dashboard/queue-panel";
import type { QueueRow } from "@/features/dashboard/queue-panel";
import { derivePersona, metricRank, orderBy, panelRank } from "@/features/dashboard/use-persona";
import type { PanelKey } from "@/features/dashboard/use-persona";
import type { DashboardSummary } from "@/features/dashboard/types";
import { WelcomeCard } from "@/features/dashboard/welcome-card";
import { describeAction } from "@/features/activity/describe";
import type { ActivityEntry } from "@/features/activity/describe";
import { METHOD_LABEL } from "@/features/billing/types";
import type { BillAgeing, BusinessAnalysis, DailyBusiness } from "@/features/business/types";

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
 * It answers **what requires attention right now?**, then how business is
 * going: the day's figures across the top, then business beside what to act on.
 *
 * ## The charts
 *
 * Asked for directly, 2026-12-26; there were none before. They read the
 * Business endpoints, so they need `business:read`, and nothing waits for them:
 * the rest of the page is drawn first. Only the owner of a new laboratory is
 * greeted (`WelcomeCard`): the date is context, and it stays.
 *
 * ## Absent is not empty
 *
 * A section the caller has no permission for is **missing from the
 * payload**, not zeroed, and this screen renders what the server actually
 * sent. `useAuth().can(...)` is not consulted to decide that: it is for
 * hiding actions the server would refuse anyway and never authorises
 * anything.
 *
 * ## No specimen steps, and no verification
 *
 * By explicit instruction, 2026-12-26: this phase does not offer them, so
 * the strip of steps and the collection and verification queues are gone.
 * The server still sends those figures, and the menu's badges read them.
 *
 * ## The persona only orders
 *
 * What a viewer leads with is derived from their permissions rather than
 * their role name, which is tenant-arbitrary beyond the one seeded role
 * (see `use-persona.ts`). It reorders sections and never removes one:
 * everything this screen offers and the server sent is rendered.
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

  const {
    data: summary,
    error,
    loading,
  } = useApi<DashboardSummary>(canRead ? "/api/v1/dashboard" : null, {
    query: { date: today(), branchId: branchFilter(branchId) },
    keep: true,
  });

  const activity = useApi<ActivityEntry[]>(
    canRead && can("audit:read") ? "/api/v1/audit-logs" : null,
    { query: { pageSize: 5, branchId: branchFilter(branchId) }, keep: true },
  );

  const [days, setDays] = useState<Days>("7");
  const trades = canRead && can("business:read");
  const period = {
    query: {
      branchId: branchFilter(branchId),
      from: daysAgo(Number(days) - 1),
      to: todayIso(),
    },
    keep: true,
  };
  const analysis = useApi<BusinessAnalysis>(trades ? "/api/v1/business/analysis" : null, period);
  const daily = useApi<DailyBusiness>(trades ? "/api/v1/business/daily" : null, period);
  const ageing = useApi<BillAgeing>(
    canRead && can("billing:read") ? "/api/v1/invoices/ageing" : null,
    { query: { branchId: branchFilter(branchId) }, keep: true },
  );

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

  if (error !== null) {
    return (
      <Alert tone="error" title="The dashboard could not be loaded">
        {error instanceof ApiError ? error.message : "Could not load the dashboard."}
      </Alert>
    );
  }
  if (!summary) return null;

  const { orders, reports, billing } = summary;
  /** Today and yesterday, whichever period the charts show. */
  const dayOf = (start: string) => analysis.data?.trend.find((bucket) => bucket.start === start);
  const taken = (key: "billed" | "received") => {
    const [now, before] = [dayOf(todayIso()), dayOf(daysAgo(1))];
    return {
      value: now ? formatMoney(now[key]) : "—",
      support: before
        ? `${formatMoney(before[key])} yesterday`
        : analysis.error !== null
          ? "Could not be loaded"
          : "Loading…",
      href: "/business/daily",
    };
  };

  /**
   * The day's totals, in the order this persona reads them.
   *
   * Each entry is conditional on its own section being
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
    ...(trades
      ? [
          { key: "billedToday" as const, label: "Billed today", ...taken("billed") },
          { key: "receivedToday" as const, label: "Received today", ...taken("received") },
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

  interface Queue {
    key: PanelKey;
    title: string;
    /** What a clear queue says. Without it, a clear queue is not mentioned. */
    empty?: string;
    trailingLabel: string;
    viewAllHref: string;
    rows: QueueRow[];
  }

  const queues: Queue[] = [
    ...(orders
      ? [
          {
            key: "urgentOrders" as const,
            title: "Urgent and STAT cases",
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
    ...(reports
      ? [
          {
            key: "release" as const,
            // The count is here and not on the link: the page it opens is read by
            // date, so what it lists can be a different number.
            title:
              reports.awaitingRelease === 1
                ? "1 report awaiting release"
                : `${String(reports.awaitingRelease)} reports awaiting release`,
            empty: "Nothing is waiting to go out.",
            trailingLabel: "Waiting",
            // A month, because what waits is often from before today. The longest
            // waiting are the rows here.
            viewAllHref: `/report-register?from=${daysAgo(29)}&to=${todayIso()}&stage=FINAL`,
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
  ];

  // Always drawn for whoever may see them, empty or not: these say what has
  // happened, where the queues above say what is waiting.
  const due = billing ? (
    <QueuePanel
      title="Payments due"
      total={billing.unpaidCount}
      trailingLabel="Balance"
      viewAllHref="/billing"
      empty="Every bill is settled."
      rows={billing.unpaid.map((invoice) => ({
        key: invoice.id,
        href: `/billing/${invoice.id}`,
        title: invoice.patientName ?? "—",
        details: [invoice.invoiceNumber, invoice.patientCode],
        trailing: formatMoney(invoice.balanceAmount),
      }))}
    >
      {billing.unpaidCount > 0 ? (
        <>
          <DuesByAge ageing={ageing} />
          <p className="mt-lg text-label text-ink-secondary">Oldest unpaid bills</p>
        </>
      ) : null}
    </QueuePanel>
  ) : null;
  const transactions = billing?.recentPayments ? (
    <QueuePanel
      title="Recent transactions"
      empty="No payments yet."
      rows={billing.recentPayments.map((payment) => ({
        key: payment.id,
        href: `/billing/${payment.invoiceId}`,
        title: payment.patientName ?? "—",
        details: [payment.invoiceNumber, formatShortDateTime(payment.paidAt)],
        flag: payment.status === "VOIDED" ? "VOIDED" : null,
        trailing: formatMoney(payment.amount),
        trailingLabel: METHOD_LABEL[payment.method],
      }))}
    />
  ) : null;
  const activities = can("audit:read") ? (
    <QueuePanel
      title="Recent activities"
      viewAllHref="/settings/activity"
      empty={
        activity.loading
          ? "Loading…"
          : activity.error !== null
            ? "The activity log could not be loaded."
            : "Nothing recorded yet."
      }
      rows={(activity.data ?? []).map((entry) => ({
        key: entry.id,
        title: describeAction(entry),
        // An account's record is the person already named beside it.
        details: [entry.entity === "account" ? null : entry.entityLabel, entry.actorName],
        trailing: `${waitingFor(entry.createdAt)} ago`,
      }))}
    />
  ) : null;

  const nothingToShow =
    totals.length === 0 && queues.length === 0 && due === null && activities === null;

  const orderedTotals = orderBy(totals, (key) => metricRank(persona, key));
  const orderedQueues = orderBy(queues, (key) => panelRank(persona, key));
  const waiting = orderedQueues.filter((queue) => queue.rows.length > 0);
  const clear = orderedQueues.flatMap(({ key, rows, empty, viewAllHref }) =>
    rows.length === 0 && empty !== undefined ? [{ key, empty, viewAllHref }] : [],
  );

  const attention = waiting.length > 0 || clear.length > 0;

  return (
    <div className="flex flex-col gap-lg">
      <PageHeader
        title="Dashboard"
        description="What needs attention right now."
        action={
          <time dateTime={today()} className="text-small text-ink-secondary">
            {new Date().toLocaleDateString(undefined, {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </time>
        }
      />

      {summary.setup ? <WelcomeCard setup={summary.setup} /> : null}

      {summary.branchIds.length === 0 ? (
        <Alert tone="info" title="No branch access">
          You have no branch access in this laboratory, so there is nothing to show. An
          administrator can grant it.
        </Alert>
      ) : null}

      {nothingToShow ? (
        <Alert tone="info" title="Nothing to summarise">
          Your access includes none of the figures shown here.
        </Alert>
      ) : (
        <>
          <StatCards totals={orderedTotals} />

          {/* In the order a phone shows it. From desktop up, what to act on
              stands beside how the day is going. */}
          <div className="grid items-start gap-lg desktop:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)] desktop:grid-rows-[auto_1fr]">
            {attention ? (
              <div className="min-w-0 desktop:col-start-2">
                <AttentionPanel waiting={waiting} clear={clear} />
              </div>
            ) : null}
            {trades || transactions ? (
              <div className="flex min-w-0 flex-col gap-lg desktop:col-start-1 desktop:row-span-2 desktop:row-start-1">
                {trades ? (
                  <BusinessCharts
                    days={days}
                    onDays={setDays}
                    analysis={analysis}
                    daily={daily}
                    spends={can("expense:read")}
                  />
                ) : null}
                {transactions}
              </div>
            ) : null}
            {due || activities ? (
              <div
                className={`flex min-w-0 flex-col gap-lg ${
                  trades || transactions
                    ? `desktop:col-start-2 ${attention ? "" : "desktop:row-span-2 desktop:row-start-1"}`
                    : "desktop:col-start-1 desktop:row-start-1"
                }`}
              >
                {due}
                {activities}
              </div>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
