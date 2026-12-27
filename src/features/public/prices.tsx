"use client";

import { useState } from "react";

import { formatDecimal, formatPhone } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { Answer } from "@/components/ui/answer";
import { LinkButton } from "@/components/ui/link-button";
import { CycleSwitch } from "@/features/owner/cycle-switch";
import { PLAN_GRID, PlanCard } from "@/features/owner/plan-card";
import type { Cycle, Plan } from "@/features/owner/types";
import { counted } from "@/features/owner/words";
import { PublicFrame } from "./public-frame";

interface PriceList {
  plans: Plan[];
  /** Prices are before this. Null when none is charged. */
  taxRate: string | null;
  trialDays: number;
  signupOpen: boolean;
  contact: { email: string; phone: string };
}

/** What it costs, for somebody who has not signed up. */
export function Prices() {
  const answer = useApi<PriceList>("/api/v1/plans", { freshFor: 60_000 });
  const [cycle, setCycle] = useState<Cycle>("MONTHLY");
  return (
    <PublicFrame>
      <Answer of={answer} label="Loading prices">
        {({ plans, taxRate, trialDays, signupOpen, contact }) => (
          <div className="flex flex-col gap-xxl">
            <div className="flex flex-col items-start gap-lg">
              <div>
                <h1 className="text-display text-ink">Plans and prices</h1>
                <p className="mt-sm max-w-(--measure-prose) text-prose text-ink-secondary">
                  {plans.length === 0
                    ? "Our prices are not published yet."
                    : trialDays > 0
                      ? `Free for ${counted(trialDays, "day")}. We do not ask for a card, and you choose a plan when the trial ends.`
                      : "Choose a plan when you open your laboratory."}
                </p>
              </div>
              {signupOpen ? (
                <LinkButton href="/signup" variant="primary" size="lg">
                  {trialDays > 0 ? "Start a free trial" : "Open your laboratory"}
                </LinkButton>
              ) : null}
            </div>

            {plans.length === 0 ? null : (
              <section aria-label="Plans" className="flex flex-col gap-lg">
                <div className="flex flex-wrap items-center justify-between gap-md">
                  <p className="text-body text-ink-secondary">
                    Every plan has registration, samples, results and bills, for as many staff as
                    you like.
                  </p>
                  <CycleSwitch plans={plans} value={cycle} onChange={setCycle} />
                </div>
                <ul className={PLAN_GRID}>
                  {plans.map((plan) => {
                    // One sold only the other way is shown that way, and says so.
                    const yearly =
                      plan.monthlyPrice === null ||
                      (cycle === "YEARLY" && plan.yearlyPrice !== null);
                    return (
                      <PlanCard
                        key={plan.id}
                        plan={plan}
                        amount={(yearly ? plan.yearlyPrice : plan.monthlyPrice) ?? ""}
                        cycle={yearly ? "YEARLY" : "MONTHLY"}
                      />
                    );
                  })}
                </ul>
                {taxRate ? (
                  <p className="text-small text-ink-secondary">
                    Prices are before {formatDecimal(taxRate)}% GST.
                  </p>
                ) : null}
              </section>
            )}

            {contact.email || contact.phone ? (
              <p className="text-body text-ink-secondary">
                Questions?{" "}
                {contact.email ? (
                  <a href={`mailto:${contact.email}`} className={CONTACT}>
                    {contact.email}
                  </a>
                ) : null}
                {contact.email && contact.phone ? " or " : null}
                {contact.phone ? (
                  <a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`} className={CONTACT}>
                    {formatPhone(contact.phone)}
                  </a>
                ) : null}
              </p>
            ) : null}
          </div>
        )}
      </Answer>
    </PublicFrame>
  );
}

const CONTACT = "font-medium text-primary underline-offset-2 hover:underline";
