"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { ArrowRight, Check, ChevronDown } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { useApi } from "@/lib/use-api";
import { Alert } from "@/components/ui/alert";
import { Answer } from "@/components/ui/answer";
import { LinkButton } from "@/components/ui/link-button";
import { PageHeader } from "@/components/ui/page-header";
import { Surface } from "@/components/ui/surface";
import { Confetti } from "@/features/dashboard/confetti";
import { PARTS, percentDone } from "./steps";
import type { Progress, Step, StepKey } from "./steps";

/**
 * From an empty laboratory to a first released report, and how far along it is —
 * docs/UI_IMPLEMENTATION_PLAN.md §BD.
 *
 * Nobody ticks anything: the server reads each step from the records, so coming
 * back here after a save shows it done and opens the next.
 */
export function GettingStarted() {
  const allowed = useAuth().can("tenant:manage");
  const progress = useApi<Progress>(allowed ? "/api/v1/dashboard/getting-started" : null);

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Getting started"
        description="Everything from your lab's details to your first report, one step at a time."
      />
      {allowed ? (
        <Answer of={progress} label="Loading your progress">
          {(data) => <Guide progress={data} />}
        </Answer>
      ) : (
        <Alert tone="info" title="No access to this guide">
          It is for the people who set the laboratory up. An administrator can give you access.
        </Alert>
      )}
    </div>
  );
}

function Guide({ progress }: { progress: Progress }) {
  const parts = PARTS.map((part) => ({
    ...part,
    steps: part.steps.filter((step) => progress[step.key] !== undefined),
  }));
  const steps = parts.flatMap((part) => part.steps);
  const next = steps.find((step) => !progress[step.key]);
  const done = steps.filter((step) => progress[step.key]).length;

  // Until somebody chooses, the open step is the next one, and moves on with it.
  const [chosen, choose] = useState<StepKey | "none">();
  const open = chosen ?? next?.key;

  return (
    <>
      <Overall done={done} of={steps.length} next={next} />
      {/* The whole way at a glance: both parts side by side where they fit. */}
      <div className="grid grid-cols-1 items-start gap-xl desktop:grid-cols-2">
        {parts.map((part, index) => (
          <PartCard
            key={part.title}
            id={`part-${String(index)}`}
            title={part.title}
            about={part.about}
            finished={part.steps.map((step) => progress[step.key] === true)}
          >
            {part.steps.map((step, place) => (
              <StepRow
                key={step.key}
                step={step}
                done={progress[step.key] === true}
                next={step === next}
                last={place === part.steps.length - 1}
                open={open === step.key}
                onToggle={() => {
                  choose(open === step.key ? "none" : step.key);
                }}
              />
            ))}
          </PartCard>
        ))}
      </div>
    </>
  );
}

/** How far along, and the one thing to do now. */
function Overall({ done, of, next }: { done: number; of: number; next: Step | undefined }) {
  const percent = percentDone(done, of);
  return (
    <section
      aria-label="Your progress"
      className="relative isolate flex flex-col gap-xl overflow-hidden rounded-xl bg-sidebar-deep bg-welcome p-xl tablet:flex-row tablet:items-center tablet:gap-xxxl tablet:p-xxl"
    >
      {/* Only once it is earned. */}
      {next ? null : (
        <Confetti className="absolute top-0 right-0 -z-10 h-[84px] w-1/2 mask-b-from-60% tablet:h-full tablet:mask-none" />
      )}
      <Ring percent={percent} />
      <div className="min-w-0 flex-1">
        <p className="text-small font-medium text-surface">
          {done} of {of} steps done
        </p>
        <h2 className="mt-xs text-page-title text-surface">
          {next ? `Next: ${lowerFirst(next.title)}` : "Your laboratory is up and running"}
        </h2>
        <p className="mt-xs max-w-[52ch] text-body text-surface">
          {next ? next.why : "Come back whenever you want to look a step up."}
        </p>
      </div>
      {next ? <StepLink step={next} onDark /> : null}
    </section>
  );
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

function Ring({ percent }: { percent: number }) {
  return (
    <div
      role="progressbar"
      aria-label="Steps done"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="relative size-[124px] shrink-0"
    >
      <svg aria-hidden="true" viewBox="0 0 124 124" className="size-full -rotate-90" fill="none">
        <circle cx="62" cy="62" r="55" strokeWidth="10" className="stroke-surface/20" />
        {/* A round end draws a dot even at nought. */}
        {percent > 0 ? (
          <circle
            cx="62"
            cy="62"
            r="55"
            strokeWidth="10"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${String(percent)} 100`}
            className="stroke-confetti-mint transition-[stroke-dasharray] duration-slow"
          />
        ) : null}
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center text-surface">
        <span className="text-metric">{percent}%</span>
        <span className="text-caption">complete</span>
      </span>
    </div>
  );
}

function PartCard({
  id,
  title,
  about,
  finished,
  children,
}: {
  id: string;
  title: string;
  about: string;
  /** One for each step, in order. */
  finished: readonly boolean[];
  children: ReactNode;
}) {
  return (
    <Surface as="section" aria-labelledby={id}>
      <div className="px-xl pt-xl">
        <div className="flex items-baseline justify-between gap-md">
          <h2 id={id} className="text-section-title text-ink">
            {title}
          </h2>
          <span className="shrink-0 text-small text-ink-secondary">
            {finished.filter(Boolean).length} of {finished.length} done
          </span>
        </div>
        <p className="mt-xs text-small text-ink-secondary">{about}</p>
        <div aria-hidden="true" className="mt-md flex gap-xs">
          {finished.map((done, place) => (
            <span
              key={place}
              className={`h-[5px] flex-1 rounded-pill ${done ? "bg-success" : "bg-primary-soft"}`}
            />
          ))}
        </div>
      </div>
      <ol className="p-md">{children}</ol>
    </Surface>
  );
}

function StepRow({
  step,
  done,
  next,
  last,
  open,
  onToggle,
}: {
  step: Step;
  done: boolean;
  next: boolean;
  /** Nothing below it in this part to lead to. */
  last: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const body = `step-${step.key}`;
  const Icon = done ? Check : step.icon;
  return (
    <li className={`relative rounded-lg ${open ? "bg-surface-subtle" : ""}`}>
      {/* From this circle to the next, green once this one is behind you. */}
      {last ? null : (
        <span
          aria-hidden="true"
          className={`absolute top-[52px] -bottom-[8px] left-[27px] w-[2px] ${done ? "bg-success/40" : "bg-border"}`}
        />
      )}
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={body}
          onClick={onToggle}
          className="flex w-full items-center gap-md rounded-lg p-sm text-left transition-colors duration-fast hover:bg-surface-subtle"
        >
          <span
            aria-hidden="true"
            className={`relative flex size-[40px] shrink-0 items-center justify-center rounded-pill ${
              done
                ? "bg-success text-surface"
                : next
                  ? "bg-primary bg-button-gradient text-surface"
                  : "bg-primary-soft text-primary"
            }`}
          >
            <Icon className="size-[18px]" />
          </span>
          <span
            className={`min-w-0 flex-1 text-body font-semibold ${done ? "text-ink-secondary" : "text-ink"}`}
          >
            {step.title}
          </span>
          {done ? (
            <span className="text-small font-medium text-success">Done</span>
          ) : next ? (
            <span className="rounded-pill bg-primary px-sm py-[2px] text-caption font-semibold text-surface">
              Next
            </span>
          ) : null}
          <ChevronDown
            aria-hidden="true"
            className={`mr-xs size-4 shrink-0 text-ink-muted transition-transform duration-fast ${open ? "rotate-180" : ""}`}
          />
        </button>
      </h3>
      {/* 60px: under the title, past the circle. */}
      <div id={body} hidden={!open} className="pr-lg pb-lg pl-[60px]">
        <p className="text-body text-ink-secondary">{step.why}</p>
        <ol className="mt-md mb-lg flex list-decimal flex-col gap-sm pl-lg text-body text-ink marker:font-semibold marker:text-primary">
          {step.how.map((line) => (
            <li key={line} className="pl-xs">
              {line}
            </li>
          ))}
        </ol>
        <StepLink step={step} />
      </div>
    </li>
  );
}

/** The way to the screen, or whom to ask when this person may not use it. */
function StepLink({ step, onDark = false }: { step: Step; onDark?: boolean }) {
  const { can } = useAuth();
  if (!can(step.permission)) {
    return (
      <p className={`text-small ${onDark ? "max-w-[220px] text-surface" : "text-ink-secondary"}`}>
        You do not have access to this one. Ask the account owner to do it.
      </p>
    );
  }
  return (
    <LinkButton
      href={step.href}
      className={
        onDark ? "shrink-0 self-start focus-visible:outline-surface tablet:self-center" : ""
      }
    >
      {step.action}
      <ArrowRight aria-hidden="true" className="size-4" />
    </LinkButton>
  );
}
