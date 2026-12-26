import Link from "next/link";
import type { ReactNode } from "react";

/**
 * An icon in a small, faint square at the end of a row, with its name in a
 * tip. `IconLink` goes somewhere; `IconAction` does something.
 *
 *     <IconLink href="/billing/…" label="View bill" icon={<Eye … />} />
 *     <IconAction onClick={…} label="Print bill" icon={<Printer … />} />
 *
 * The tip is drawn here instead of using `title`, which the browser delays
 * by about a second and never shows to a keyboard. It is `aria-hidden`
 * because the control already carries the label as its name.
 */
const SQUARE =
  "group relative inline-flex size-[28px] shrink-0 items-center justify-center rounded-sm " +
  "border transition-colors duration-fast disabled:cursor-wait disabled:opacity-50 ";

const TONES = {
  plain: "border-border text-ink-muted hover:border-border-strong hover:text-primary",
  /** The one action in a row worth noticing. It fills when pointed at. */
  primary: "border-transparent bg-primary-soft text-primary hover:bg-primary hover:text-surface",
};

function Tip({ label }: { label: string }) {
  return (
    <span
      aria-hidden="true"
      className={
        "pointer-events-none invisible absolute bottom-full left-1/2 z-10 mb-xs -translate-x-1/2 " +
        "rounded-md bg-ink px-sm py-xs text-caption whitespace-nowrap text-surface shadow-popover " +
        "group-hover:visible group-focus-visible:visible"
      }
    >
      {label}
    </span>
  );
}

export function IconLink({ label, icon, href }: { label: string; icon: ReactNode; href: string }) {
  return (
    <Link href={href} aria-label={label} className={SQUARE + TONES.plain}>
      {icon}
      <Tip label={label} />
    </Link>
  );
}

export function IconAction({
  label,
  icon,
  onClick,
  disabled = false,
  tone = "plain",
}: {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: keyof typeof TONES;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={SQUARE + TONES[tone]}
    >
      {icon}
      <Tip label={label} />
    </button>
  );
}

/** The next step for a row, in words: for where an icon would need learning. */
export const ROW_ACTION =
  "inline-flex h-[28px] shrink-0 items-center rounded-sm bg-primary-soft px-md text-small " +
  "font-medium whitespace-nowrap text-primary transition-colors duration-fast " +
  "hover:bg-primary hover:text-surface disabled:cursor-wait disabled:opacity-50";
