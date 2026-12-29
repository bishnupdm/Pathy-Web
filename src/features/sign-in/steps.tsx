import { Check } from "lucide-react";
import type { ReactNode } from "react";

export interface Step {
  title: string;
  /** Said under the step that is happening now, and wherever else it helps. */
  note?: ReactNode;
}

/**
 * Where somebody has got to, on a screen with nothing to fill in: what is
 * done, what is happening now, and what comes after. `now` counts from 0.
 */
export function Steps({ steps, now }: { steps: readonly Step[]; now: number }) {
  return (
    <div role="status" className="mb-md">
      <ol className="flex flex-col">
        {steps.map((step, index) => {
          const done = index < now;
          const current = index === now;
          const last = index === steps.length - 1;
          return (
            <li
              key={step.title}
              aria-current={current ? "step" : undefined}
              className={`relative flex gap-lg ${last ? "" : "pb-xl"}`}
            >
              {last ? null : (
                <span
                  aria-hidden="true"
                  className={`absolute top-[28px] bottom-0 left-[13px] w-[2px] ${done ? "bg-primary" : "bg-border"}`}
                />
              )}
              <span
                aria-hidden="true"
                className={`flex size-[28px] shrink-0 items-center justify-center rounded-pill ${
                  done
                    ? "bg-primary text-surface"
                    : current
                      ? "border-2 border-primary bg-primary-soft"
                      : "border-2 border-border bg-surface"
                }`}
              >
                {done ? <Check className="size-4" strokeWidth={3} /> : null}
                {current ? <span className="size-[10px] rounded-pill bg-primary" /> : null}
              </span>
              <div className="min-w-0 flex-1 pt-px">
                <p
                  className={`text-prose ${current ? "font-semibold text-ink" : "text-ink-secondary"}`}
                >
                  {step.title}
                  {done ? <span className="sr-only-label"> (done)</span> : null}
                </p>
                {step.note ? (
                  <p className="mt-xs text-body wrap-anywhere text-ink-secondary">{step.note}</p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** An address inside a sentence, where a mistyped one has to be noticed. */
export function Address({ children }: { children: string }) {
  return <strong className="font-semibold text-ink">{children}</strong>;
}

/** Set up, and not open yet: said after signing up, and again on signing in. */
export function ApprovalSteps({ email }: { email: string }) {
  return (
    <Steps
      now={1}
      steps={[
        { title: "Your laboratory is set up" },
        {
          title: "We check and approve it",
          note: (
            <>
              We will email you at <Address>{email}</Address> as soon as this is done.
            </>
          ),
        },
        { title: "You sign in and start work", note: "Your free trial starts then, not before." },
      ]}
    />
  );
}
