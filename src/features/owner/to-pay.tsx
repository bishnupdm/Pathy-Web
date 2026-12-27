"use client";

import { useEffect, useRef } from "react";

import { formatDay, formatDecimal } from "@/lib/format";
import { formatMoney, toMinorUnits } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { SurfacePanel } from "@/components/ui/surface";
import type { PlanView, PlatformInvoice } from "./types";
import { PAID, PER } from "./words";

const some = (amount: string): boolean => toMinorUnits(amount) > 0n;

/** Every figure is the server's, so that this and the payment page agree. */
export function ToPay({
  view,
  due,
  opened,
  paying,
  busy,
  onPay,
  onDrop,
}: {
  view: PlanView;
  due: PlatformInvoice;
  /** They have just chosen this, further down the page. */
  opened: boolean;
  paying: boolean;
  busy: boolean;
  onPay: () => void;
  /** Where giving it up leaves things as they were. */
  onDrop: (() => void) | null;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (opened) panel.current?.focus();
  }, [opened, due.id]);

  const now = due.startsWhenPaid || view.stage === "NONE" || view.stage === "RESTRICTED";
  const { email, phone } = view.seller;
  return (
    <div ref={panel} tabIndex={-1} className="scroll-mt-xl rounded-xl outline-none">
      <SurfacePanel
        title="To pay"
        className="border-primary! ring-1 ring-primary"
        bodyClassName="grid gap-xl px-xl py-lg tablet:grid-cols-2"
      >
        <dl className="grid grid-cols-[1fr_auto] gap-x-lg gap-y-sm text-body text-ink">
          <Line label={`${due.planName}, ${PAID[due.cycle]}`} amount={formatMoney(due.price)} />
          {some(due.credit) ? (
            <Line label="Less what is unused of your plan" amount={`−${formatMoney(due.credit)}`} />
          ) : null}
          {some(due.igst) ? (
            <Line label={`IGST, ${rate(due)}`} amount={formatMoney(due.igst)} />
          ) : some(due.cgst) ? (
            <>
              <Line label={`CGST, half of ${rate(due)}`} amount={formatMoney(due.cgst)} />
              <Line label={`SGST, half of ${rate(due)}`} amount={formatMoney(due.sgst)} />
            </>
          ) : null}
          <div className="col-span-2 border-t border-border" />
          <Line label="Total" amount={formatMoney(due.total)} strong />
        </dl>

        <div className="flex flex-col items-start gap-md">
          <p className="text-body text-ink-secondary">
            {now
              ? `It covers ${PER[due.cycle]} from the moment you pay.`
              : `It covers ${PER[due.cycle]} from ${formatDay(view.coveredUntil)}, so paying early loses nothing.`}
          </p>
          {view.payOnline ? (
            <>
              <div className="flex flex-wrap gap-md">
                <Button
                  variant="primary"
                  loading={paying}
                  loadingLabel="Opening the payment page…"
                  disabled={busy}
                  onClick={onPay}
                >
                  Pay {formatMoney(due.total)}
                </Button>
                {onDrop ? (
                  <Button variant="ghost" disabled={busy} onClick={onDrop}>
                    Not now
                  </Button>
                ) : null}
              </div>
              <p className="text-small text-ink-muted">
                Opens Razorpay, where you can pay by UPI, card or net banking.
              </p>
            </>
          ) : (
            <p className="text-body text-ink">
              Paying online is not set up yet. To pay another way, contact{" "}
              {[email, phone].filter(Boolean).join(" or ") || "us"}.
            </p>
          )}
        </div>
      </SurfacePanel>
    </div>
  );
}

const rate = (due: PlatformInvoice): string => `${formatDecimal(due.taxRate)}%`;

function Line({ label, amount, strong }: { label: string; amount: string; strong?: boolean }) {
  return (
    <>
      <dt className={strong ? "font-semibold" : "text-ink-secondary"}>{label}</dt>
      <dd className={`text-right tabular-nums ${strong ? "font-semibold" : ""}`}>{amount}</dd>
    </>
  );
}
