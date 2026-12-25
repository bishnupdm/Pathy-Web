"use client";

import { useEffect, useState } from "react";

import { apiData } from "@/lib/api-client";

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
}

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
export function useCatalogueOptions(resource: string): CatalogueOption[] {
  return useCatalogueOptionsState(resource).options;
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
export function useCatalogueOptionsState(resource: string): {
  options: CatalogueOption[];
  /** True until the request has answered, successfully or not. */
  loading: boolean;
} {
  const [options, setOptions] = useState<CatalogueOption[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    apiData<{ id: string; name: string; code?: string }[]>(`/api/v1/${resource}`, {
      query: { status: "ACTIVE", pageSize: 100 },
      signal: controller.signal,
    })
      .then((rows) => {
        if (controller.signal.aborted) return;
        setOptions(
          rows.map((row) => ({
            value: row.id,
            label: row.code ? `${row.name} (${row.code})` : row.name,
            code: row.code,
          })),
        );
        setLoadedFor(resource);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setOptions([]);
        // A failure has answered too: the screen should say there is
        // nothing rather than spin for ever.
        setLoadedFor(resource);
      });

    return () => controller.abort();
  }, [resource]);

  // Compared against the resource in force, so switching resource is a
  // loading state again rather than the previous one's answer.
  return { options, loading: loadedFor !== resource };
}
