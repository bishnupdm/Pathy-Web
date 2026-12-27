import { Check, Minus } from "lucide-react";
import type { ReactNode } from "react";

import { Surface } from "@/components/ui/surface";
import type { Cycle, Plan } from "./types";
import { allows, PER, price } from "./words";

/** One plan, on the public price page and on the owner's own. */
export function PlanCard({
  plan,
  amount,
  cycle,
  marked = false,
  children,
}: {
  plan: Plan;
  amount: string;
  cycle: Cycle;
  /** The one they have. Said in words by the caller too. */
  marked?: boolean;
  /** What can be done about it. */
  children?: ReactNode;
}) {
  return (
    <Surface
      as="li"
      className={`flex flex-col px-xl py-lg ${marked ? "border-primary! ring-1 ring-primary" : ""}`}
    >
      <h3 className="text-card-title text-ink">{plan.name}</h3>
      {plan.description ? (
        <p className="mt-xs text-small text-ink-secondary">{plan.description}</p>
      ) : null}
      <p className="mt-lg text-ink">
        <span className="text-page-title tabular-nums">{price(amount)}</span>{" "}
        <span className="text-small text-ink-secondary">{PER[cycle]}</span>
      </p>
      <ul className="mt-lg mb-xl flex flex-col gap-sm text-body">
        {allows(plan).map(({ has, words }) => (
          <li key={words} className={`flex gap-sm ${has ? "text-ink" : "text-ink-muted"}`}>
            {has ? (
              <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
            ) : (
              <Minus aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            )}
            {words}
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-col gap-sm">{children}</div>
    </Surface>
  );
}

/** Side by side where there is room, and as wide as each other. */
export const PLAN_GRID = "grid gap-lg tablet:grid-cols-2 desktop:grid-cols-4";
