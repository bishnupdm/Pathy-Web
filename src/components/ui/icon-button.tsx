import type { ButtonHTMLAttributes, ReactNode } from "react";

/**
 * A button whose whole content is an icon — docs/DESIGN.md §19, §45.
 *
 * `label` is required and is not optional in spirit either: §45 says never
 * to hide a destructive action behind an unclear icon, and an icon with no
 * accessible name is unclear by construction. The label becomes both the
 * screen-reader name and the tooltip.
 *
 * Use it for toolbar affordances — close, collapse, overflow. A destructive
 * action keeps its word somewhere visible; an icon alone is not enough.
 */
export function IconButton({
  label,
  icon,
  size = "md",
  className = "",
  ...props
}: {
  label: string;
  icon: ReactNode;
  size?: "sm" | "md";
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "aria-label">) {
  return (
    <button
      {...props}
      type={props.type ?? "button"}
      aria-label={label}
      title={label}
      className={
        `inline-flex shrink-0 items-center justify-center rounded-md ` +
        `text-ink-muted transition-colors duration-fast ` +
        `hover:bg-surface-subtle hover:text-ink ` +
        `disabled:cursor-not-allowed disabled:opacity-50 ` +
        (size === "sm" ? "size-[28px] " : "size-[36px] ") +
        className
      }
    >
      {icon}
    </button>
  );
}
