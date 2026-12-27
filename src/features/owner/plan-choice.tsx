"use client";

import { useState } from "react";

import { formatDecimal } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { CycleSwitch } from "./cycle-switch";
import { PLAN_GRID, PlanCard } from "./plan-card";
import { stepFor } from "./plan-steps";
import type { Cycle, Offer, Plan, PlanView } from "./types";

/** The plans on sale, and what choosing each would mean for this laboratory. */
export function PlanChoice({
  view,
  busy,
  onChoose,
}: {
  view: PlanView;
  /** The plan being asked for, or anything else on its way. */
  busy: string | null;
  /** `confirm` when nothing is paid now, so nothing else would ask. */
  onChoose: (plan: Plan, offer: Offer, confirm: boolean) => void;
}) {
  const [cycle, setCycle] = useState<Cycle>(view.plan?.cycle ?? "MONTHLY");
  return (
    <section aria-labelledby="plans" className="flex flex-col gap-lg">
      <div className="flex flex-wrap items-center justify-between gap-md">
        <div>
          <h2 id="plans" className="text-section-title text-ink">
            Plans
          </h2>
          {view.taxRate ? (
            <p className="mt-xs text-small text-ink-secondary">
              Prices are before {formatDecimal(view.taxRate)}% GST.
            </p>
          ) : null}
        </div>
        <CycleSwitch plans={view.plans} value={cycle} onChange={setCycle} />
      </div>
      <ul className={PLAN_GRID}>
        {view.plans.map((plan) => {
          // One sold only the other way is shown that way, and says so.
          const offer = plan.offers.find((one) => one.cycle === cycle) ?? plan.offers[0];
          if (!offer) return null;
          const step = stepFor(view, plan, offer);
          return (
            <PlanCard
              key={plan.id}
              plan={plan}
              amount={offer.price}
              cycle={offer.cycle}
              marked={offer.starts === "CURRENT"}
            >
              {"says" in step ? (
                <p className="flex min-h-(--control-height-desktop) items-center text-body font-medium text-ink">
                  {step.says}
                </p>
              ) : (
                <>
                  {/* Above, so that the buttons of a row line up. */}
                  {step.note ? <p className="text-small text-ink-muted">{step.note}</p> : null}
                  <Button
                    variant={step.main ? "primary" : "secondary"}
                    className="w-full"
                    disabled={busy !== null}
                    loading={busy === plan.id}
                    onClick={() => onChoose(plan, offer, step.confirm === true)}
                  >
                    {step.label}
                  </Button>
                </>
              )}
            </PlanCard>
          );
        })}
      </ul>
    </section>
  );
}
