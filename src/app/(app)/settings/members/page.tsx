"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { FILTER_CONTROL, FilterBar, FilterChip, FilterField } from "@/components/ui/filter-bar";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/status-badge";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";
import { InviteDrawer } from "@/features/administration/invite-drawer";
import { MemberDrawer } from "@/features/administration/member-drawer";
import { MEMBER_STATUS_LABEL, MEMBER_STATUS_TONE } from "@/features/administration/types";
import type { Member, MemberStatus } from "@/features/administration/types";

/**
 * Who works in this laboratory — docs/PRD.md §4, docs/DESIGN.md §22, §64.
 *
 * The screen a laboratory could not be run without, and the one the system
 * went longest without having: until it existed, adding a second member meant
 * a development script that refuses to run in production.
 *
 * ## Access and branches are columns, not a detail page
 *
 * The question an administrator opens this on is almost never "what is this
 * person's phone number" — it is "who can verify results", or "why can this
 * technician not see Andheri". Both are answerable from the table without
 * opening anything, which is what the branch filter is for too.
 *
 * ## Retired members are hidden, not absent
 *
 * The default list is who works here now. Somebody who has left is still a
 * record — their name is on results they verified — so the status filter
 * reaches them rather than a separate screen.
 */
export default function MembersPage() {
  const { can } = useAuth();
  const branches = useCatalogueOptions("branches");

  const [status, setStatus] = useState<MemberStatus | "ALL">("ACTIVE");
  const [branchId, setBranchId] = useState("");

  const list = usePaginatedList<Member>("members", {
    status,
    branchId: branchId === "" ? undefined : branchId,
  });

  const [inviting, setInviting] = useState(false);
  const [managing, setManaging] = useState<Member | null>(null);

  const canManage = can("user:manage");

  if (!can("user:read")) {
    return (
      <Alert tone="info" title="No access to members">
        You do not have permission to view the people in this laboratory. An administrator can grant
        it.
      </Alert>
    );
  }

  const columns: readonly Column<Member>[] = [
    {
      key: "person",
      header: "Person",
      render: (row) => (
        <span className="flex flex-col">
          <span className="text-ink">{row.name}</span>
          <span className="font-mono text-caption text-ink-muted">{row.email}</span>
        </span>
      ),
    },
    {
      key: "permissions",
      header: "Access",
      render: (row) =>
        // Ownership is stated instead of a count, never beside one. The
        // owner holds every permission by owning the account, so a figure
        // would describe their access with the one fact that does not
        // determine it.
        //
        // Plain text rather than a `StatusBadge`: that palette is business
        // *status* and is never borrowed for anything else (docs/DESIGN.md
        // §6, §7). Ownership is not a status — it does not change.
        row.isOwner ? (
          <span className="text-small font-medium text-ink">Account owner</span>
        ) : row.permissions.length === 0 ? (
          // Worth saying out loud: a member with no permissions can sign in
          // and do nothing, which looks to them like a broken account.
          <span className="text-small text-warning">Not configured</span>
        ) : (
          // A count, not the codes. There can be forty of them, the drawer
          // is where they are read one by one, and a cell listing
          // `patient:create, patient:read, …` is unreadable in both senses.
          <span className="text-small text-ink-secondary">
            {row.permissions.length === 1
              ? "1 permission"
              : `${String(row.permissions.length)} permissions`}
          </span>
        ),
    },
    {
      key: "branches",
      header: "Branches",
      render: (row) =>
        row.branches.length === 0 ? (
          <span className="text-small text-warning">No branch</span>
        ) : (
          <span className="text-small text-ink-secondary">
            {row.branches.map((branch) => branch.code).join(", ")}
          </span>
        ),
    },
    {
      key: "status",
      header: "Access",
      width: "130px",
      render: (row) => (
        <StatusBadge tone={MEMBER_STATUS_TONE[row.status]}>
          {MEMBER_STATUS_LABEL[row.status]}
        </StatusBadge>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      width: "110px",
      render: (row) => (
        <Button type="button" size="sm" variant="ghost" onClick={() => setManaging(row)}>
          {canManage ? "Manage" : "View"}
        </Button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Members"
        description="Who can sign in to this laboratory, what they may do, and where."
        action={
          canManage ? (
            <Button type="button" variant="primary" onClick={() => setInviting(true)}>
              <UserPlus aria-hidden="true" className="size-4" />
              Add member
            </Button>
          ) : undefined
        }
      />

      <FilterBar
        search={
          <SearchInput
            label="Search members"
            placeholder="Name or email"
            value={list.search}
            onChange={(event) => list.setSearch(event.target.value)}
            onClear={() => list.setSearch("")}
          />
        }
        chips={
          <>
            {/* The default is who works here now. A list showing people who
                have left says so — their names are still on past work, so
                the two are easy to confuse. */}
            {status === "ACTIVE" ? null : (
              <FilterChip
                label="Access"
                value={status === "ALL" ? "Everyone" : MEMBER_STATUS_LABEL[status]}
                onRemove={() => setStatus("ACTIVE")}
              />
            )}
            {branchId === "" ? null : (
              <FilterChip
                label="Branch"
                value={branches.find((branch) => branch.value === branchId)?.label ?? "Selected"}
                onRemove={() => setBranchId("")}
              />
            )}
          </>
        }
      >
        <SegmentedControl<MemberStatus | "ALL">
          label="Access"
          value={status}
          onChange={setStatus}
          segments={[
            { value: "ACTIVE", label: "Active" },
            { value: "INACTIVE", label: "Withdrawn" },
            { value: "ALL", label: "Everyone" },
          ]}
        />

        {branches.length > 1 ? (
          <FilterField label="Branch">
            <Select
              aria-label="Branch"
              value={branchId}
              onChange={(event) => setBranchId(event.target.value)}
              className={FILTER_CONTROL}
            >
              <option value="">Any branch</option>
              {branches.map((branch) => (
                <option key={branch.value} value={branch.value}>
                  {branch.label}
                </option>
              ))}
            </Select>
          </FilterField>
        ) : null}
      </FilterBar>

      {list.error ? <Alert tone="error">{list.error}</Alert> : null}

      <DataTable
        caption="Members of this laboratory"
        columns={columns}
        rows={list.rows}
        rowKey={(row) => row.membershipId}
        loading={list.loading}
        loadingLabel="Loading members"
        // The whole row opens the member drawer for the mouse; the Manage
        // button in the row is what a keyboard uses.
        onRowClick={setManaging}
        emptyState={
          <EmptyState
            title={
              list.search === ""
                ? "Nobody matches this filter."
                : `No member matches “${list.search}”.`
            }
            description={
              status === "ACTIVE" && list.search === ""
                ? "Everyone here has been withdrawn, or nobody has been added yet."
                : undefined
            }
            action={
              canManage && list.search === "" ? (
                <Button type="button" variant="primary" onClick={() => setInviting(true)}>
                  Add the first member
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

      <InviteDrawer
        open={inviting}
        onClose={() => setInviting(false)}
        onInvited={() => list.reload()}
      />

      <MemberDrawer
        member={managing}
        onClose={() => setManaging(null)}
        onChanged={() => list.reload()}
      />
    </div>
  );
}
