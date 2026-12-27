import { DescriptionList, Fact } from "@/components/ui/description-list";
import { SurfacePanel } from "@/components/ui/surface";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { canCancel, standing } from "./plan-steps";
import type { PlanView } from "./types";
import { PER, price } from "./words";

const COUNT = new Intl.NumberFormat("en-IN");

/** So many of so many. What is full is said in words, not left to a colour. */
function Used({ used, most }: { used: number; most: number | null }) {
  if (most === null) return <>{COUNT.format(used)}, no limit</>;
  return (
    <>
      {COUNT.format(used)} of {COUNT.format(most)}
      {used >= most ? (
        <span className="block text-small font-medium text-warning">You cannot add more</span>
      ) : null}
    </>
  );
}

/** What the laboratory has now, and how much of it is used. */
export function PlanStatus({ view, onCancel }: { view: PlanView; onCancel: () => void }) {
  const { title, tone, badge, words } = standing(view);
  const { plan, usage } = view;
  return (
    <SurfacePanel
      title="Your plan"
      headClassName="min-h-[57px]"
      bodyClassName="flex flex-col gap-xl px-xl py-lg"
      action={
        canCancel(view) ? (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Cancel plan
          </Button>
        ) : null
      }
    >
      <div>
        <div className="flex flex-wrap items-center gap-md">
          <p className="text-section-title text-ink">{title}</p>
          <StatusBadge tone={tone}>{badge}</StatusBadge>
        </div>
        <p className="mt-xs max-w-[70ch] text-body text-ink-secondary">{words}</p>
      </div>
      <DescriptionList>
        {plan ? (
          <Fact label={view.taxRate ? "Price, before GST" : "Price"}>
            {price(plan.price)} {PER[plan.cycle]}
          </Fact>
        ) : null}
        <Fact label="New cases this month">
          <Used used={usage.casesThisMonth} most={plan?.maxCasesPerMonth ?? null} />
        </Fact>
        <Fact label="Branches">
          <Used used={usage.branches} most={plan?.maxBranches ?? null} />
        </Fact>
        <Fact label="PDF reports">{view.reportsIncluded ? "Included" : "Not included"}</Fact>
      </DescriptionList>
    </SurfacePanel>
  );
}
