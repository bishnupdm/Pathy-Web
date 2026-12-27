"use client";

import { useMemo } from "react";
import {
  ArrowRight,
  Building2,
  Check,
  FlaskConical,
  ReceiptText,
  UsersRound,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";

import { appConfig } from "@/config/app";
import { useAuth } from "@/lib/auth-context";
import { collapsedStore, useCollapsed } from "@/lib/collapsed-preference";
import { QUICK_BILL_HREF } from "@/components/shell/quick-bill";
import { IconButton } from "@/components/ui/icon-button";
import { Confetti } from "./confetti";
import type { DashboardSummary } from "./types";

type Setup = NonNullable<DashboardSummary["setup"]>;

const STEPS: {
  key: keyof Setup;
  title: string;
  why: string;
  action: string;
  href: string;
  icon: LucideIcon;
}[] = [
  {
    key: "details",
    title: "Add your lab's details",
    why: "The address and phone number printed on bills and reports.",
    action: "Add details",
    href: "/settings/account",
    icon: Building2,
  },
  {
    key: "tests",
    title: "Add your tests",
    why: "One by one, or all together from a file.",
    action: "Add tests",
    href: "/master-data/tests",
    icon: FlaskConical,
  },
  {
    key: "team",
    title: "Add your team",
    why: "A sign-in for each person, and what they may do.",
    action: "Add a person",
    href: "/settings/members",
    icon: UsersRound,
  },
  {
    key: "firstCase",
    title: "Make your first bill",
    why: "Register a patient and choose their tests.",
    action: "Open Quick Bill",
    href: QUICK_BILL_HREF,
    icon: ReceiptText,
  },
];

/**
 * A new laboratory's welcome — docs/DESIGN.md §25.
 *
 * It starts with nothing in it, so the greeting is also the way in. The
 * server decides who sees it and ticks each step from the records themselves; it
 * stays, all ticked, until it is closed. Closing it is remembered in this browser.
 */
export function WelcomeCard({ setup }: { setup: Setup }) {
  const { user } = useAuth();
  const code = user?.activeTenant?.tenantCode ?? "";
  // One flag for each laboratory: somebody may own two.
  const store = useMemo(() => collapsedStore(`labman.welcome.${code}`, () => false), [code]);
  const [closed, close] = useCollapsed(store);
  if (closed) return null;

  const done = STEPS.filter((step) => setup[step.key]).length;
  const next = STEPS.find((step) => !setup[step.key])?.key;
  const firstName = user?.name?.trim().split(/\s+/)[0];

  return (
    <section
      aria-labelledby="welcome-title"
      className="@container relative isolate overflow-hidden rounded-xl bg-sidebar-deep bg-welcome"
    >
      <Confetti className="absolute top-0 right-0 -z-10 h-[84px] w-full mask-b-from-60% @2xl:h-full @2xl:w-[54%] @2xl:mask-none" />

      <IconButton
        label="Close this welcome"
        icon={<X className="size-4" />}
        onClick={close}
        className="absolute top-md right-md bg-surface focus-visible:outline-surface"
      />

      <div className="px-xl pt-[84px] @2xl:max-w-[60%] @2xl:px-xxl @2xl:pt-xxxl">
        <h2 id="welcome-title" className="text-page-title text-surface @2xl:text-display">
          Welcome to {appConfig.shortName}
          {firstName ? `, ${firstName}` : ""}
        </h2>
        <p className="mt-sm text-body text-surface">
          {done === STEPS.length
            ? "Your laboratory is ready. All four steps are done."
            : done === 0
              ? "Your laboratory is open. Four short steps and it is ready for patients."
              : `Your laboratory is open. ${String(done)} of ${String(STEPS.length)} steps done.`}{" "}
          <Link
            href="/getting-started"
            className="font-semibold underline underline-offset-4 focus-visible:outline-surface"
          >
            See the full guide
          </Link>
        </p>
      </div>

      <ol className="grid grid-cols-2 gap-md p-xl @2xl:p-xxl @2xl:pt-xxxl @4xl:grid-cols-4">
        {STEPS.map((step) => (
          <li key={step.key} className="flex">
            <Step step={step} done={setup[step.key]} next={step.key === next} />
          </li>
        ))}
      </ol>
    </section>
  );
}

function Step({
  step,
  done,
  next,
}: {
  step: (typeof STEPS)[number];
  done: boolean;
  /** The first one left, and the only one filled. */
  next: boolean;
}) {
  const Icon = done ? Check : step.icon;

  return (
    <Link
      href={step.href}
      className="flex w-full flex-col items-start gap-md rounded-lg bg-surface p-md shadow-popover transition-transform duration-default hover:-translate-y-0.5 focus-visible:outline-surface @md:p-lg"
    >
      <span
        aria-hidden="true"
        className={`flex size-[36px] shrink-0 items-center justify-center rounded-md ${
          done
            ? "bg-success-soft text-success"
            : next
              ? "bg-primary bg-button-gradient text-surface"
              : "bg-primary-soft text-primary"
        }`}
      >
        <Icon className="size-[18px]" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-xs">
        <span className="text-body font-semibold text-ink">{step.title}</span>
        <span className="text-small text-ink-secondary @max-md:hidden">{step.why}</span>
        {done ? (
          <span className="mt-auto text-small font-medium text-success">Done</span>
        ) : (
          <span className="mt-auto inline-flex items-center gap-xs text-small font-medium text-primary">
            {step.action}
            <ArrowRight aria-hidden="true" className="size-4" />
          </span>
        )}
      </span>
    </Link>
  );
}
