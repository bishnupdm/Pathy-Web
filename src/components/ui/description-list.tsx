import type { ReactNode } from "react";

/**
 * A grid of labelled facts — docs/DESIGN.md §24, §27.
 *
 * The identity block at the head of a patient, a sample, an order, an
 * invoice, a result sheet and a report. Six screens each declare a private
 * `function Detail({ label, children })` and wrap it in their own grid.
 *
 * A real `<dl>`, so the label and its value are associated rather than
 * merely adjacent — which is what lets a screen reader say "Collected,
 * 14:20 by R. Nair" instead of reading two unrelated fragments.
 *
 * An absent value is an em dash, never a blank cell: blank reads as a
 * rendering fault, and these grids are frequently photographed as evidence.
 */
export function DescriptionList({
  columns = 4,
  children,
  className = "",
}: {
  /** Columns at desktop. Halves at tablet, single column on a phone. */
  columns?: 2 | 3 | 4;
  children: ReactNode;
  className?: string;
}) {
  const desktop = {
    2: "desktop:grid-cols-2",
    3: "desktop:grid-cols-3",
    4: "desktop:grid-cols-4",
  }[columns];

  return <dl className={`grid gap-lg tablet:grid-cols-2 ${desktop} ${className}`}>{children}</dl>;
}

export function Fact({
  label,
  children,
  /** Monospace for identifiers — a barcode, an order number, a code. */
  mono = false,
  /** Right-aligned tabular figures, for money and counts. */
  numeric = false,
}: {
  label: string;
  children: ReactNode;
  mono?: boolean;
  numeric?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-xs">
      <dt className="text-caption text-ink-muted">{label}</dt>
      <dd
        data-numeric={numeric ? "" : undefined}
        className={
          "text-body text-ink " + (mono ? "font-mono " : "") + (numeric ? "tabular-nums" : "")
        }
      >
        {children ?? "—"}
      </dd>
    </div>
  );
}
