import { StatusBadge } from "@/components/status-badge";
import { PRIORITY_LABEL } from "./types";
import type { OrderPriority } from "./types";

/**
 * Only the exceptions are marked. A badge on every row would make the urgent
 * ones invisible.
 */
export function PriorityBadge({ priority }: { priority: OrderPriority }) {
  if (priority === "ROUTINE") return null;
  return (
    <StatusBadge tone="verification" size="sm">
      {PRIORITY_LABEL[priority]}
    </StatusBadge>
  );
}

/**
 * The coloured edge of an urgent row: a second reading of the badge
 * (docs/DESIGN.md §6). A shadow, because a border on the row pushes the
 * header out of line with it.
 */
export const PRIORITY_EDGE: Record<OrderPriority, string> = {
  STAT: "[&>td:first-child]:shadow-[inset_3px_0_0_var(--color-warning)]",
  URGENT: "[&>td:first-child]:shadow-[inset_3px_0_0_var(--color-warning-fill)]",
  ROUTINE: "",
};
