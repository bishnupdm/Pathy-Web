"use client";

import { isVisible, NAV_GROUPS } from "@/components/shell/nav-items";
import type { NavItem } from "@/components/shell/nav-items";
import { DELIVERY_LABEL } from "@/features/reports/delivery-types";
import { STAGE_LABEL } from "@/features/results/types";

/**
 * The laboratory's operational queues, as named views —
 * docs/UI_IMPLEMENTATION_PLAN.md §S.6.4, §R.2 A-1, Phase UI-15.
 *
 * ## They are filters, not screens
 *
 * Each view is a **URL on the screen that owns the data**, and nothing
 * else: no second fetch, no second notion of what is waiting. Four
 * endpoints already answer all of them, so a view that duplicated one is
 * how two screens come to disagree about the same queue (the phase's own
 * stated risk).
 *
 * They are in-page rather than nine more rail entries: two levels of
 * navigation, never three (`docs/DESIGN.md` §14), and nine entries would
 * have pushed the operations group past fifteen.
 *
 * ## What is deliberately absent
 *
 * There is no **specimen processing** queue and no **technical validation**
 * queue — not as an entry, not as a disabled pill, not as an empty state.
 * Neither stage exists in the server's model, and both absences are
 * recorded decisions rather than gaps: §Q.6 and §Q.3 note 3 for processing
 * (C-3), §R.3 B-1 for technical validation. A pill saying "unavailable"
 * would be this phase inventing a stage the laboratory does not have.
 *
 * ## Why nine and not seven
 *
 * §S.6.4 counts seven views, two of which span two filter values —
 * "result entry due" over `PENDING` **and** `IN_PROGRESS`, and "delivery
 * pending" over `PENDING` **and** `FAILED`. Neither span is expressible as
 * one request: `WorklistQueryDto.stage` and `DeliveryQueryDto.status` each
 * take a single value, adding a parameter is a server change this phase
 * forbids itself, and merging two pages in the browser would make
 * `meta.total` describe neither of them (acceptance 2). So each half is its
 * own view, which is also how §Q.6 writes them — "`stage=PENDING` **and**
 * `stage=IN_PROGRESS`" — and each is named for exactly what it queries.
 */
export interface QueueView {
  /** Stable identity. Used as a key and as the handle a test asks for. */
  id: string;
  /** What the laboratory calls this queue. */
  label: string;
  /** One line saying what is in it, for the screen that lands on it. */
  description: string;
  /**
   * The screen that owns the data.
   *
   * It must be a navigation entry, because that entry's gate is this view's
   * gate — see `isViewVisible`.
   */
  screen: string;
  /** The query that *is* this view. Every pair must be on the URL. */
  query: Readonly<Record<string, string>>;
  /**
   * Extra permission codes, **all** of which are required on top of the
   * screen's own gate — the same "requires every code" rule
   * `@RequirePermissions` uses on the server.
   */
  permissions?: readonly string[];
  /**
   * True where this queue is also what its screen opens on.
   *
   * Two of them are: `/reports` opens on what is waiting to go out and
   * `/deliveries` on what has failed (docs/UI_UX.md §5.2). Their URLs carry
   * no parameter in that state — a filter equal to the screen's default is
   * written by *absence* — so without this the strip would mark nothing
   * while plainly showing one of its own queues. The other screens' defaults
   * are wider than any single queue and are marked by nothing, correctly.
   */
  isScreenDefault?: true;
}

/**
 * The queues, in the order the work happens: specimen, bench, report,
 * delivery. A person reading the strip should be reading their day.
 *
 * Labels are the words the screens already use — `STAGE_LABEL`,
 * `DELIVERY_LABEL` — so a pill and the control it sets cannot say two
 * different things about one filter.
 */
export const QUEUE_VIEWS: readonly QueueView[] = [
  {
    id: "to-draw",
    label: "To draw",
    description: "Specimens planned and not yet taken from the patient.",
    screen: "/samples",
    query: { status: "PENDING" },
  },
  {
    id: "awaiting-reception",
    label: "Awaiting reception",
    description: "Drawn specimens the laboratory has not accepted yet.",
    screen: "/samples",
    query: { status: "COLLECTED" },
  },
  {
    id: "entry-not-started",
    label: STAGE_LABEL.PENDING,
    description: "Received specimens with nothing reported against them yet.",
    screen: "/worklist",
    query: { stage: "PENDING" },
  },
  {
    id: "entry-in-progress",
    label: STAGE_LABEL.IN_PROGRESS,
    description: "Drafts saved, nothing stated — somebody has started these.",
    screen: "/worklist",
    query: { stage: "IN_PROGRESS" },
  },
  {
    id: "awaiting-verification",
    label: STAGE_LABEL.AWAITING_VERIFICATION,
    description: "Results stated and waiting for somebody else to stand behind them.",
    screen: "/worklist",
    query: { stage: "AWAITING_VERIFICATION" },
  },
  {
    // Not "ready to report": this lists completed orders, which is an
    // approximation of the queue and says so on the screen (D-2, R-7).
    id: "awaiting-generation",
    label: "Awaiting generation",
    description: "Orders whose work is finished. Some may already have a report.",
    screen: "/reports",
    query: { view: "awaiting-generation" },
    // `report:generate` because generating is what this queue is for, and
    // `order:read` because the list it reads is the order list. The screen's
    // own `report:read` comes from the rail entry.
    permissions: ["report:generate", "order:read"],
  },
  {
    id: "awaiting-release",
    label: "Awaiting release",
    description: "Generated and amended reports that have not gone to the patient.",
    screen: "/reports",
    query: { status: "AWAITING_RELEASE" },
    isScreenDefault: true,
  },
  {
    id: "delivery-queued",
    label: DELIVERY_LABEL.PENDING,
    description: "Reports the queue still has to send.",
    screen: "/deliveries",
    query: { status: "PENDING" },
  },
  {
    id: "delivery-failed",
    label: DELIVERY_LABEL.FAILED,
    description: "Reports the queue gave up on. These need a person.",
    screen: "/deliveries",
    query: { status: "FAILED" },
    isScreenDefault: true,
  },
];

const NAV_ITEM_BY_HREF = new Map<string, NavItem>(
  NAV_GROUPS.flatMap((group) => group.items.map((item) => [item.href, item] as const)),
);

/**
 * Whether this caller is offered this view.
 *
 * **The screen's rail entry is the gate**, plus any extra codes the view
 * names. Deriving it rather than restating it is what keeps the strip from
 * re-opening something the rail closed: `/worklist` is gated on
 * `result:read` **and** one of `result:enter` / `result:verify` /
 * `dashboard:read`, because `result:read` alone also describes a referring
 * doctor (§S.3 S-6). A strip that asked only for `result:read` would hand
 * that doctor the bench's queue from the reports screen — exactly the leak
 * UI-18 closed.
 *
 * Rendering only, like every other `can(...)` in this app: the screen
 * declares its own permission and the server re-checks every request
 * (docs/UI_UX.md §9.1).
 */
export function isViewVisible(view: QueueView, can: (permission: string) => boolean): boolean {
  const entry = NAV_ITEM_BY_HREF.get(view.screen);
  if (entry === undefined || !isVisible(entry, can)) return false;
  return (view.permissions ?? []).every((code) => can(code));
}

export function visibleViews(can: (permission: string) => boolean): QueueView[] {
  return QUEUE_VIEWS.filter((view) => isViewVisible(view, can));
}

/** The URL that is this view. */
export function viewHref(view: QueueView): string {
  return `${view.screen}?${new URLSearchParams(view.query).toString()}`;
}

/**
 * Which queue this URL is showing, if any.
 *
 * Answered for the screen as a whole rather than per view, because the two
 * rules interact and **at most one queue may ever be marked**:
 *
 * 1. A view whose every named parameter is on the URL is the one. Anything
 *    else there — a page, a search, a date — is ignored: paging through a
 *    queue is still that queue.
 * 2. Failing that, a screen carrying none of its queues' parameters is
 *    sitting on its own default, which for `/reports` and `/deliveries`
 *    *is* one of these queues. Any of those parameters being present means
 *    the screen has been moved off that default, and then nothing is marked.
 *
 * So `/reports` marks Awaiting release, `/reports?view=awaiting-generation`
 * marks Awaiting generation and not both, `/reports?status=RELEASED` marks
 * nothing, and `/samples` marks nothing either — its default spans two of
 * these queues, and claiming the list is narrower than it is would be worse
 * than claiming nothing.
 */
export function currentView(pathname: string, params: URLSearchParams): QueueView | null {
  const onScreen = QUEUE_VIEWS.filter((view) => view.screen === pathname);

  const exact = onScreen.find((view) =>
    Object.entries(view.query).every(([key, value]) => params.get(key) === value),
  );
  if (exact !== undefined) return exact;

  const fallback = onScreen.find((view) => view.isScreenDefault === true);
  if (fallback === undefined) return null;

  const keys = new Set(onScreen.flatMap((view) => Object.keys(view.query)));
  const moved = [...keys].some((key) => params.get(key) !== null);

  return moved ? null : fallback;
}
