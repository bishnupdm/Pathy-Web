"use client";

import { useState } from "react";

import { Plus } from "lucide-react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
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
import { useCatalogue } from "./use-catalogue";
import type { CatalogueRecord, StatusFilter } from "./use-catalogue";

const STATUS_LABEL: Record<StatusFilter, string> = {
  ACTIVE: "Active",
  INACTIVE: "Retired",
  ALL: "All",
};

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
  /**
   * Required only in some states of the form — read from the whole form
   * rather than declared up front.
   *
   * A test's specimen type is the case this exists for: it is mandatory when
   * the test says it needs a specimen and meaningless when it says it does
   * not, and the two are a sibling field away. The server refuses the
   * incomplete pair either way (`assertSpecimenStated`); this is what puts
   * the requirement on screen while somebody is still filling the drawer in,
   * instead of after a refused save.
   *
   * Unlike `required`, it does **not** remove the blank option. A select with
   * no blank option shows its first value, so removing it here would silently
   * adopt a specimen type nobody chose — the opposite of asking for one. The
   * field is marked, and said to be missing, and left unset.
   */
  requiredWhen?: (form: Record<string, string>) => boolean;
  /** The message shown under a `requiredWhen` field that is still blank. */
  requiredMessage?: string;
}

/**
 * The shared master-data screen: search, dense table, drawer editor.
 *
 * **Nine routes render this one component** — departments, sample types,
 * containers, packages, doctors, organisms, antibiotics, narrative templates
 * and tests — because they differ only in their extra fields. A change here
 * is a change to all nine, which is the leverage and also the risk
 * (docs/UI_IMPLEMENTATION_PLAN.md UI-10 risk row: walk them all).
 *
 * Tests additionally have a configuration page of their own, linked from
 * the row, because parameters and reference ranges are not fields.
 *
 * ## Retiring, never deleting
 *
 * Configuration referenced by an order or a result must keep resolving
 * (docs/DATABASE.md §43), so the row action is Retire and it is confirmed:
 * it withdraws the record from every new order in the laboratory, which is
 * more than a row's worth of consequence (docs/DESIGN.md §44, §45).
 *
 * There is deliberately **no delete** on this screen. The server will refuse
 * one for anything referenced, and offering a button whose only honest
 * outcome is usually a refusal is worse than not offering it — reinstating a
 * retired record is the reversible path and it is one click.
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
  secondaryAction,
}: {
  resource: string;
  title: string;
  description?: string;
  readPermission: string;
  managePermission: string;
  columns?: readonly Column<T>[];
  extraFields?: readonly ExtraField[];
  hasCode?: boolean;
  /**
   * An extra header action, shown only to someone who may manage the
   * resource — tests link to their bulk import this way.
   *
   * Nine routes render this component, so it is additive and optional: the
   * eight that pass nothing are unchanged by its existence.
   */
  secondaryAction?: React.ReactNode;
}) {
  const { can } = useAuth();
  const toast = useToast();
  const list = useCatalogue<T>(resource);

  const [editing, setEditing] = useState<T | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [details, setDetails] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  /** The record whose retirement is being confirmed. */
  const [retiring, setRetiring] = useState<T | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const canManage = can(managePermission);
  const singular = title.replace(/s$/, "").toLowerCase();

  if (!can(readPermission)) {
    return (
      <Alert tone="info" title="No access to this configuration">
        You do not have permission to view it. An administrator can grant it.
      </Alert>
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
      const saved = editing;
      close();
      list.reload();
      // After the server has stored it, never on submission.
      toast.success(saved ? `${saved.name} saved` : `${(form.name ?? singular).trim()} added`);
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

  /**
   * Retire or reinstate.
   *
   * The refusal is shown rather than swallowed: a status change that
   * silently did nothing is indistinguishable from one that worked, and the
   * server's own words say what to do about it. The list is refetched
   * either way, so what is on screen is what the server holds rather than
   * an optimistic row.
   */
  async function toggleStatus(row: T) {
    const next = row.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    setSaving(true);
    setStatusError(null);

    try {
      await apiData(`/api/v1/${resource}/${row.id}/status`, {
        method: "PUT",
        body: { status: next },
      });
      setRetiring(null);
      toast.success(next === "INACTIVE" ? `${row.name} retired` : `${row.name} reinstated`);
    } catch (caught) {
      setStatusError(
        caught instanceof ApiError
          ? caught.message
          : `Could not change ${row.name}. Check the connection and try again.`,
      );
    } finally {
      setSaving(false);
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
              // Words, not icons: §C.6 keeps row actions worded, and one of
              // these two is the destructive one.
              <div className="flex gap-xs">
                <Button type="button" size="sm" variant="ghost" onClick={() => openEdit(row)}>
                  Edit
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  // Retiring is confirmed; reinstating is the reversal and
                  // needs no ceremony (docs/DESIGN.md §45, §84).
                  onClick={() =>
                    row.status === "ACTIVE" ? setRetiring(row) : void toggleStatus(row)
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
        title={title}
        description={description}
        secondaryAction={canManage ? secondaryAction : undefined}
        action={
          canManage ? (
            <Button
              type="button"
              variant="primary"
              icon={<Plus aria-hidden="true" className="size-4" />}
              onClick={openCreate}
            >
              New {singular}
            </Button>
          ) : undefined
        }
      />

      <FilterBar
        search={
          <SearchInput
            label={`Search ${title.toLowerCase()}`}
            placeholder={`Search ${title.toLowerCase()}…`}
            value={list.search}
            onChange={(event) => list.setSearch(event.target.value)}
            onClear={() => list.setSearch("")}
          />
        }
        chips={
          <>
            {/* The default is the live catalogue. A list narrowed to the
                retired records says so, because "no containers" and "no
                *active* containers" are different facts. */}
            {list.status === "ACTIVE" ? null : (
              <FilterChip
                label="Status"
                value={STATUS_LABEL[list.status]}
                onRemove={() => list.setStatus("ACTIVE")}
              />
            )}
          </>
        }
      >
        {/* Three fixed values, so all three are on screen rather than
            behind a click (`components/ui/segmented-control.tsx`). */}
        <SegmentedControl<StatusFilter>
          label="Status"
          value={list.status}
          onChange={list.setStatus}
          segments={[
            { value: "ACTIVE", label: "Active" },
            { value: "INACTIVE", label: "Retired" },
            { value: "ALL", label: "All" },
          ]}
        />
      </FilterBar>

      {list.error ? <Alert tone="error">{list.error}</Alert> : null}
      {statusError ? <Alert tone="error">{statusError}</Alert> : null}

      <DataTable
        columns={tableColumns}
        rows={list.rows}
        rowKey={(row) => row.id}
        caption={`${title} in this laboratory`}
        loading={list.loading}
        loadingLabel={`Loading ${title.toLowerCase()}`}
        density="compact"
        // The whole row opens the editor for anyone who can edit. It is a
        // mouse affordance only: the Edit button in the row is what a
        // keyboard uses, which is `DataTable`'s own contract for this.
        onRowClick={canManage ? openEdit : undefined}
        emptyState={
          <EmptyState
            title={
              list.search
                ? `No ${title.toLowerCase()} match “${list.search}”.`
                : list.status === "INACTIVE"
                  ? `No ${title.toLowerCase()} have been retired.`
                  : `No ${title.toLowerCase()} configured yet.`
            }
            description={
              list.search || list.status !== "ACTIVE"
                ? undefined
                : `Until one exists, nothing can reference a ${singular}.`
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

      {/* Retirement is confirmed, and the consequence is stated rather than
          implied: this is configuration the whole laboratory orders
          against (docs/DESIGN.md §44, §45). It is a modal and not a second
          drawer — nothing else is open behind it. */}
      <ConfirmDialog
        open={retiring !== null}
        title={`Retire ${retiring?.name ?? ""}?`}
        tone="destructive"
        consequence={
          <div className="flex flex-col gap-sm">
            <p className="text-body text-ink">
              It stops appearing anywhere new work is created, from the moment you confirm.
            </p>
            <ul className="flex list-inside list-disc flex-col gap-xs text-small text-ink-secondary">
              <li>Existing orders, samples, results and reports keep pointing at it, unchanged.</li>
              <li>It stays in this list under Retired, and can be reinstated at any time.</li>
              <li>Nothing is deleted — history has to keep resolving.</li>
            </ul>
          </div>
        }
        confirmLabel="Retire"
        busyLabel="Retiring…"
        busy={saving}
        error={statusError}
        onConfirm={() => retiring && void toggleStatus(retiring)}
        onClose={() => {
          setRetiring(null);
          setStatusError(null);
        }}
      />

      <Drawer
        open={creating || editing !== null}
        title={editing ? `Edit ${editing.name}` : `New ${singular}`}
        onClose={close}
        footer={
          <>
            <Button type="button" onClick={close}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="catalogue-form"
              variant="primary"
              loading={saving}
              loadingLabel="Saving…"
            >
              Save
            </Button>
          </>
        }
      >
        <form id="catalogue-form" onSubmit={save} noValidate className="flex flex-col gap-lg">
          {/* The server's own words, including the field-level details it
              sent, because those name what to correct. */}
          {formError ? (
            <Alert tone="error">
              <p>{formError}</p>
              {details.length > 0 ? (
                <ul className="mt-xs list-disc pl-lg">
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
              form={form}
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
  form,
  value,
  onChange,
}: {
  field: ExtraField;
  /**
   * The whole form, for `requiredWhen` — the only thing that reads a sibling
   * field. Passed rather than lifted into a context: one field type needs it
   * and the drawer is a single component away.
   */
  form: Record<string, string>;
  value: string;
  onChange: (value: string) => void;
}) {
  if (field.type === "select") {
    const conditionallyRequired = field.requiredWhen?.(form) ?? false;

    return (
      <SelectField
        label={field.label}
        hint={field.hint}
        required={field.required ?? conditionallyRequired}
        // Stated while the drawer is still open, so the save is not the
        // first time anybody hears about it.
        error={conditionallyRequired && value === "" ? field.requiredMessage : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {/* Keyed on the static `required` alone — see `requiredWhen`. */}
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
