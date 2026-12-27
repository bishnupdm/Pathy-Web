"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { apiData } from "@/lib/api-client";
import { formatDay } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Answer } from "@/components/ui/answer";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { reasonOf } from "@/features/profile/steps";
import { BillingDetailsFirst, BillingDetailsPanel } from "./billing-details";
import { PlanChoice } from "./plan-choice";
import { PlanInvoices } from "./plan-invoices";
import { PlanStatus } from "./plan-status";
import { dueOf } from "./plan-steps";
import { ToPay } from "./to-pay";
import type { Offer, Plan, PlanView } from "./types";
import { allows, counted, PER, price } from "./words";

const PATH = "/api/v1/account/plan";

interface Choice {
  plan: Plan;
  offer: Offer;
}

/**
 * What the laboratory pays for (docs/SAAS_PLAN.md §5).
 *
 * Choosing makes a charge and changes nothing else, so nothing asks "are you
 * sure" before it: the exact figures come next, and paying is a second press.
 * What takes effect without paying does ask.
 */
export function PlanAndPayments() {
  const answer = useApi<PlanView>(PATH);
  const { replace, reload } = answer;
  const toast = useToast();

  /** What is on its way: a plan's id, or what is being done. */
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const [needsDetails, setNeedsDetails] = useState<Choice | null>(null);
  const [confirming, setConfirming] = useState<Choice | "cancel" | null>(null);

  const show = useCallback((view: PlanView) => replace(() => view), [replace]);

  const ask = async (what: string, path: string, body?: object): Promise<PlanView | null> => {
    setBusy(what);
    setError(null);
    try {
      const view = await apiData<PlanView>(`${PATH}/${path}`, { method: "POST", body });
      show(view);
      return view;
    } catch (caught) {
      setError(reasonOf(caught));
      return null;
    } finally {
      setBusy(null);
    }
  };

  const choose = async ({ plan, offer }: Choice): Promise<void> => {
    const view = await ask(plan.id, "choose", { planId: plan.id, cycle: offer.cycle });
    if (!view) return;
    setConfirming(null);
    if (dueOf(view)) setOpened(true);
    else toast.success("Your plan is saved");
  };

  const pay = async (): Promise<void> => {
    setBusy("pay");
    setError(null);
    try {
      const { url } = await apiData<{ url: string }>(`${PATH}/pay`, { method: "POST" });
      // Left busy: this page is on its way out.
      window.location.assign(url);
    } catch (caught) {
      setError(reasonOf(caught));
      setBusy(null);
    }
  };

  // The browser's Back button can bring this page back exactly as it was left.
  useEffect(() => {
    const back = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setBusy(null);
      reload();
    };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, [reload]);

  return (
    <>
      <Returned onAnswer={show} />
      {error && confirming === null ? <Alert tone="error">{error}</Alert> : null}
      <Answer of={answer} label="Loading your plan">
        {(view) => {
          const due = dueOf(view);
          const { plan } = view;
          return (
            <>
              <PlanStatus
                view={view}
                onCancel={() => {
                  setError(null);
                  setConfirming("cancel");
                }}
              />
              {due ? (
                <ToPay
                  view={view}
                  due={due}
                  opened={opened}
                  paying={busy === "pay"}
                  busy={busy !== null}
                  onPay={() => void pay()}
                  onDrop={
                    plan === null
                      ? () => void ask("drop", "cancel")
                      : due.startsWhenPaid
                        ? () => void ask("drop", "choose", { planId: plan.id, cycle: plan.cycle })
                        : null
                  }
                />
              ) : null}
              {view.onSale ? (
                <PlanChoice
                  view={view}
                  busy={busy}
                  onChoose={(chosen, offer, confirm) => {
                    const choice = { plan: chosen, offer };
                    setError(null);
                    setOpened(false);
                    if (view.details === null) setNeedsDetails(choice);
                    else if (confirm) setConfirming(choice);
                    else void choose(choice);
                  }}
                />
              ) : null}
              <BillingDetailsPanel view={view} onSaved={show} />
              <PlanInvoices invoices={view.invoices} />

              {needsDetails ? (
                <BillingDetailsFirst
                  view={view}
                  onClose={() => setNeedsDetails(null)}
                  onSaved={(saved) => {
                    show(saved);
                    setNeedsDetails(null);
                    if (needsDetails.offer.starts === "NEXT") setConfirming(needsDetails);
                    else void choose(needsDetails);
                  }}
                />
              ) : null}
              {confirming === "cancel" ? (
                <ConfirmDialog
                  open
                  title={`Cancel ${plan?.name ?? "the plan"}?`}
                  consequence={
                    view.stage === "ACTIVE"
                      ? `It is paid until ${formatDay(view.coveredUntil)} and works until then. After that, new cases cannot be added. Nothing is deleted, and you can choose a plan again at any time.`
                      : "New cases cannot be added from now on. Nothing is deleted, and you can choose a plan again at any time."
                  }
                  confirmLabel="Cancel plan"
                  cancelLabel="Keep plan"
                  tone="destructive"
                  busy={busy === "cancel"}
                  busyLabel="Cancelling…"
                  error={error}
                  onClose={() => setConfirming(null)}
                  onConfirm={() =>
                    void ask("cancel", "cancel").then((saved) => {
                      if (saved) setConfirming(null);
                    })
                  }
                />
              ) : confirming ? (
                <ConfirmDialog
                  open
                  title={`Change to ${confirming.plan.name}?`}
                  consequence={`You keep ${plan?.name ?? "what you have"} until ${formatDay(view.coveredUntil)}. After that it is ${price(confirming.offer.price)} ${PER[confirming.offer.cycle]}${view.taxRate ? " before GST" : ""}.`}
                  confirmLabel="Change plan"
                  busy={busy === confirming.plan.id}
                  busyLabel="Saving…"
                  error={error}
                  onClose={() => setConfirming(null)}
                  onConfirm={() => void choose(confirming)}
                >
                  <ul className="flex list-disc flex-col gap-xs pl-xl text-body text-ink-secondary">
                    {allows(confirming.plan).map(({ words }) => (
                      <li key={words}>{words}</li>
                    ))}
                  </ul>
                  {confirming.plan.maxBranches !== null &&
                  view.usage.branches > confirming.plan.maxBranches ? (
                    <p className="text-body text-ink">
                      You have {counted(view.usage.branches, "branch", "branches")} now. You keep
                      them, and cannot add another.
                    </p>
                  ) : null}
                </ConfirmDialog>
              ) : null}
            </>
          );
        }}
      </Answer>
    </>
  );
}

/**
 * Back from the payment page, which adds `?paid=1`. The payment company tells
 * the server, and may not have yet, so the server is told to ask.
 */
function Returned({ onAnswer }: { onAnswer: (view: PlanView) => void }) {
  const back = useSearchParams().has("paid");
  const router = useRouter();
  const asked = useRef(false);
  const [state, setState] = useState<"checking" | "paid" | "waiting" | null>(null);

  const check = async (): Promise<void> => {
    setState("checking");
    try {
      const view = await apiData<PlanView>(`${PATH}/check`, { method: "POST" });
      onAnswer(view);
      setState(dueOf(view) ? "waiting" : "paid");
    } catch {
      setState("waiting");
    }
  };

  useEffect(() => {
    if (!back || asked.current) return;
    asked.current = true;
    // Out of the address, so that a reload does not thank them again.
    router.replace("/settings/plan");
    void check();
  });

  if (state === null) return null;
  if (state === "checking") return <Alert tone="info">Checking your payment…</Alert>;
  if (state === "paid") {
    return (
      <Alert tone="success" title="Payment received">
        Thank you. Your invoice is below, and we have emailed you.
      </Alert>
    );
  }
  return (
    <Alert
      tone="warning"
      title="We have not heard about your payment yet"
      action={
        <Button size="sm" onClick={() => void check()}>
          Check again
        </Button>
      }
    >
      If money left your account, do not pay again. This usually takes a minute.
    </Alert>
  );
}
