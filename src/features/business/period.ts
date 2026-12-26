import { daysAgo } from "@/components/ui/filter-date-range";
import { formatDate, todayIso } from "@/lib/format";

/** The two dates on the URL, for `useUrlFilters`. Opens on that many days. */
export const periodOf = (days: number) => ({
  from: (raw: string | null) => raw ?? daysAgo(days - 1),
  to: (raw: string | null) => raw ?? todayIso(),
});

/** One of these, or the first of them for anything else a URL might say. */
export const oneOf =
  <T extends string>(...allowed: readonly [T, ...T[]]) =>
  (raw: string | null): T =>
    allowed.find((value) => value === raw) ?? allowed[0];

export function describePeriod(from: string, to: string): string {
  if (from === "" && to === "") return "All time";
  if (from === to) return formatDate(from);
  if (from === "") return `Up to ${formatDate(to)}`;
  if (to === "") return `From ${formatDate(from)}`;
  return `${formatDate(from)} – ${formatDate(to)}`;
}

/** `expenses-2026-12-01-to-2026-12-26`, for a file. */
export const fileName = (what: string, from: string, to: string): string =>
  [what, from, from && to ? "to" : "", to].filter(Boolean).join("-") || what;

export const countOf = (count: number, one: string, many = `${one}s`): string =>
  `${String(count)} ${count === 1 ? one : many}`;

/** A path with its query, leaving out what is not set. */
export function withQuery(path: string, query: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value) params.set(key, value);
  const text = params.toString();
  return text === "" ? path : `${path}?${text}`;
}

/** Whole days since the bill was made, by the same clock the server uses. */
export function daysOld(createdAt: string, now: Date = new Date()): number {
  const made = Date.parse(`${createdAt.slice(0, 10)}T00:00:00Z`);
  const today = Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
  return Math.max(0, Math.round((today - made) / 86_400_000));
}

/** "up 12%", in words: whether up is good depends on what it is. */
export function describeChange(change: string | null | undefined): string | undefined {
  if (change === undefined) return undefined;
  if (change === null) return "none before";
  const size = change.replace("-", "").replace(/\.0+$/, "");
  if (/^0(\.0*)?$/.test(size)) return "no change";
  return `${change.startsWith("-") ? "down" : "up"} ${size}%`;
}
