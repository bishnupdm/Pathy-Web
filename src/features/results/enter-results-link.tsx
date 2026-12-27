"use client";

import Link from "next/link";
import { ClipboardList } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { resultHref } from "./types";
import type { Order } from "@/features/orders/types";

/**
 * "Enter results" — the way from a record that *mentions* an order to the
 * screens where its findings are typed.
 *
 * ## One component, because the destination is one rule
 *
 * The bill, the report and anything else that names an order all have to
 * answer the same question: *which sheet does this open?* An order carries
 * one test or twelve, some reported and some not, in three disciplines with
 * three entry screens. Three callers each deciding that for themselves is
 * three chances to send somebody to a test they did not choose — which is
 * why `resultHref` is already the single place that maps a discipline to a
 * screen, and why this is the single place that chooses the **line**.
 *
 * ## What it decides
 *
 * - **It opens the first line still waiting**, whether that is one of one
 *   or one of six. It used to send a multi-test order to the order screen
 *   so the lines could be picked from a list; §V withdrew those screens
 *   from the operational path, and `SheetTests` puts that list on the sheet
 *   itself — so the siblings are one click away from where this lands.
 * - **A finished order still offers a way in**, labelled `View results`
 *   rather than `Enter results`: a verified value is corrected by
 *   amendment, and an entry sheet is where that is done. The label changes
 *   because the verb does — a button saying "Enter" on a panel nothing can
 *   be entered into is a lie about what the next screen will let you do.
 *
 * ## What it refuses to render
 *
 * Nothing at all when the order has no live test line — an order of
 * packages only, or one wholly withdrawn — and nothing when this caller
 * holds neither grant. **Omitted, never disabled**: a disabled control
 * invites somebody to find out why, and the answer is always "ask an
 * administrator" (PRA-034).
 *
 * `can(...)` is for rendering. It hides what the server would refuse anyway
 * and authorises nothing (`docs/UI_UX.md` §9.1); every entry route
 * re-checks `result:enter` and every read re-checks `result:read`.
 */
export function EnterResultsLink({
  order,
  variant = "secondary",
  className = "",
}: {
  /** The order and its lines. Null while it loads, or where it failed. */
  order: Order | null;
  /** `primary` where this is the screen's main act; `secondary` beside others. */
  variant?: "primary" | "secondary";
  className?: string;
}) {
  const { can } = useAuth();

  if (order === null) return null;

  // A package line carries a charge rather than a finding, and a withdrawn
  // line is not work. Neither is reported on, so neither counts here — the
  // same two exclusions `reportCoverage` makes.
  const live = order.items.filter((item) => item.test !== null && item.status !== "CANCELLED");
  if (live.length === 0) return null;

  const outstanding = live.filter((item) => item.status !== "COMPLETED");
  const entering = outstanding.length > 0;

  if (entering ? !can("result:enter") : !can("result:read")) return null;

  // The first line still waiting, or — on a finished order — the first
  // line at all. `live` is non-empty by the guard above, so there is always
  // one; the fallback is for the type rather than for a real state.
  const target = (entering ? outstanding[0] : live[0]) ?? live[0];
  if (target === undefined) return null;

  const href = resultHref(target.id, target.test?.resultType);

  return (
    // A real link, not a button that navigates: it bookmarks,
    // middle-clicks and opens in a new tab, which somebody about to leave
    // this screen for the bench will want at least one of.
    <Link
      href={href}
      className={
        "inline-flex items-center justify-center gap-sm rounded-md px-lg py-sm " +
        "text-small font-medium transition-colors duration-fast " +
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary " +
        (variant === "primary"
          ? "bg-primary bg-button-gradient text-surface hover:bg-primary-hover active:bg-primary-pressed "
          : "border border-border bg-surface text-ink hover:bg-surface-subtle ") +
        className
      }
    >
      <ClipboardList aria-hidden="true" className="size-4" />
      {entering ? "Enter results" : "View results"}
      {/* The count, only where it tells you something a click would not.
          "1 outstanding" beside a link that opens that one sheet is noise. */}
      {outstanding.length > 1 ? (
        <span data-numeric className="font-normal opacity-80">
          ({outstanding.length})
        </span>
      ) : null}
    </Link>
  );
}
