"use client";

import { useMemo } from "react";

import { useApi } from "@/lib/use-api";

export interface CatalogueOption {
  value: string;
  label: string;
  /**
   * The record's own code, where it has one.
   *
   * The label already contains it, parenthesised — but a caller that needs
   * to *recognise* a record has to match on the code itself rather than
   * pick it back out of a display string that exists to be read. The
   * add-member drawer selects the branch coded `MAIN` by default this way.
   *
   * Optional because not every catalogue resource has a code; it is
   * `undefined` for exactly the rows whose label is the bare name.
   */
  code?: string;
  /** The label without its code, for a list that has no room for both. */
  name: string;
  /** No longer offered. Only ever true for a caller that asked for these. */
  retired: boolean;
}

interface Row {
  id: string;
  name: string;
  code?: string;
  status?: "ACTIVE" | "INACTIVE";
}

interface OptionsAsked {
  /** The retired ones too, for a screen that has to name what a record holds. */
  retired?: boolean;
}

const ACTIVE = { status: "ACTIVE", pageSize: 100 };
const EVERY = { status: "ALL", pageSize: 100 };
/** Set-up lists hardly change, and changing one here is seen at once anyway. */
const FRESH_MS = 60_000;

const toOptions = (rows: readonly Row[]): CatalogueOption[] =>
  rows.map((row) => ({
    value: row.id,
    label: row.code ? `${row.name} (${row.code})` : row.name,
    code: row.code,
    name: row.name,
    retired: row.status === "INACTIVE",
  }));

/**
 * Active records of a catalogue resource, shaped for a `<select>`.
 *
 * One page of a hundred — the API's cap — rather than a paged picker. Every
 * resource reached this way is laboratory configuration a person maintains
 * by hand, so a hundred is far beyond what any of them holds; a laboratory
 * that exceeds it needs a searchable picker, not a larger page.
 *
 * A failure yields no options rather than an error: the field it feeds is
 * optional, and a configuration screen that will not open because a
 * dropdown could not load is worse than one offering an empty dropdown.
 */
export function useCatalogueOptions(resource: string, asked?: OptionsAsked): CatalogueOption[] {
  return useCatalogueOptionsState(resource, asked).options;
}

/**
 * The same read, with whether it has answered yet.
 *
 * A `<select>` does not need this — an empty dropdown and a loading one
 * look the same and read the same. A screen that says something *about* the
 * emptiness does: "no departments are configured" and "the departments have
 * not arrived yet" are different sentences, and a list that returns `[]` in
 * both cases cannot choose between them. Both are served by one fetch so
 * neither can drift from the other.
 */
export function useCatalogueOptionsState(
  resource: string,
  { retired = false }: OptionsAsked = {},
): {
  options: CatalogueOption[];
  /** True until the request has answered, successfully or not. */
  loading: boolean;
} {
  const { data, error, loading } = useApi<Row[]>(`/api/v1/${resource}`, {
    query: retired ? EVERY : ACTIVE,
    freshFor: FRESH_MS,
  });
  // A failure has answered too: the screen should say there is nothing rather
  // than spin for ever.
  const options = useMemo(() => (error === null ? toOptions(data ?? []) : []), [data, error]);
  return { options, loading };
}
