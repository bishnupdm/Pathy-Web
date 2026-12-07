"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { TextAreaField, TextField } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { Surface } from "@/components/ui/surface";
import { CheckboxGroup } from "@/features/administration/checkbox-group";
import { actionLabel, groupPermissions } from "@/features/administration/types";
import type { PermissionDefinition, Role } from "@/features/administration/types";

/**
 * Roles — docs/PHASES.md §11, docs/API.md §11.
 *
 * ## Not paginated
 *
 * `GET /roles` returns them all, because a laboratory has a handful. The
 * catalogue behind the editor is the long list, and it is grouped rather
 * than paged — an administrator deciding what a receptionist may do reads
 * down a category, they do not search for a code.
 *
 * ## Permissions are replaced, not toggled one at a time
 *
 * The editor collects a whole set and sends it as one `PUT`, which is what
 * the API asks for: two administrators editing the same role concurrently
 * then end with one of their intended sets rather than a merge of both.
 *
 * ## Two refusals this screen will show rather than prevent
 *
 * Deleting a role somebody still holds, and removing `role:manage` from your
 * own role. Both are server rules with reasons the message explains, and
 * second-guessing them here would mean two implementations that could
 * disagree.
 */
export default function RolesPage() {
  const { can } = useAuth();
  const toast = useToast();

  const [roles, setRoles] = useState<Role[] | null>(null);
  const [catalogue, setCatalogue] = useState<PermissionDefinition[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  const [editing, setEditing] = useState<Role | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [granted, setGranted] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const canRead = can("role:read");
  const canManage = can("role:manage");

  useEffect(() => {
    if (!canRead) return;
    const controller = new AbortController();

    Promise.all([
      apiData<Role[]>("/api/v1/roles", { signal: controller.signal }),
      apiData<{ permissions: PermissionDefinition[] }>("/api/v1/permissions", {
        signal: controller.signal,
      }),
    ])
      .then(([loadedRoles, loadedCatalogue]) => {
        if (controller.signal.aborted) return;
        setRoles(loadedRoles);
        setCatalogue(loadedCatalogue.permissions);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof ApiError ? caught.message : "Could not load roles.");
        setRoles([]);
      });

    return () => controller.abort();
  }, [canRead, refreshToken]);

  if (!canRead) {
    return (
      <Alert tone="info" title="No access to roles">
        You do not have permission to view roles. An administrator can grant it.
      </Alert>
    );
  }

  function openCreate() {
    setCreating(true);
    setEditing(null);
    setName("");
    setDescription("");
    setGranted([]);
    setFormError(null);
    setConfirmingDelete(false);
  }

  function openEdit(role: Role) {
    setCreating(false);
    setEditing(role);
    setName(role.name);
    setDescription(role.description ?? "");
    setGranted(role.permissions);
    setFormError(null);
    setConfirmingDelete(false);
  }

  function closeDrawer() {
    setCreating(false);
    setEditing(null);
    setConfirmingDelete(false);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError(null);

    const body = { name, description };

    try {
      if (editing) {
        await apiData(`/api/v1/roles/${editing.id}`, { method: "PATCH", body });
        // Separate call because the API keeps "what a role is" and "what it
        // grants" apart; the second is a wholesale replacement.
        await apiData(`/api/v1/roles/${editing.id}/permissions`, {
          method: "PUT",
          body: { permissions: granted },
        });
      } else {
        await apiData("/api/v1/roles", {
          method: "POST",
          body: { ...body, permissions: granted },
        });
      }
      const saved = editing;
      closeDrawer();
      setRefreshToken((token) => token + 1);
      toast.success(saved ? `${saved.name} saved` : `${name.trim()} created`);
    } catch (caught) {
      setFormError(
        caught instanceof ApiError ? caught.message : "Could not save this role. Try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!editing) return;
    setSaving(true);
    setFormError(null);

    try {
      const deleted = editing.name;
      await apiData(`/api/v1/roles/${editing.id}`, { method: "DELETE" });
      closeDrawer();
      setRefreshToken((token) => token + 1);
      toast.success(`${deleted} deleted`);
    } catch (caught) {
      setFormError(
        caught instanceof ApiError ? caught.message : "Could not delete this role. Try again.",
      );
      setConfirmingDelete(false);
    } finally {
      setSaving(false);
    }
  }

  const columns: readonly Column<Role>[] = [
    {
      key: "name",
      header: "Role",
      render: (row) => (
        <span className="flex flex-col">
          <span className="text-ink">{row.name}</span>
          {row.description ? (
            <span className="text-caption text-ink-muted">{row.description}</span>
          ) : null}
        </span>
      ),
    },
    {
      key: "permissions",
      header: "Permissions",
      numeric: true,
      width: "140px",
      render: (row) => (
        <span className="text-small text-ink-secondary">
          {row.permissions.length} of {catalogue.length}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      width: "110px",
      render: (row) => (
        <Button type="button" size="sm" variant="ghost" onClick={() => openEdit(row)}>
          {canManage ? "Edit" : "View"}
        </Button>
      ),
    },
  ];

  const groups = groupPermissions(catalogue);

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Roles"
        description="What a job in this laboratory is allowed to do. Assign roles to people under Members."
        action={
          canManage ? (
            <Button type="button" variant="primary" onClick={openCreate}>
              <Plus aria-hidden="true" className="size-4" />
              New role
            </Button>
          ) : undefined
        }
      />

      {error ? <Alert tone="error">{error}</Alert> : null}

      <DataTable
        caption="Roles in this laboratory"
        columns={columns}
        rows={roles ?? []}
        rowKey={(row) => row.id}
        loading={roles === null}
        loadingLabel="Loading roles"
        onRowClick={openEdit}
        emptyState={
          <EmptyState
            title="This laboratory has no roles."
            description="Until one exists, nobody can be granted anything."
            action={
              canManage ? (
                <Button type="button" variant="primary" onClick={openCreate}>
                  Create the first role
                </Button>
              ) : undefined
            }
          />
        }
      />

      <Drawer
        open={creating || editing !== null}
        title={editing ? editing.name : "New role"}
        onClose={closeDrawer}
        footer={
          <>
            <Button type="button" onClick={closeDrawer} disabled={saving}>
              {canManage ? "Cancel" : "Close"}
            </Button>
            {canManage ? (
              <Button
                type="submit"
                form="role-form"
                variant="primary"
                loading={saving}
                loadingLabel="Saving…"
              >
                {editing ? "Save role" : "Create role"}
              </Button>
            ) : null}
          </>
        }
      >
        <form
          id="role-form"
          onSubmit={(event) => void save(event)}
          className="flex flex-col gap-lg"
        >
          {formError ? <Alert tone="error">{formError}</Alert> : null}

          <TextField
            label="Name"
            required
            disabled={!canManage}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />

          <TextAreaField
            label="Description"
            rows={2}
            disabled={!canManage}
            value={description}
            hint="What this role is for. Shown wherever roles are chosen."
            onChange={(event) => setDescription(event.target.value)}
          />

          <div className="flex flex-col gap-lg border-t border-border pt-lg">
            <div className="flex flex-wrap items-baseline justify-between gap-sm">
              <h3 className="text-card-title text-ink">Permissions</h3>
              <p className="text-caption text-ink-muted" data-numeric>
                {granted.length} of {catalogue.length} granted
              </p>
            </div>

            {groups.map((group) => (
              <CheckboxGroup
                key={group.label}
                legend={group.label}
                columns={2}
                disabled={!canManage}
                choices={group.permissions.map((permission) => ({
                  value: permission.code,
                  label: actionLabel(permission.code),
                  hint: permission.description,
                }))}
                selected={granted}
                onChange={setGranted}
                empty="Nothing in this group."
              />
            ))}
          </div>

          {editing && canManage ? (
            <div className="flex flex-col gap-md border-t border-border pt-lg">
              {/* Confirmed in place rather than in a modal over this
                  drawer: Escape closes both, so a nested dialog would take
                  the drawer and the unsaved permission set with it. Pinned
                  by a test in `administration.test.tsx`. */}
              {confirmingDelete ? (
                <Surface level="band" padding="sm" className="flex flex-col gap-md">
                  <p className="text-small text-ink">
                    {name} will be deleted permanently. If anybody still holds it, the server will
                    refuse — unassign it under Members first.
                  </p>
                  <div className="flex justify-end gap-md">
                    <Button
                      type="button"
                      disabled={saving}
                      onClick={() => setConfirmingDelete(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      loading={saving}
                      loadingLabel="Deleting…"
                      onClick={() => void remove()}
                    >
                      Delete role
                    </Button>
                  </div>
                </Surface>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-md">
                  <p className="text-small text-ink-secondary">
                    A role nobody holds can be deleted.
                  </p>
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={saving}
                    onClick={() => setConfirmingDelete(true)}
                  >
                    Delete role
                  </Button>
                </div>
              )}
            </div>
          ) : null}
        </form>
      </Drawer>
    </div>
  );
}
