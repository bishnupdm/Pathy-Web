import type { StatusTone } from "@/styles/tokens";
import { formatDay } from "@/lib/format";
import { toMinorUnits } from "@/lib/money";
import type { Offer, Plan, PlanView, PlatformInvoice } from "./types";
import { PAID } from "./words";

/** The server charges for the next period this long before the last one ends. */
const RENEWAL_MS = 7 * 24 * 60 * 60 * 1000;

const isFree = (amount: string): boolean => toMinorUnits(amount) === 0n;

/** What is waiting to be paid. There is never more than one. */
export const dueOf = (view: PlanView): PlatformInvoice | undefined =>
  view.invoices.find((invoice) => invoice.status === "DUE");

/** Whether there is a paid plan running that could be stopped. */
export const canCancel = ({ plan, cancelled }: PlanView): boolean =>
  plan !== null && !cancelled && !isFree(plan.price);

/** Where the laboratory stands with paying, in words. */
export function standing(view: PlanView): {
  title: string;
  tone: StatusTone;
  badge: string;
  words: string;
} {
  const { stage, plan, cancelled, next } = view;
  const ends = formatDay(view.coveredUntil);
  const title = plan ? `${plan.name}, ${PAID[plan.cycle]}` : "Free trial";

  if (!view.onSale) {
    return {
      title: plan ? title : "No plan needed yet",
      tone: "neutral",
      badge: "Free for now",
      words: "Plans are not on sale yet, so there is nothing to pay.",
    };
  }
  if (stage === "NONE") {
    return {
      title: "No plan",
      tone: "neutral",
      badge: "Nothing to pay",
      words: "This laboratory has no end date, so nothing stops if you never choose a plan.",
    };
  }
  if (stage === "TRIAL") {
    return {
      title,
      tone: "processing",
      badge: "Trial",
      words: `It ends on ${ends}. ${
        dueOf(view) ? "Pay for the plan you chose" : "Choose a plan"
      } to carry on without a break.`,
    };
  }
  if (stage === "ACTIVE") {
    const until = `${plan && isFree(plan.price) ? "Free" : "Paid"} until ${ends}`;
    return {
      title,
      tone: cancelled ? "neutral" : "completed",
      badge: cancelled ? "Cancelled" : "Active",
      words: cancelled
        ? `${until}, and it will not renew. New cases stop on that day.`
        : next
          ? `${until}. Then it changes to ${next.name}, ${PAID[next.cycle]}.`
          : `${until}.`,
    };
  }

  const ended = plan ? `It ran out on ${ends}` : `It ended on ${ends}`;
  return stage === "DUE"
    ? {
        title,
        tone: "verification",
        badge: "Payment late",
        words: `${ended}. From ${formatDay(view.restrictedFrom)}, new cases cannot be added until ${
          plan ? "it is paid" : "you choose a plan"
        }. Everything else keeps working.`,
      }
    : {
        title,
        tone: "rejected",
        badge: "New cases paused",
        words: `${ended}, so new cases cannot be added. Results, reports and bills still work. ${
          plan ? "Pay" : "Choose a plan"
        } to start again.`,
      };
}

/** What one plan's card offers: words, or something to press. */
export type Step =
  { says: string } | { label: string; main?: boolean; confirm?: boolean; note?: string };

export function stepFor(view: PlanView, plan: Plan, offer: Offer): Step {
  const due = dueOf(view);
  const ends = formatDay(view.coveredUntil);
  if (due?.planName === plan.name && due.cycle === offer.cycle) {
    return { says: "Waiting for your payment" };
  }
  switch (offer.starts) {
    case "BUY":
      return { label: `Choose ${plan.name}`, main: true };
    case "TODAY":
      return {
        label: `Upgrade to ${plan.name}`,
        main: true,
        note: isFree(offer.credit) ? undefined : "Less what is unused of the plan you have.",
      };
    case "NEXT":
      return view.next?.name === plan.name && view.next.cycle === offer.cycle
        ? { says: `Starts on ${ends}` }
        : { label: `Change to ${plan.name}`, confirm: true, note: `From ${ends}.` };
    case "CURRENT":
      if (view.cancelled && view.stage === "ACTIVE") return { label: `Keep ${plan.name}` };
      if (view.next || due) return { label: `Stay on ${plan.name}` };
      // Asking for it makes the charge, for one whose turn has not come round yet.
      return !isFree(offer.price) &&
        (view.stage !== "ACTIVE" || Date.parse(view.coveredUntil ?? "") - Date.now() < RENEWAL_MS)
        ? { label: `Renew ${plan.name}`, main: true }
        : { says: "Your plan" };
  }
}
