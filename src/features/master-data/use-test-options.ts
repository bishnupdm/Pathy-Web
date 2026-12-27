"use client";

import { useMemo } from "react";

import { useCatalogueOptions } from "./use-catalogue-options";
import type { CatalogueOption } from "./use-catalogue-options";

const named = (options: readonly CatalogueOption[]) =>
  new Map(options.map((option) => [option.value, option.name]));

/**
 * The three lists a test chooses from, and what each choice is called.
 *
 * Retired ones are here too: a test may still name one, and saying it has none
 * would be wrong.
 */
export function useTestOptions() {
  const departments = useCatalogueOptions("departments", { retired: true });
  const sampleTypes = useCatalogueOptions("sample-types", { retired: true });
  const containers = useCatalogueOptions("containers", { retired: true });

  return useMemo(
    () => ({
      departments,
      sampleTypes,
      containers,
      names: {
        departments: named(departments),
        sampleTypes: named(sampleTypes),
        containers: named(containers),
      },
    }),
    [departments, sampleTypes, containers],
  );
}

export type TestOptions = ReturnType<typeof useTestOptions>;
