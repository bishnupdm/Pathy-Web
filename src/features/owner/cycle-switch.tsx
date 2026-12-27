"use client";

import { SegmentedControl } from "@/components/ui/segmented-control";
import type { Cycle, Plan } from "./types";

/** Nothing to choose between where every plan is sold one way only. */
export function CycleSwitch({
  plans,
  value,
  onChange,
}: {
  plans: readonly Plan[];
  value: Cycle;
  onChange: (cycle: Cycle) => void;
}) {
  if (!plans.some((plan) => plan.monthlyPrice) || !plans.some((plan) => plan.yearlyPrice)) {
    return null;
  }
  return (
    <SegmentedControl
      label="How often to pay"
      value={value}
      segments={[
        { value: "MONTHLY", label: "Monthly" },
        { value: "YEARLY", label: "Yearly" },
      ]}
      onChange={onChange}
    />
  );
}
