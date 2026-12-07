"use client";

import { useEffect, useState } from "react";

import { apiData } from "@/lib/api-client";

export interface CatalogueOption {
  value: string;
  label: string;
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
  const [options, setOptions] = useState<CatalogueOption[]>([]);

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
          })),
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) setOptions([]);
      });

    return () => controller.abort();
  }, [resource]);

  return options;
}
