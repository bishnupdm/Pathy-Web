"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { StatusBadge } from "@/components/status-badge";
import type { Branch } from "@/features/administration/types";

/**
 * Branches — docs/DATABASE.md §5, docs/MULTI_TENANCY.md §11.
 *
 * ## What a branch is, not what it prints
 *
 * Address, phone and code live here. The letterhead, legal name,
 * accreditation number and footer are a different screen with a different
 * permission, because they are what leaves the building on a report — so
 * this form deliberately cannot touch them, and links there instead.
 *
 * ## Retiring is the strong action on this screen
 *
 * A branch is never deleted: every visit, order, invoice, payment, sample
 * and report references one. Retiring it stops new work — it drops out of
 * every member's authorised branches on their next request — while leaving
 * the history intact, so the confirmation says exactly that.
 */
export default function BranchesPage() {
  const { can } = useAuth();

  const [status, setStatus] = useState<"ACTIVE" | "INACTIVE" | "ALL">("ACTIVE");
  const list = usePaginatedList<Branch>("branches", { status });

  const [editing, setEditing] = useState<Branch | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [details, setDetails] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [retiring, setRetiring] = useState<Branch | null>(null);

  const canManage = can("branch:manage");

  if (!can("branch:read")) {
    return (
      <p className="text-body text-ink-secondary">You do not have permission to view branches.</p>
    );
  }

  function openCreate() {
    setCreating(true);
    setEditing(null);
    setForm({ status: "ACTIVE" });
    setFormError(null);
    setDetails([]);
  }

  function openEdit(branch: Branch) {
    setCreating(false);
    setEditing(branch);
    setForm({
      name: branch.name,
      code: branch.code,
      address: branch.address ?? "",
      phone: branch.phone ?? "",
      email: branch.email ?? "",
      status: branch.status,
    });
    setFormError(null);
    setDetails([]);
  }

  function closeDrawer() {
    setCreating(false);
    setEditing(null);
  }

  const set = (field: string) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [field]: event.target.value }));

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError(null);
    setDetails([]);

    // Blank optional fields are sent as empty strings on an edit so they can
    // be cleared, and omitted on a create so nothing is stored as "".
    const body: Record<string, string> = {
      name: form.name ?? "",
      code: form.code ?? "",
      status: form.status ?? "ACTIVE",
    };
    for (const field of ["address", "phone", "email"]) {
      const value = form[field] ?? "";
      if (editing || value.trim() !== "") body[field] = value;
    }

    try {
      if (editing) {
        await apiData(`/api/v1/branches/${editing.id}`, { method: "PATCH", body });
      } else {
        await apiData("/api/v1/branches", { method: "POST", body });
      }
      closeDrawer();
      list.reload();
    } catch (caught) {
      if (caught instanceof ApiError) {
        setFormError(caught.message);
        setDetails(caught.details);
      } else {
        setFormError("Could not save this branch. Try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function applyStatus(branch: Branch, next: "ACTIVE" | "INACTIVE") {
    setSaving(true);
    setFormError(null);

    try {
      await apiData(`/api/v1/branches/${branch.id}/status`, {
        method: "PUT",
        body: { status: next },
      });
      setRetiring(null);
      list.reload();
    } catch (caught) {
      setFormError(
        caught instanceof ApiError ? caught.message : "Could not change this branch. Try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  const columns: readonly Column<Branch>[] = [
    {
      key: "code",
      header: "Code",
      width: "120px",
      render: (row) => <span className="font-mono text-small text-ink">{row.code}</span>,
    },
    {
      key: "name",
      header: "Branch",
      render: (row) => (
        <span className="flex flex-col">
          <span className="text-ink">{row.name}</span>
          {row.address ? (
            <span className="truncate text-caption text-ink-muted">{row.address}</span>
          ) : null}
        </span>
      ),
    },
    {
      key: "contact",
      header: "Contact",
      width: "220px",
      render: (row) => (
        <span className="flex flex-col text-small text-ink-secondary">
          <span data-numeric>{row.phone ?? "—"}</span>
          {row.email ? <span className="truncate text-caption">{row.email}</span> : null}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      width: "110px",
      render: (row) => (
        <StatusBadge tone={row.status === "ACTIVE" ? "completed" : "neutral"}>
          {row.status === "ACTIVE" ? "Active" : "Retired"}
        </StatusBadge>
      ),
    },
    ...(canManage
      ? [
          {
            key: "actions",
            header: "Actions",
            width: "170px",
            render: (row: Branch) => (
              <div className="flex gap-sm">
                <button
                  type="button"
                  onClick={() => openEdit(row)}
                  className="rounded-xs px-sm py-xs text-small text-primary hover:bg-primary-soft"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() =>
                    row.status === "ACTIVE" ? setRetiring(row) : void applyStatus(row, "ACTIVE")
                  }
                  className="rounded-xs px-sm py-xs text-small text-ink-secondary hover:bg-surface-subtle"
                >
                  {row.status === "ACTIVE" ? "Retire" : "Reinstate"}
                </button>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Branches"
        description="The laboratory's locations. Visits, orders, samples and reports all belong to one."
        action={
          canManage ? (
            <Button type="button" variant="primary" onClick={openCreate}>
              <Plus aria-hidden="true" className="size-4" />
              New branch
            </Button>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-end justify-between gap-md">
        <div className="flex flex-wrap items-end gap-md">
          <SearchInput
            label="Search branches"
            placeholder="Name or code"
            value={list.search}
            onChange={(event) => list.setSearch(event.target.value)}
          />

          <label className="flex flex-col gap-xs">
            <span className="text-label text-ink">Status</span>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as typeof status)}
              className="h-[40px] rounded-sm border border-border-strong bg-surface px-md text-body text-ink"
            >
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Retired</option>
              <option value="ALL">All</option>
            </select>
          </label>
        </div>

        {can("branch:read") ? (
          <Link
            href="/settings/report-identity"
            className="text-small text-primary hover:underline"
          >
            What a branch prints on a report →
          </Link>
        ) : null}
      </div>

      {(list.error ?? formError) ? (
        <p role="alert" className="rounded-sm bg-error-soft px-md py-sm text-small text-error">
          {list.error ?? formError}
        </p>
      ) : null}

      <DataTable
        caption="Branches of this laboratory"
        columns={columns}
        rows={list.rows}
        rowKey={(row) => row.id}
        loading={list.loading}
        emptyState={
          <EmptyState
            title="No branch matches this filter."
            action={
              canManage ? (
                <Button type="button" variant="primary" onClick={openCreate}>
                  New branch
                </Button>
              ) : undefined
            }
          />
        }
      />

      <Pagination
        page={list.page}
        pageSize={list.meta.pageSize ?? 25}
        total={list.meta.total ?? 0}
        onPageChange={list.setPage}
      />

      {/* Retirement confirmed in its own drawer rather than inline in the
          table, because the consequence needs more words than a row has
          room for (docs/DESIGN.md §44, §45). */}
      <Drawer
        open={retiring !== null}
        title="Retire this branch?"
        onClose={() => setRetiring(null)}
        footer={
          <>
            <Button type="button" onClick={() => setRetiring(null)} disabled={saving}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={saving}
              onClick={() => retiring && void applyStatus(retiring, "INACTIVE")}
            >
              {saving ? "Retiring…" : "Retire branch"}
            </Button>
          </>
        }
      >
        {retiring ? (
          <div className="flex flex-col gap-md">
            <p className="text-body text-ink">
              {retiring.name} ({retiring.code}) will stop accepting new work.
            </p>
            <ul className="flex list-inside list-disc flex-col gap-xs text-small text-ink-secondary">
              <li>Everyone granted this branch loses it on their next action.</li>
              <li>It disappears from branch pickers on every screen.</li>
              <li>
                Existing visits, orders, invoices, samples and reports keep pointing at it and are
                unchanged.
              </li>
              <li>It can be reinstated at any time.</li>
            </ul>
            {formError ? (
              <p
                role="alert"
                className="rounded-sm bg-error-soft px-md py-sm text-small text-error"
              >
                {formError}
              </p>
            ) : null}
          </div>
        ) : null}
      </Drawer>

      <Drawer
        open={creating || editing !== null}
        title={editing ? `Edit ${editing.name}` : "New branch"}
        onClose={closeDrawer}
        footer={
          <>
            <Button type="button" onClick={closeDrawer} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="branch-form" variant="primary" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save branch" : "Create branch"}
            </Button>
          </>
        }
      >
        <form
          id="branch-form"
          onSubmit={(event) => void save(event)}
          className="flex flex-col gap-lg"
        >
          {formError ? (
            <div
              role="alert"
              className="rounded-sm bg-error-soft px-md py-sm text-small text-error"
            >
              <p>{formError}</p>
              {details.length > 0 ? (
                <ul className="mt-xs list-inside list-disc">
                  {details.map((detail) => (
                    <li key={detail}>{detail}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          <TextField
            label="Name"
            required
            value={form.name ?? ""}
            onChange={set("name")}
            hint="What staff call this place."
          />

          <TextField
            label="Code"
            required
            value={form.code ?? ""}
            onChange={set("code")}
            hint="Short, unique within this laboratory. Letters, digits, _ and - only."
          />

          <TextAreaField
            label="Address"
            rows={3}
            value={form.address ?? ""}
            onChange={set("address")}
            hint="Printed in the address block of this branch's reports."
          />

          <TextField label="Phone" value={form.phone ?? ""} onChange={set("phone")} />
          <TextField label="Email" type="email" value={form.email ?? ""} onChange={set("email")} />

          <SelectField label="Status" value={form.status ?? "ACTIVE"} onChange={set("status")}>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Retired</option>
          </SelectField>

          {editing ? (
            <p className="text-caption text-ink-muted">
              The letterhead, legal name, accreditation number and report footer are set under{" "}
              <Link href="/settings/report-identity" className="text-primary hover:underline">
                Report identity
              </Link>
              .
            </p>
          ) : null}
        </form>
      </Drawer>
    </div>
  );
}
