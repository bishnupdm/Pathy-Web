"use client";

import { useState } from "react";
import { LifeBuoy, Plus } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { formatDateTime, formatPhone } from "@/lib/format";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useToast } from "@/lib/use-toast";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { RecordTable } from "@/components/ui/record-table";
import { LoadFailed } from "@/features/business/parts";
import { TicketForm } from "./ticket-form";

/** docs/API.md §26.6. */
export interface Ticket {
  id: string;
  number: number;
  subject: string;
  message: string;
  phone: string;
  raisedBy: string;
  createdAt: string;
  resolvedAt: string | null;
  answer: string;
}

const COLUMNS: Column<Ticket>[] = [
  {
    key: "ticket",
    header: "Ticket",
    render: (row) => (
      <span className="font-medium wrap-anywhere">
        #{row.number} {row.subject}
      </span>
    ),
  },
  {
    key: "message",
    header: "What happened",
    render: (row) => (
      <div className="max-w-(--measure-prose) wrap-anywhere whitespace-pre-line text-ink-secondary">
        {row.message}
        {row.answer ? (
          <p className="mt-sm text-ink">
            <span className="font-semibold">Our answer:</span> {row.answer}
          </p>
        ) : null}
      </div>
    ),
  },
  {
    key: "raised",
    header: "Raised",
    render: (row) => (
      <div className="whitespace-nowrap">
        {formatDateTime(row.createdAt)}
        <span className="block text-small text-ink-muted">
          {row.raisedBy}, {formatPhone(row.phone)}
        </span>
      </div>
    ),
  },
  {
    key: "status",
    header: "Status",
    render: (row) =>
      row.resolvedAt ? (
        <StatusBadge tone="completed" size="sm">
          Resolved
        </StatusBadge>
      ) : (
        <StatusBadge tone="pending" size="sm">
          Open
        </StatusBadge>
      ),
  },
];

/**
 * Asking the people who run this software for help (docs/SAAS_PLAN.md §6.1).
 *
 * For everybody signed in: whoever met the problem is who can describe it. The
 * server decides whose tickets are listed.
 */
export function Support() {
  const { user } = useAuth();
  const toast = useToast();
  const list = usePaginatedList<Ticket>("account/tickets", {}, { urlState: true });
  const [raising, setRaising] = useState(false);
  const owner = user?.activeTenant?.isOwner === true;

  const raise = (
    <Button
      variant="primary"
      icon={<Plus aria-hidden="true" className="size-4" />}
      onClick={() => setRaising(true)}
    >
      Raise a ticket
    </Button>
  );

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Support"
        description={
          owner
            ? "Tell us about a problem and we will call you. You see every ticket from this laboratory."
            : "Tell us about a problem and we will call you. You see the tickets you raised."
        }
        action={raise}
      />

      {list.error ? (
        <LoadFailed what="your tickets" reason={list.error} onRetry={list.reload} />
      ) : (
        <>
          <RecordTable
            caption="Support tickets"
            columns={COLUMNS}
            rows={list.rows}
            rowKey={(row) => row.id}
            loading={list.loading}
            emptyState={
              <EmptyState
                icon={<LifeBuoy aria-hidden="true" className="size-5" />}
                title="No tickets yet"
                description="When something does not work, raise a ticket and we will call you."
              />
            }
          />
          <Pagination
            page={list.page}
            pageSize={list.meta.pageSize ?? 25}
            total={list.meta.total ?? 0}
            onPageChange={list.setPage}
          />
        </>
      )}

      <Modal open={raising} title="Raise a ticket" onClose={() => setRaising(false)}>
        <TicketForm
          phone={user?.phone ?? ""}
          onClose={() => setRaising(false)}
          onRaised={(ticket) => {
            setRaising(false);
            toast.success(`Ticket #${String(ticket.number)} is raised. We will call you.`);
          }}
        />
      </Modal>
    </div>
  );
}
