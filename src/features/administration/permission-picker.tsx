"use client";

import { useEffect, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { Alert } from "@/components/ui/alert";

import { CheckboxGroup } from "./checkbox-group";
import { actionLabel, groupPermissions } from "./types";
import type { PermissionDefinition } from "./types";

/**
 * What one person may do, as a grouped set of checkboxes.
 *
 * Access is configured per employee as of 2026-12-25 — there are no job
 * roles to pick from any more (migration `PerMemberPermissions`), so the
 * thing an administrator ticks is the permission itself. The grouping is
 * `groupPermissions`, the same one the role editor uses: one arrangement of
 * the catalogue, so two screens cannot disagree about which group
 * `report:deliver` belongs to.
 *
 * ## It loads the catalogue once, where it is used
 *
 * `GET /permissions` is the whole closed set and it needs no permission code
 * of its own — knowing the codes exist authorises nothing. The picker is
 * rendered inside a drawer that may never open, so the read is deliberately
 * here rather than in the members screen behind it.
 *
 * ## A code the server knows and this file does not is still shown
 *
 * `groupPermissions` lists anything ungrouped under "Other" rather than
 * dropping it, for the reason it already states: a picker that cannot
 * express what the API enforces is worse than an untidy one.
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
    <div className="flex flex-col gap-lg">
      {groups.map((group) => {
        const codes = group.permissions.map((permission) => permission.code);
        return (
          <CheckboxGroup
            key={group.label}
            legend={group.label}
            columns={2}
            disabled={disabled}
            choices={group.permissions.map((permission) => ({
              value: permission.code,
              // The action, not the whole code: the group already says what
              // it is about, so "Patients and visits → Create, Read" reads
              // as a sentence where `patient:create` reads as a database
              // row. The description carries the server's own wording.
              label: actionLabel(permission.code),
              hint: permission.description ?? undefined,
            }))}
            selected={codes.filter((code) => held.has(code))}
            onChange={(next) => setGroup(codes, next)}
            empty="No permissions in this group."
          />
        );
      })}
    </div>
  );
}
