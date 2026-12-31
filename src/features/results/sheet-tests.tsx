"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Check, X } from "lucide-react";

import { LinkButton } from "@/components/ui/link-button";
import { useNudge } from "@/components/ui/use-nudge";
import type { OrderItem } from "@/features/orders/types";
import { resultHref } from "./types";

/**
 * The case's tests, as the head of the sheet — docs/UI_IMPLEMENTATION_PLAN.md §Z.11.
 *
 * The band over the grid is the track and the open test is a raised white tab on it, as
 * in `SegmentedControl`: which one the values belong to is seen without a frame round
 * each, and its name is not said a second time over the columns. They wrap, in columns,
 * because a test out of sight is one nobody knows is there. On a phone they go sideways instead,
 * so that a long case does not push the values off the screen.
 *
 * ## It states progress, never decides it
 *
 * Done is `order_items.status`, which signing closes (Phase 11.5), never anything worked
 * out here. A cancelled line is listed and not linked: it is part of what was ordered,
 * and omitting it would leave somebody looking for a test that is on the bill.
 */
export function SheetTests({
  tests,
  current,
  status,
}: {
  tests: readonly OrderItem[];
  /** The `order_items.id` this sheet is for, so it is marked rather than linked. */
  current: string;
  /** How far the open one is, which the case itself knows only as done or not. */
  status: string;
}) {
  const live = tests.filter((item) => item.status !== "CANCELLED");

  return (
    <nav aria-label="Tests in this case" className="min-w-0 flex-1">
      <ol className="gap-xs max-tablet:-m-xs max-tablet:flex max-tablet:overflow-x-auto max-tablet:p-xs tablet:grid tablet:grid-cols-[repeat(auto-fill,minmax(16rem,1fr))]">
        {tests.map((item) => (
          <li
            key={item.id}
            className="flex max-tablet:max-w-60 max-tablet:shrink-0"
            ref={item.id === current ? bringIntoView : undefined}
          >
            <TestTab
              item={item}
              number={live.indexOf(item) + 1}
              status={item.id === current ? status : null}
            />
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Along its own row only: `scrollIntoView` would move the page as well. */
function bringIntoView(tab: HTMLLIElement | null) {
  const row = tab?.parentElement;
  if (tab && row) row.scrollLeft = tab.offsetLeft - row.offsetLeft - 24;
}

function TestTab({
  item,
  number,
  status,
}: {
  item: OrderItem;
  /** Its place among the ones that are not withdrawn. */
  number: number;
  /** Null for the ones that are not open. */
  status: string | null;
}) {
  const open = status !== null;
  const done = item.status === "COMPLETED";
  const withdrawn = item.status === "CANCELLED";

  const look =
    "flex w-full items-center gap-sm rounded-md px-md py-sm " +
    (open
      ? "bg-surface text-primary shadow-card"
      : withdrawn
        ? "text-ink-secondary"
        : "text-ink transition-colors duration-fast hover:bg-surface/60 " +
          "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary");

  const content: ReactNode = (
    <>
      <span
        aria-hidden="true"
        data-numeric
        className={
          "grid size-6 shrink-0 place-items-center rounded-full text-caption font-semibold " +
          (done
            ? "bg-success text-surface"
            : open
              ? "bg-primary text-surface"
              : "bg-surface text-ink-secondary")
        }
      >
        {done ? <Check className="size-3.5" /> : withdrawn ? <X className="size-3.5" /> : number}
      </span>

      <span className="flex min-w-0 flex-col">
        <span className={`text-body ${withdrawn ? "line-through" : "font-semibold"}`}>
          {item.test?.name ?? "Test"}
        </span>
        <span className={`text-caption ${done ? "text-success" : "text-ink-secondary"}`}>
          {status ?? (done ? "Done" : withdrawn ? "Withdrawn" : "To do")}
        </span>
      </span>
    </>
  );

  if (open) {
    return (
      <span aria-current="page" className={look}>
        {content}
      </span>
    );
  }

  // A sheet for a withdrawn test would open on a refusal (PRA-034).
  if (withdrawn) return <span className={look}>{content}</span>;

  return (
    <Link href={resultHref(item.id, item.test?.resultType)} className={look}>
      {content}
    </Link>
  );
}

/** On to the case's next test, once this one is signed. */
export function NextTest({ test }: { test: OrderItem }) {
  const { buttonRef, shaking, onEnd } = useNudge<HTMLAnchorElement>(true, { onOpen: true });
  const name = test.test?.name ?? "Test";

  return (
    <LinkButton
      ref={buttonRef}
      href={resultHref(test.id, test.test?.resultType)}
      variant="primary"
      title={name}
      aria-label={`Next test: ${name}`}
      className={`ml-auto max-tablet:order-first max-tablet:w-full ${shaking ? "nudge" : ""}`}
      onAnimationEnd={onEnd}
    >
      Next test
      <ArrowRight aria-hidden="true" className="size-4" />
    </LinkButton>
  );
}
