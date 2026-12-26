import type { ElementType, ReactNode } from "react";

/**
 * A panel, at one of four levels — docs/DESIGN.md §12 ("Surface Levels").
 *
 * The application previously had exactly one treatment —
 * `rounded-lg border border-border bg-surface` — applied to tiles, tables,
 * filter rows, list items and totals alike, so the eye had no entry point
 * and §84's "a bordered box around every section" was unavoidable.
 *
 * Four levels, and the rule that makes them legible: **a surface takes a
 * border or a shadow, never both.**
 */
type Level = "flat" | "outline" | "raised" | "band";

const LEVELS: Record<Level, string> = {
  /** Nested inside another panel, which already drew the edge. */
  flat: "bg-surface",
  /** The default panel. */
  outline: "bg-surface border border-border rounded-xl",
  /** Lifts off the canvas — dashboard tiles, popovers. No border. */
  raised: "bg-surface shadow-card rounded-xl",
  /** An inset band: totals, summaries, sub-headers. No border. */
  band: "bg-surface-subtle rounded-xl",
};

const PADDING = {
  none: "",
  sm: "px-lg py-md",
  md: "px-xl py-lg",
  lg: "px-xxl py-xl",
} as const;

export function Surface({
  level = "outline",
  padding = "none",
  as: Tag = "div",
  className = "",
  children,
  ...rest
}: {
  level?: Level;
  padding?: keyof typeof PADDING;
  /** `section`, `article` or `aside` where the content warrants a landmark. */
  as?: ElementType;
  className?: string;
  children: ReactNode;
} & Record<string, unknown>) {
  return (
    <Tag {...rest} className={`${LEVELS[level]} ${PADDING[padding]} ${className}`}>
      {children}
    </Tag>
  );
}

/**
 * A panel with a titled head and a body — the shape the dashboard's queue
 * lists, the order detail's sections and the invoice's charge block all
 * build by hand today.
 *
 * The head is a flex row rather than a grid so that `action` can be a link,
 * a button or a badge without the component knowing which.
 */
export function SurfacePanel({
  title,
  titleId,
  action,
  level = "outline",
  className = "",
  headClassName = "",
  bodyClassName = "",
  children,
}: {
  title: ReactNode;
  /** Wire this to the section's `aria-labelledby` where one is wanted. */
  titleId?: string;
  action?: ReactNode;
  level?: Level;
  className?: string;
  /** A fixed height, where a neighbour's head holds a button and this one may not. */
  headClassName?: string;
  bodyClassName?: string;
  children: ReactNode;
}) {
  return (
    <Surface level={level} className={`overflow-hidden ${className}`}>
      <div
        className={`flex items-center justify-between gap-md border-b border-border px-xl py-md ${headClassName}`}
      >
        <h3 id={titleId} className="text-card-title text-ink">
          {title}
        </h3>
        {action}
      </div>
      <div className={bodyClassName}>{children}</div>
    </Surface>
  );
}
