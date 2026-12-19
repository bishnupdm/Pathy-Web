"use client";

import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";

/** Where the pill goes. One constant, because the rail and the off-canvas
 *  drawer both render this button and must not drift apart. */
export const QUICK_BILL_HREF = "/quickbill";

/**
 * The quick-action pill at the head of the rail, above Operations.
 *
 * It opens the quick-bill sheet — the counter's one-screen path from a
 * walk-in to a bill. The destination lives here rather than in each caller
 * for the reason every other shared piece of the rail does: the rail and
 * the drawer it becomes below the tablet breakpoint are two renderings of
 * one control, and a route spelled twice is a route that eventually
 * disagrees with itself.
 *
 * It stays a `<button>` rather than becoming a `<Link>`. It is an action
 * the rail offers, not an entry in the navigation it sits outside, and it
 * takes no `aria-current` when the sheet is open — a pill that highlighted
 * itself would be claiming to be a destination in a list it is deliberately
 * not part of.
 *
 * It sits between the brand block and `<nav>` rather than inside it: it is
 * an action, not a destination, so it does not belong in a navigation
 * landmark, and outside the scrolling list it stays put while the entries
 * below it scroll — which is what a primary action wants.
 *
 * White on the rail is the strongest contrast the palette has (11.61:1 at
 * the head of the gradient, 16.81:1 at its foot), which is why this is the
 * one element here that inverts the rail instead of sitting on it. The
 * sheen, the glow and the hover shine are all `.quick-action` in
 * `globals.css`, with every other literal; the geometry below is tokens
 * only.
 *
 * Collapsed, it keeps the circle and drops the label to `sr-only`, taking
 * the rail's shared tooltip the same way a nav entry does — a 72px rail
 * must still be able to say what the button is.
 *
 * Expanded, the icon and label are centred as one group (`justify-center`,
 * no `flex-1` on the label) rather than pinned to the left edge with the
 * label stretched to fill what is left — that stretch is what pushed the
 * label's own text to the left again, so the pair read as left-aligned
 * despite the padding being even on both sides. Centred, the group reads
 * as a single pill-shaped action instead of a left-docked icon with a
 * trailing label.
 */
export function QuickBillButton({
  collapsed = false,
  touch = false,
  onHoverLabel,
  onNavigate,
}: {
  /** The 72px rail. Icon only, label to `sr-only`, tooltip on hover. */
  collapsed?: boolean;
  /**
   * The off-canvas drawer, whose rows are `px-md` on a 44px touch target
   * rather than the rail's `px-sm`. Matching it is what keeps this pill's
   * icon on the same column as the entries under it.
   */
  touch?: boolean;
  /** The rail's shared tooltip. Reports label and rect, null on leave. */
  onHoverLabel?: (label: string | null, rect?: DOMRect) => void;
  /**
   * Run before the route changes — the drawer's `onClose`, and nothing
   * else so far. Leaving the drawer open over the screen the tap asked for
   * would hide it, which is the same reason every nav entry in there
   * closes on click.
   */
  onNavigate?: () => void;
}) {
  const router = useRouter();

  return (
    // `px-sm` matches both lists' own padding, so the pill's edge lines up
    // with an entry's hover fill.
    <div className={"shrink-0 px-sm pt-sm " + (collapsed ? "" : "pb-xs")}>
      <button
        type="button"
        onMouseEnter={(event) => {
          if (collapsed) onHoverLabel?.("Quick Bill", event.currentTarget.getBoundingClientRect());
        }}
        onMouseLeave={() => onHoverLabel?.(null)}
        onFocus={(event) => {
          if (collapsed) onHoverLabel?.("Quick Bill", event.currentTarget.getBoundingClientRect());
        }}
        onBlur={() => onHoverLabel?.(null)}
        onClick={() => {
          onHoverLabel?.(null);
          onNavigate?.();
          router.push(QUICK_BILL_HREF);
        }}
        className={
          "quick-action flex w-full items-center justify-center rounded-pill text-body font-medium text-primary " +
          "transition-shadow duration-fast " +
          (collapsed ? "p-sm" : touch ? "min-h-[44px] gap-sm px-md py-sm" : "gap-sm px-sm py-sm")
        }
      >
        <Plus aria-hidden="true" className="size-4 shrink-0" />
        <span className={collapsed ? "sr-only-label" : "min-w-0 truncate"}>Quick Bill</span>
      </button>
    </div>
  );
}
