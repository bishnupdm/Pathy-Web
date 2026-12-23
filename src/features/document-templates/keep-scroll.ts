/**
 * Hold every scroll position across a focus
 * (docs/UI_IMPLEMENTATION_PLAN.md §AE.8).
 *
 * The sheet is painted with `zoom`, and a browser asked to focus an
 * element inside a zoomed subtree can compute its rect in unzoomed
 * coordinates — deciding the element is off screen even though the reader
 * just clicked it, and scrolling every scrollable ancestor to "reveal" it.
 *
 * **Scope note.** This is a guard on the zoomed document only. A
 * `ChoiceRow` chip in the panel was suspected of the same thing and
 * measured instead: a real in-page click on an `sr-only` radio moves
 * nothing, and the apparent reproduction was the test tool's own
 * `scrollIntoViewIfNeeded` before clicking. Do not add this to ordinary
 * controls without measuring first.
 *
 * `focus({ preventScroll: true })` cannot help with either: the focus
 * comes from a real click, not from code. So the positions are recorded on
 * mousedown and put back on the next frame, after the browser has done its
 * scrolling.
 *
 * Only ancestors that actually scroll are touched, and only where the
 * browser moved them — a reader who was mid-scroll is never yanked back.
 */
export function keepScroll(target: HTMLElement): void {
  const scrollers: [Element, number, number][] = [];

  for (let node: Element | null = target; node !== null; node = node.parentElement) {
    const style = window.getComputedStyle(node);
    if (/(auto|scroll|overlay)/.test(`${style.overflowY}${style.overflowX}`)) {
      scrollers.push([node, node.scrollTop, node.scrollLeft]);
    }
  }

  const root = document.scrollingElement ?? document.documentElement;
  scrollers.push([root, root.scrollTop, root.scrollLeft]);

  requestAnimationFrame(() => {
    for (const [node, top, left] of scrollers) {
      if (node.scrollTop !== top) node.scrollTop = top;
      if (node.scrollLeft !== left) node.scrollLeft = left;
    }
  });
}
