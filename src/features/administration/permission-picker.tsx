"use client";

import { useEffect, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { Alert } from "@/components/ui/alert";

import { CheckboxGroup } from "./checkbox-group";
import { groupPermissions, permissionLabel } from "./types";
import type { PermissionDefinition } from "./types";

/**
 * What one person may do: a card for each part of the work.
 *
 * Grouped by `groupPermissions`, as the role editor is, so two screens cannot
 * disagree about where a permission belongs. A code this file does not know
 * is listed under "Other" rather than dropped.
 */
export function PermissionPicker({
  selected,
  onChange,
  disabled = false,
}: {
  selected: readonly string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
}) {
  const [catalogue, setCatalogue] = useState<PermissionDefinition[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    apiData<{ permissions: PermissionDefinition[] }>("/api/v1/permissions", {
      signal: controller.signal,
    })
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setCatalogue(loaded.permissions);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          caught instanceof ApiError ? caught.message : "The permission list could not be loaded.",
        );
      });

    return () => {
      controller.abort();
    };
  }, []);

  if (error !== null) {
    return (
      <Alert tone="error" title="Permissions unavailable">
        {error}
      </Alert>
    );
  }

  if (catalogue === null) {
    return <p className="text-small text-ink-muted">Loading the permission list…</p>;
  }

  const groups = groupPermissions(catalogue);
  const held = new Set(selected);

  /** Replace this group's codes in the set, leaving every other group alone. */
  function setGroup(codes: readonly string[], next: readonly string[]): void {
    const kept = [...held].filter((code) => !codes.includes(code));
    onChange([...kept, ...next]);
  }

  return (
    <div className="grid grid-cols-1 gap-lg tablet:grid-cols-2 min-[1280px]:grid-cols-3">
      {groups.map((group) => {
        const codes = group.permissions.map((permission) => permission.code);
        const chosen = codes.filter((code) => held.has(code));
        const all = chosen.length === codes.length;

        return (
          <section
            key={group.label}
            className="flex flex-col gap-md rounded-xl border border-border bg-surface p-lg"
          >
            <div className="flex items-start justify-between gap-md">
              <div>
                <h2 className="text-body font-semibold text-ink">{group.label}</h2>
                <p className="text-caption text-ink-muted" data-numeric>
                  {chosen.length} of {codes.length} allowed
                </p>
              </div>
              <button
                type="button"
                disabled={disabled}
                aria-label={`${all ? "Clear" : "Select all"}: ${group.label}`}
                onClick={() => setGroup(codes, all ? [] : codes)}
                className="shrink-0 text-small font-medium text-primary hover:underline disabled:opacity-50"
              >
                {all ? "Clear" : "Select all"}
              </button>
            </div>
            <CheckboxGroup
              legend={group.label}
              hideLegend
              disabled={disabled}
              choices={group.permissions.map((permission) => ({
                value: permission.code,
                label: permissionLabel(permission),
              }))}
              selected={chosen}
              onChange={(next) => setGroup(codes, next)}
              empty="No permissions in this group."
            />
          </section>
        );
      })}
    </div>
  );
}
