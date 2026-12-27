import { AlertTriangle } from "lucide-react";

/** Something missing from a test. In words as well as colour (docs/DESIGN.md §6). */
export function Problem({ children }: { children: string }) {
  return (
    <span className="inline-flex items-center gap-xs align-bottom text-warning">
      <AlertTriangle aria-hidden="true" className="size-3.5 shrink-0" />
      {children}
    </span>
  );
}
