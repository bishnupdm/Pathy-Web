import { isHidden } from "@/components/shell/nav-items";

/**
 * Whether the website offers label printing (HIDDEN_PAGES.md).
 *
 * Every button and command that leads to `/samples/labels` asks this, and so
 * does ticking tubes, which is only for printing their labels. Bringing labels
 * back is one line in `HIDDEN_HREFS`.
 */
export const labelsOffered = (): boolean => !isHidden("/samples/labels");
