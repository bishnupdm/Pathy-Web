"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { resultHref } from "./types";
import type { Order, OrderItem } from "@/features/orders/types";

/**
 * The other tests on this registration, as a row of links.
 *
 * ## Why the entry screen needs one
 *
 * Until now the way from one test of a registration to the next was the
 * **order screen** — the sheet's breadcrumb pointed at it and every "Enter
 * results" on a multi-test order landed there. The order screens are being
 * withdrawn from the operational path (`docs/UI_IMPLEMENTATION_PLAN.md`
 * §V), and removing that destination without replacing it would leave a
 * three-test registration reachable only one test at a time, from the
 * register, with a round trip in between.
 *
 * So the registration's own tests sit on the sheet. It is the same idea the
 * reference design puts behind its `‹ Edit ›` arrows, as a row rather than
 * a stepper: a technologist can see at a glance which of the five are done.
 *
 * ## It states progress, never decides it
 *
 * Each line is marked from `order_items.status`, which verification is what
 * closes (Phase 11.5) — never from anything this component works out. A
 * cancelled line is listed and not linked: it is part of what was ordered,
 * and omitting it would leave somebody looking for a test that is on the
 * bill.
 *
 * ## It is navigation, and it degrades to nothing
 *
 * The lines come from `GET /orders/:id`, which needs `order:read` — held by
 * the Technician and Verifier roles, which are the people on this screen.
 * Without it, or where the read fails, this renders nothing and the sheet
 * is exactly what it was. A failure is silent for the same reason
 * `BlockedNotice`'s is: the screen's job is the result in front of it.
 *
 * A single-test registration renders nothing either — a row of one is a
 * label for the heading directly above it.
 */
export function SheetTests({
  orderId,
  current,
}: {
  orderId: string;
  /** The `order_items.id` this sheet is for, so it is marked rather than linked. */
  current: string;
}) {
  const { can } = useAuth();
  const canSeeOrder = can("order:read");

  /**
   * Keyed by the order it answers for, so a sheet opened for a different
   * registration never renders the previous one's tests while its own read
   * is in flight — the rule UI-13 states for `BlockedNotice`.
   */
  const [answered, setAnswered] = useState<{ id: string; items: OrderItem[] } | null>(null);

  useEffect(() => {
    if (!canSeeOrder) return;
    const controller = new AbortController();

    apiData<Order>(`/api/v1/orders/${orderId}`, { signal: controller.signal })
      .then((order) => {
        if (!controller.signal.aborted) setAnswered({ id: orderId, items: order.items });
      })
      .catch(() => {
        if (!controller.signal.aborted) setAnswered({ id: orderId, items: [] });
      });

    return () => controller.abort();
  }, [orderId, canSeeOrder]);

  const items = (answered?.id === orderId ? answered.items : []).filter(
    (item) => item.test !== null,
  );
  if (items.length < 2) return null;

  return (
    <nav aria-label="Tests on this registration" className="flex flex-wrap items-center gap-xs">
      <span className="text-label text-ink-muted">Tests</span>

      <ul className="flex flex-wrap items-center gap-xs">
        {items.map((item) => (
          <li key={item.id}>
            <TestPill item={item} current={item.id === current} />
          </li>
        ))}
      </ul>
    </nav>
  );
}

function TestPill({ item, current }: { item: OrderItem; current: boolean }) {
  const name = item.test?.name ?? "Test";
  const withdrawn = item.status === "CANCELLED";
  const reported = item.status === "COMPLETED";

  const shared =
    "inline-flex items-center gap-xs rounded-pill border px-sm py-0.5 text-caption whitespace-nowrap";

  if (current) {
    return (
      <span aria-current="page" className={`${shared} border-primary bg-primary-soft text-primary`}>
        {name}
      </span>
    );
  }

  if (withdrawn) {
    // Listed, not linked, and said in words — it is on the bill, and a
    // sheet for it would open on a refusal (PRA-034).
    return (
      <span className={`${shared} border-border text-ink-muted line-through`}>
        {name}
        <span className="no-underline">(withdrawn)</span>
      </span>
    );
  }

  return (
    <Link
      href={resultHref(item.id, item.test?.resultType)}
      className={
        `${shared} transition-colors duration-fast ` +
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary " +
        (reported
          ? "border-status-completed-bg bg-status-completed-bg text-status-completed-fg hover:border-status-completed-fg"
          : "border-border text-ink-secondary hover:border-border-strong hover:text-ink")
      }
    >
      {name}
      {/* The glyph repeats what the colour says, never replaces it
          (docs/DESIGN.md §6). */}
      {reported ? <span aria-hidden="true">✓</span> : null}
      {reported ? <span className="sr-only-label">reported</span> : null}
    </Link>
  );
}
