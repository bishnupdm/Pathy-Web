import type { ReactNode } from "react";

import type { StatusTone } from "@/styles/tokens";
import { TONE_BG, TONE_FG, TONE_GLYPH } from "@/components/status-badge";

/**
 * A business fact, stated in a block — docs/DESIGN.md §6.
 *
 * ## Why this is not an `Alert`
 *
 * `Alert` is the **feedback** palette: info, success, warning, error. It
 * answers "what happened to the thing you just did". A rejected specimen is
 * not feedback — nobody reading it did anything wrong, and nothing failed.
 * It is the operational state of a tube, and it belongs in the
 * **business-status** palette that `StatusBadge` already uses
 * (docs/UI_IMPLEMENTATION_PLAN.md §R.2 A-4, UI-16 task 6).
 *
 * The two palettes are never merged into one component (docs/PRD.md §16,
 * docs/DESIGN.md §6, §7). Keeping them in two components is what makes that
 * structural rather than a convention somebody has to remember: a
 * `Statement` *cannot* be toned `error`, and an `Alert` *cannot* be toned
 * `rejected`. The type system refuses both.
 *
 * It matters in practice. A rejected specimen rendered in the error palette
 * reads as a software fault, and the receptionist's response to a software
 * fault is to try again rather than to draw another tube.
 *
 * ## Announcement
 *
 * `role="status"` throughout, never `role="alert"`. A statement describes
 * state that was already true when the page opened, so it waits for a pause
 * rather than interrupting — and unlike `Alert`'s `error`, nothing here is
 * urgent in the sense that word has for a screen reader.
 */
export function Statement({
  tone,
  title,
  children,
  action,
  className = "",
}: {
  tone: StatusTone;
  /** Optional heading. Without one the body carries the whole statement. */
  title?: string;
  children: ReactNode;
  /** A single way onward — "See the replacement", "Draw a replacement". */
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={`flex items-start gap-md rounded-md px-md py-sm ${TONE_BG[tone]} ${className}`}
    >
      {/* Decorative: the state is carried by the words, and §6 forbids
          relying on colour or a glyph alone. The glyph is the badge's own,
          so a rejection looks like a rejection wherever it is said. */}
      <span aria-hidden="true" className={`mt-[2px] shrink-0 text-caption ${TONE_FG[tone]}`}>
        {TONE_GLYPH[tone]}
      </span>

      <div className="min-w-0 flex-1 text-ink">
        {title ? <p className={`text-body font-semibold ${TONE_FG[tone]}`}>{title}</p> : null}
        <div className={`text-small ${title ? "mt-xs" : ""}`}>{children}</div>
      </div>

      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
