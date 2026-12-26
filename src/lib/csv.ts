import { apiRequest } from "./api-client";

export interface CsvColumn<T> {
  header: string;
  value: (row: T) => string | number | null | undefined;
}

/**
 * A cell a spreadsheet will show and not run.
 *
 * A name typed as `=HYPERLINK(…)` is a formula when the file is opened, so
 * anything starting like one is given a leading apostrophe. A negative
 * amount starts the same way and is left alone.
 */
function cell(raw: string | number | null | undefined): string {
  let text = raw === null || raw === undefined ? "" : String(raw);
  if (/^[=+\-@\t\r]/.test(text) && !/^-\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv<T>(columns: readonly CsvColumn<T>[], rows: readonly T[]): string {
  return [
    columns.map((column) => cell(column.header)),
    ...rows.map((row) => columns.map((column) => cell(column.value(row)))),
  ]
    .map((line) => line.join(","))
    .join("\r\n");
}

/** The mark at the front is how Excel knows a name is not in Latin letters. */
export function saveCsv(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob(["\uFEFF", text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const PAGE_SIZE = 100;
const MOST_PAGES = 100;

/** Every row a list matches, page by page. Refuses rather than leaving some out. */
export async function readAll<T>(
  path: string,
  query: Record<string, string | number | undefined>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; page <= MOST_PAGES; page += 1) {
    const { data, meta } = await apiRequest<T[]>(path, {
      query: { ...query, page, pageSize: PAGE_SIZE },
    });
    rows.push(...data);
    if (meta?.hasMore !== true) return rows;
  }
  throw new Error("Too many rows for one file. Choose fewer days.");
}
