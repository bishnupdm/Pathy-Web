import { StatusBadge } from "@/components/status-badge";
import { formatElapsed } from "./types";

/**
 * How long a test has been waiting, against the target it was promised in —
 * docs/UI_IMPLEMENTATION_PLAN.md §F.13.
 *
 * ## A breach is said, not merely coloured
 *
 * The figure turns red and gains weight, *and* the target it missed is
 * named in words beneath it. Red alone would be invisible to a
 * colour-blind supervisor and to a printed screenshot, which is how these
 * lists are usually escalated (docs/DESIGN.md §6).
 *
 * ## It lives here rather than in `components/ui`
 *
 * It reads `formatElapsed`, which is a result-domain helper. A shared
 * primitive importing a feature module would invert the dependency the
 * component layer exists to keep — so the marker sits with the domain whose
 * turnaround it describes, and the worklist is its only caller today.
 *
 * Nothing is computed here: `breached` is the server's own predicate, in
 * SQL, over the same clock that ordered the page (`WorklistService`). A
 * browser that compared the two numbers itself would disagree with the row
 * ordering the moment a clock drifted.
 */
export function BreachMarker({
  elapsedMinutes,
  turnaroundTarget,
  breached,
}: {
  elapsedMinutes: number | null;
  turnaroundTarget: number | null;
  breached: boolean;
}) {
  return (
    <span className="flex flex-col items-end gap-xs">
      <span
        data-numeric
        className={breached ? "text-body font-semibold text-error" : "text-body text-ink"}
      >
        {formatElapsed(elapsedMinutes)}
      </span>

      {breached ? (
        <StatusBadge tone="rejected" size="sm">
          Past {formatElapsed(turnaroundTarget)}
        </StatusBadge>
      ) : turnaroundTarget === null ? (
        <span className="text-caption text-ink-muted">No target</span>
      ) : (
        <span className="text-caption text-ink-muted">of {formatElapsed(turnaroundTarget)}</span>
      )}
    </span>
  );
}
