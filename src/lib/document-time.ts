/**
 * How a report or a bill prints a moment: `04/03/2026 09:15`, in India time
 * whatever the reader's own clock is set to.
 *
 * `labman-server/src/common/document-time.ts` is the server's copy: a preview
 * and its PDF are one document. Unlike it, this takes what the API sends, and
 * shows a missing or unreadable moment as a dash.
 */
const STAMP = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Kolkata",
});

export function documentStamp(value: string | null): string {
  const date = new Date(value ?? "");
  return Number.isNaN(date.getTime()) ? "—" : STAMP.format(date).replace(", ", " ");
}

/** `04/03/2026`, the India date. */
export function documentDate(value: string): string {
  return documentStamp(value).slice(0, 10);
}
