/**
 * The look of a navigation row — docs/DESIGN.md §14.
 *
 * One definition because the rail and the off-canvas drawer it becomes are
 * two renderings of one list, and each used to spell its own classes: the
 * headings had already drifted a weight apart. Geometry stays with the
 * caller — the drawer's 44px touch rows are a real difference — and what is
 * shared is the part that carries meaning.
 *
 * Three steps, so the eye has somewhere to land: the current entry is white
 * on a fill, the rest are white at 80%, and headings and resting icons are
 * `sidebar-ink-muted`. The lowest of the three is 5.40:1 at the head of the
 * rail and only improves below it.
 */
export function navRowTone(active: boolean): string {
  return (
    "group/row rounded-md text-body transition-colors duration-fast " +
    (active
      ? "bg-sidebar-active-bg font-semibold text-sidebar-ink"
      : // Hover is deliberately weaker than the active fill, so passing the
        // pointer down the rail does not impersonate the current page.
        "font-medium text-sidebar-ink/80 hover:bg-sidebar-ink/6 hover:text-sidebar-ink")
  );
}

/** The icon beside it: quiet at rest, lit with its row. */
export function navIconTone(active: boolean): string {
  return (
    "size-[18px] transition-colors duration-fast " +
    (active ? "text-sidebar-ink" : "text-sidebar-ink-muted group-hover/row:text-sidebar-ink")
  );
}

export const NAV_HEADING = "text-caption font-medium text-sidebar-ink-muted";
