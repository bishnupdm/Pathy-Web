import type { ReactNode } from "react";

import type { StatusTone, SyncTone } from "@/styles/tokens";

/**
 * Compact status indicator — docs/DESIGN.md §6, §7, §74.
 *
 * Status is never communicated by colour alone: the label text is always
 * rendered, and the leading glyph is decorative (`aria-hidden`) so screen
 * readers announce the label only.
 *
 * Business status (`tone`) and synchronisation status (`syncTone`) use
 * separate palettes on purpose — they must never be merged into one badge
 * (docs/PRD.md §16, docs/ARCHITECTURE.md §19). The prop types are mutually
 * exclusive, which is what makes that structural rather than a convention:
 * one badge *cannot* express both.
 *
 * ## Classes, not inline styles
 *
 * The palette used to be read from `styles/tokens` and applied through a
 * `style` object. That worked, but an inline style cannot carry a hover or
 * focus state, so a badge could never become a filter chip or a button. The
 * token values are identical — these classes resolve to the same custom
 * properties — and now a variant can add behaviour.
 */
/**
 * Foreground and background are separate maps rather than one class string,
 * because the `dot` variant needs the ink without the fill. Composing them
 * and then trying to cancel the fill with `bg-transparent` would depend on
 * which rule Tailwind happened to emit last.
 *
 * Exported because `Statement` is a second surface in this same palette —
 * a business fact stated in a block rather than a pill — and two copies of
 * the mapping would let a rejected badge and a rejected statement drift to
 * different reds. The feedback palette (`Alert`) is deliberately not
 * reachable from here: the two vocabularies are never merged (docs/PRD.md
 * §16, docs/DESIGN.md §6, §7).
 */
export const TONE_FG: Record<StatusTone, string> = {
  neutral: "text-status-neutral-fg",
  pending: "text-status-pending-fg",
  processing: "text-status-processing-fg",
  submitted: "text-status-submitted-fg",
  verification: "text-status-verification-fg",
  verified: "text-status-verified-fg",
  completed: "text-status-completed-fg",
  rejected: "text-status-rejected-fg",
  cancelled: "text-status-cancelled-fg",
};

export const TONE_BG: Record<StatusTone, string> = {
  neutral: "bg-status-neutral-bg",
  pending: "bg-status-pending-bg",
  processing: "bg-status-processing-bg",
  submitted: "bg-status-submitted-bg",
  verification: "bg-status-verification-bg",
  verified: "bg-status-verified-bg",
  completed: "bg-status-completed-bg",
  rejected: "bg-status-rejected-bg",
  cancelled: "bg-status-cancelled-bg",
};

const SYNC_FG: Record<SyncTone, string> = {
  offline: "text-sync-offline-fg",
  syncing: "text-sync-syncing-fg",
  synced: "text-sync-synced-fg",
  error: "text-sync-error-fg",
  conflict: "text-sync-conflict-fg",
};

const SYNC_BG: Record<SyncTone, string> = {
  offline: "bg-sync-offline-bg",
  syncing: "bg-sync-syncing-bg",
  synced: "bg-sync-synced-bg",
  error: "bg-sync-error-bg",
  conflict: "bg-sync-conflict-bg",
};

export const TONE_GLYPH: Record<StatusTone, string> = {
  neutral: "○",
  pending: "○",
  processing: "●",
  submitted: "●",
  verification: "!",
  verified: "✓",
  completed: "✓",
  rejected: "!",
  cancelled: "✕",
};

const SYNC_GLYPH: Record<SyncTone, string> = {
  offline: "●",
  syncing: "●",
  synced: "✓",
  error: "!",
  conflict: "!",
};

interface CommonProps {
  children: ReactNode;
  /** `sm` for inside a dense table row. */
  size?: "sm" | "md";
  /**
   * `dot` drops the pill and shows only the marker and the label, for use
   * where the surrounding column already supplies the context. The label
   * text is still rendered — that is not negotiable (§6).
   */
  variant?: "pill" | "dot";
}

type StatusBadgeProps =
  | ({ tone: StatusTone; syncTone?: never } & CommonProps)
  | ({ syncTone: SyncTone; tone?: never } & CommonProps);

export function StatusBadge({
  tone,
  syncTone,
  children,
  size = "md",
  variant = "pill",
}: StatusBadgeProps) {
  const fg = tone ? TONE_FG[tone] : SYNC_FG[syncTone];
  const bg = tone ? TONE_BG[tone] : SYNC_BG[syncTone];
  const glyph = tone ? TONE_GLYPH[tone] : SYNC_GLYPH[syncTone];

  if (variant === "dot") {
    return (
      <span className="inline-flex items-center gap-xs text-caption whitespace-nowrap text-ink">
        {/* Only the glyph is tinted. The label stays in ordinary ink so it
            is legible against whatever surface the row happens to have —
            the status fg colours are checked against their own soft
            backgrounds, not against an arbitrary one. */}
        <span aria-hidden="true" className={fg}>
          {glyph}
        </span>
        {children}
      </span>
    );
  }

  return (
    <span
      className={
        "inline-flex items-center gap-xs rounded-pill text-caption font-medium whitespace-nowrap " +
        (size === "sm" ? "px-sm py-0.5 " : "px-sm py-xs ") +
        `${bg} ${fg}`
      }
    >
      <span aria-hidden="true">{glyph}</span>
      {children}
    </span>
  );
}
