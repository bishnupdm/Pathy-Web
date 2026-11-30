"use client";

import { useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { StatusBadge } from "@/components/status-badge";
import { useCatalogue } from "./use-catalogue";
import type { CatalogueRecord } from "./use-catalogue";

export interface ExtraField {
  name: string;
  label: string;
  type?: "text" | "number" | "select" | "textarea";
  hint?: string;
  /**
   * `select` only: the choices, in the order to offer them. A blank first
   * option is added unless the field is `required`, because an optional
   * select with no empty choice cannot be left unset.
   */
  options?: readonly { value: string; label: string }[];
  /**
   * `text` only: suggestions offered through a datalist. Unlike `options`
   * these do not restrict what can be typed — for a field like an
   * antibiotic class, where the common answers are worth offering but the
   * list is genuinely open-ended.
   */
  suggestions?: readonly string[];
  required?: boolean;
  rows?: number;
  /**
   * Send `null` when this field is left blank, rather than omitting it.
   *
   * Omitting is right for most fields — an absent optional must not
   * overwrite a stored value. But a field the user can deliberately *unset*
   * — a narrative template's specimen type, say — has no other way to say
   * so, and omitting it makes the control one-way.
   */
  clearable?: boolean;
}

/**
 * The shared master-data screen: search, dense table, drawer editor.
 *
 * Departments, sample types, containers, packages and doctors differ only in
 * their extra fields, so they share one screen. Tests get their own because
 * they have parameters and reference ranges to drill into.
 *
 * Retiring replaces deleting in the row actions: configuration referenced by
 * an order or a result must keep resolving (docs/DATABASE.md §43). Delete is
 * offered, but the server refuses it once anything depends on the record and
 * says so.
 */
export function CatalogueScreen<T extends CatalogueRecord>({
  resource,
  title,
  description,
  readPermission,
  managePermission,
  columns,
  extraFields = [],
  hasCode = true,
}: {
  resource: string;
  title: string;
  description?: string;
  readPermission: string;
  managePermission: string;
  columns?: readonly Column<T>[];
  extraFields?: readonly ExtraField[];
  hasCode?: boolean;
}) {
  const { can } = useAuth();
  const list = useCatalogue<T>(resource);

  const [editing, setEditing] = useState<T | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [details, setDetails] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const canManage = can(managePermission);

  if (!can(readPermission)) {
    return (
      <p className="text-body text-ink-secondary">
        You do not have permission to view this configuration.
      </p>
    );
  }

  function openCreate() {
    setEditing(null);
    setCreating(true);
    setForm({ status: "ACTIVE" });
    setFormError(null);
    setDetails([]);
  }

  function openEdit(row: T) {
    setCreating(false);
    setEditing(row);
    setForm({
      name: row.name,
      code: row.code ?? "",
      description: (row.description as string | null) ?? "",
      status: row.status,
      ...Object.fromEntries(
        extraFields.map((field) => [field.name, String(row[field.name] ?? "")]),
      ),
    });
    setFormError(null);
    setDetails([]);
  }

  function close() {
    setCreating(false);
    setEditing(null);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError(null);
    setDetails([]);

    // Empty optional fields are omitted rather than sent as "", which would
    // fail validators expecting a non-empty string. The exception is a
    // field declared `clearable`, where blank means "unset this".
    const clearable = new Set(
      extraFields.filter((field) => field.clearable).map((field) => field.name),
    );

    const body: Record<string, string | null> = {};
    for (const [key, value] of Object.entries(form)) {
      if (value.trim() !== "") body[key] = value;
      else if (clearable.has(key)) body[key] = null;
    }

    try {
      if (editing) {
        await apiData(`/api/v1/${resource}/${editing.id}`, { method: "PATCH", body });
      } else {
        await apiData(`/api/v1/${resource}`, { method: "POST", body });
      }
      close();
      list.reload();
    } catch (caught) {
      if (caught instanceof ApiError) {
        setFormError(caught.message);
        setDetails(caught.details);
      } else {
        setFormError("Could not save. Try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(row: T) {
    const next = row.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    try {
      await apiData(`/api/v1/${resource}/${row.id}/status`, {
        method: "PUT",
        body: { status: next },
      });
    } finally {
      // Refetch either way: on failure this shows the state the server
      // actually holds rather than leaving an optimistic row on screen.
      list.reload();
    }
  }

  const tableColumns: Column<T>[] = [
    ...(hasCode
      ? [
          {
            key: "code",
            header: "Code",
            width: "120px",
            render: (row: T) => <span className="font-mono text-small text-ink">{row.code}</span>,
          },
        ]
      : []),
    {
      key: "name",
      header: "Name",
      render: (row: T) => <span className="text-ink">{row.name}</span>,
    },
    ...(columns ?? []),
    {
      key: "status",
      header: "Status",
      width: "120px",
      render: (row: T) => (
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
            width: "180px",
            render: (row: T) => (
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
                  onClick={() => void toggleStatus(row)}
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
        title={title}
        description={description}
        action={
          canManage ? (
            <Button type="button" variant="primary" onClick={openCreate}>
              New {title.replace(/s$/, "").toLowerCase()}
            </Button>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center gap-md">
        <SearchInput
          label={`Search ${title.toLowerCase()}`}
          placeholder={`Search ${title.toLowerCase()}…`}
          value={list.search}
          onChange={(event) => list.setSearch(event.target.value)}
        />
        <select
          aria-label="Filter by status"
          value={list.status}
          onChange={(event) => list.setStatus(event.target.value as typeof list.status)}
          className="h-[40px] rounded-sm border border-border-strong bg-surface px-md text-body text-ink"
        >
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Retired</option>
          <option value="ALL">All</option>
        </select>
      </div>

      {list.error ? (
        <p role="alert" className="rounded-sm bg-error-soft px-md py-sm text-small text-error">
          {list.error}
        </p>
      ) : null}

      <DataTable
        columns={tableColumns}
        rows={list.rows}
        rowKey={(row) => row.id}
        caption={`${title} in this laboratory`}
        loading={list.loading}
        emptyState={
          <EmptyState
            title={
              list.search
                ? `No ${title.toLowerCase()} match “${list.search}”.`
                : `No ${title.toLowerCase()} configured yet.`
            }
            action={
              canManage && !list.search ? (
                <Button type="button" variant="primary" onClick={openCreate}>
                  Add the first one
                </Button>
              ) : undefined
            }
          />
        }
      />

      <Pagination
        page={list.meta.page ?? 1}
        pageSize={list.meta.pageSize ?? 25}
        total={list.meta.total ?? 0}
        onPageChange={list.setPage}
      />

      <Drawer
        open={creating || editing !== null}
        title={editing ? `Edit ${editing.name}` : `New ${title.replace(/s$/, "").toLowerCase()}`}
        onClose={close}
        footer={
          <>
            <Button type="button" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" form="catalogue-form" variant="primary" disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </>
        }
      >
        <form id="catalogue-form" onSubmit={save} noValidate className="flex flex-col gap-lg">
          {formError ? (
            <div
              role="alert"
              className="rounded-sm bg-error-soft px-md py-sm text-small text-error"
            >
              <p>{formError}</p>
              {details.length > 0 ? (
                <ul className="mt-xs list-disc pl-lg">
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
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />

          {hasCode ? (
            <TextField
              label="Code"
              required
              hint="Unique within this laboratory. Letters, digits, _ and - only."
              value={form.code ?? ""}
              onChange={(event) => setForm({ ...form, code: event.target.value })}
            />
          ) : null}

          {extraFields.map((field) => (
            <ExtraFieldControl
              key={field.name}
              field={field}
              value={form[field.name] ?? ""}
              onChange={(value) => setForm({ ...form, [field.name]: value })}
            />
          ))}

          <TextField
            label="Description"
            value={form.description ?? ""}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
          />

          <SelectField
            label="Status"
            value={form.status ?? "ACTIVE"}
            onChange={(event) => setForm({ ...form, status: event.target.value })}
          >
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Retired</option>
          </SelectField>
        </form>
      </Drawer>
    </div>
  );
}

/**
 * One caller-supplied field.
 *
 * Split out because the four shapes it can take have nothing in common but
 * their label, and inlining the branch made the drawer's own structure hard
 * to see.
 */
function ExtraFieldControl({
  field,
  value,
  onChange,
}: {
  field: ExtraField;
  value: string;
  onChange: (value: string) => void;
}) {
  if (field.type === "select") {
    return (
      <SelectField
        label={field.label}
        hint={field.hint}
        required={field.required}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {field.required ? null : <option value="">—</option>}
        {(field.options ?? []).map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </SelectField>
    );
  }

  if (field.type === "textarea") {
    return (
      <TextAreaField
        label={field.label}
        hint={field.hint}
        required={field.required}
        rows={field.rows}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }

  const listId = field.suggestions ? `${field.name}-suggestions` : undefined;

  return (
    <>
      <TextField
        label={field.label}
        type={field.type ?? "text"}
        hint={field.hint}
        required={field.required}
        list={listId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {/* A datalist suggests without constraining — the field stays free
          text, which is the point of offering it this way. */}
      {listId ? (
        <datalist id={listId}>
          {(field.suggestions ?? []).map((suggestion) => (
            <option key={suggestion} value={suggestion} />
          ))}
        </datalist>
      ) : null}
    </>
  );
}
