"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { FilterBar, FilterChip } from "@/components/ui/filter-bar";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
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
type StatusFilter = "ACTIVE" | "INACTIVE" | "ALL";

const STATUS_LABEL: Record<StatusFilter, string> = {
  ACTIVE: "Active",
  INACTIVE: "Retired",
  ALL: "All",
};

export default function BranchesPage() {
  const { can } = useAuth();
  const toast = useToast();

  const [status, setStatus] = useState<StatusFilter>("ACTIVE");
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
      <Alert tone="info" title="No access to branches">
        You do not have permission to view branches. An administrator can grant it.
      </Alert>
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
      const saved = editing;
      closeDrawer();
      list.reload();
      toast.success(saved ? `${saved.name} saved` : `${(form.name ?? "Branch").trim()} created`);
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
      toast.success(next === "INACTIVE" ? `${branch.name} retired` : `${branch.name} reinstated`);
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
              <div className="flex gap-xs">
                <Button type="button" size="sm" variant="ghost" onClick={() => openEdit(row)}>
                  Edit
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    row.status === "ACTIVE" ? setRetiring(row) : void applyStatus(row, "ACTIVE")
                  }
                >
                  {row.status === "ACTIVE" ? "Retire" : "Reinstate"}
                </Button>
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

      <FilterBar
        search={
          <SearchInput
            label="Search branches"
            placeholder="Name or code"
            value={list.search}
            onChange={(event) => list.setSearch(event.target.value)}
            onClear={() => list.setSearch("")}
          />
        }
        chips={
          <>
            {status === "ACTIVE" ? null : (
              <FilterChip
                label="Status"
                value={STATUS_LABEL[status]}
                onRemove={() => setStatus("ACTIVE")}
              />
            )}
          </>
        }
      >
        <SegmentedControl<StatusFilter>
          label="Status"
          value={status}
          onChange={setStatus}
          segments={[
            { value: "ACTIVE", label: "Active" },
            { value: "INACTIVE", label: "Retired" },
            { value: "ALL", label: "All" },
          ]}
        />
      </FilterBar>

      {/* A branch's own fields and what it prints are different screens with
          different permissions, so the link is stated rather than implied. */}
      <p className="-mt-md text-caption text-ink-muted">
        Letterhead, legal name, accreditation and signatories are set under{" "}
        <Link href="/settings/document-templates" className="text-primary hover:underline">
          Document templates
        </Link>
        .
      </p>

      {/* The retire confirmation shows its own refusal, so the page-level
          alert carries only what happened outside a dialog. */}
      {(list.error ?? (retiring === null && !creating && editing === null && formError)) ? (
        <Alert tone="error">{list.error ?? formError}</Alert>
      ) : null}

      <DataTable
        caption="Branches of this laboratory"
        columns={columns}
        rows={list.rows}
        rowKey={(row) => row.id}
        loading={list.loading}
        loadingLabel="Loading branches"
        onRowClick={canManage ? openEdit : undefined}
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

      {/* Retirement is a decision, not a form, so it is a modal — and
          nothing is open behind it, which is what makes that safe here
          (docs/DESIGN.md §44, §45, §94.3). The consequence needs more words
          than a row has room for, which is why it is not inline. */}
      <ConfirmDialog
        open={retiring !== null}
        title="Retire this branch?"
        tone="destructive"
        consequence={
          <div className="flex flex-col gap-sm">
            <p className="text-body text-ink">
              {retiring?.name} ({retiring?.code}) will stop accepting new work.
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
          </div>
        }
        confirmLabel="Retire branch"
        busyLabel="Retiring…"
        busy={saving}
        error={retiring === null ? null : formError}
        onConfirm={() => retiring && void applyStatus(retiring, "INACTIVE")}
        onClose={() => {
          setRetiring(null);
          setFormError(null);
        }}
      />

      <Drawer
        open={creating || editing !== null}
        title={editing ? `Edit ${editing.name}` : "New branch"}
        onClose={closeDrawer}
        footer={
          <>
            <Button type="button" onClick={closeDrawer} disabled={saving}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="branch-form"
              variant="primary"
              loading={saving}
              loadingLabel="Saving…"
            >
              {editing ? "Save branch" : "Create branch"}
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
            <Alert tone="error">
              <p>{formError}</p>
              {details.length > 0 ? (
                <ul className="mt-xs list-inside list-disc">
                  {details.map((detail) => (
                    <li key={detail}>{detail}</li>
                  ))}
                </ul>
              ) : null}
            </Alert>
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
              <Link href="/settings/document-templates" className="text-primary hover:underline">
                Document templates
              </Link>
              .
            </p>
          ) : null}
        </form>
      </Drawer>
    </div>
  );
}
