import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import type { ComponentType, ReactNode } from "react";

/**
 * A persistent message in the flow of a page — docs/DESIGN.md §49, §46.
 *
 * Replaces the hand-rolled `rounded-sm bg-error-soft px-md py-sm text-small
 * text-error` paragraph written out in roughly fifteen screens, so that an
 * error looks the same wherever it comes from.
 *
 * ## Alert or toast
 *
 * An alert is state the reader must act on and it stays until resolved. A
 * toast confirms something that already succeeded and goes away. §46 is
 * explicit that an error requiring action must not disappear on its own, so
 * a server refusal belongs here, not in a toast.
 *
 * `error` announces itself (`role="alert"`); the quieter tones use
 * `role="status"`, which waits for a pause rather than interrupting.
 */
type Tone = "info" | "success" | "warning" | "error";

const TONES: Record<Tone, { surface: string; icon: ComponentType<{ className?: string }> }> = {
  info: { surface: "bg-info-soft text-info", icon: Info },
  success: { surface: "bg-success-soft text-success", icon: CheckCircle2 },
  warning: { surface: "bg-warning-soft text-warning", icon: AlertTriangle },
  error: { surface: "bg-error-soft text-error", icon: XCircle },
};

export function Alert({
  tone = "info",
  title,
  children,
  action,
  className = "",
}: {
  tone?: Tone;
  /** Optional heading. Without one the body carries the whole message. */
  title?: string;
  children: ReactNode;
  /** A single recovery action — Retry, Review, Clear filters (§81). */
  action?: ReactNode;
  className?: string;
}) {
  const { surface, icon: Icon } = TONES[tone];

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex items-start gap-md rounded-md px-md py-sm ${surface} ${className}`}
    >
      {/* Decorative: the tone is already carried by the words, and §6 forbids
          relying on colour or an icon alone. */}
      <Icon aria-hidden="true" className="mt-[2px] size-4 shrink-0" />

      {/* The action goes under the words where there is no room beside them, as on
          a phone. */}
      <div className="flex min-w-0 flex-1 flex-wrap items-start gap-x-md gap-y-sm">
        <div className="min-w-0 grow basis-48">
          {title ? <p className="text-body font-semibold">{title}</p> : null}
          <div className={`text-small ${title ? "mt-xs" : ""}`}>{children}</div>
        </div>

        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
    </div>
  );
}
