"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarPlus, Pencil } from "lucide-react";

import { ApiError, apiData, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/lib/use-toast";
import { formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { StickyBar } from "@/components/ui/sticky-bar";
import { Tabs } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/status-badge";
import { DeliveryConsentSection } from "@/features/patients/delivery-consent";
import { PatientForm } from "@/features/patients/patient-form";
import { PatientIdentityCard } from "@/features/patients/patient-identity-card";
import { VisitForm } from "@/features/visits/visit-form";
import { VISIT_LABEL, VISIT_TONE, patientName } from "@/features/patients/types";
import type { Patient, Visit } from "@/features/patients/types";
import { ORDER_LABEL, ORDER_TONE } from "@/features/orders/types";
import type { OrderSummary } from "@/features/orders/types";

interface History {
  patient: Patient;
  visits: Visit[];
}

type Section = "visits" | "orders" | "delivery";

/**
 * The patient profile — docs/DESIGN.md §27.
 *
 * Identity and the actions that follow from it at the top, the history
 * below. A receptionist arrives here to do one of two things: start a
 * visit, or check what happened last time.
 *
 * ## Tabs, not three stacked sections
 *
 * Visits, orders and delivery consent used to be stacked full-width, so
 * reaching the orders meant scrolling past however many visits the patient
 * has — and the identity scrolled away with them. The identity card now
 * stays put and the histories share one panel
 * (docs/UI_IMPLEMENTATION_PLAN.md §F.4).
 *
 * Tabs are local state rather than a URL segment: these are three views of
 * one record, not three places, and a receptionist switching between them
 * should not add three entries to the back button.
 *
 * Only the identifying fields a laboratory needs are shown. The address
 * sits behind the edit drawer rather than on the page, because a profile
 * left open on a reception screen should not display more than the work
 * requires (§65).
 */
export default function PatientDetailPage({ params }: { params: Promise<{ patientId: string }> }) {
  const { patientId } = use(params);
  const { can } = useAuth();
  const toast = useToast();

  const [patient, setPatient] = useState<Patient | null>(null);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [creatingVisit, setCreatingVisit] = useState(false);
  const [section, setSection] = useState<Section>("visits");
  /** Bumped to refetch after a mutation. */
  const [refreshToken, setRefreshToken] = useState(0);

  const reload = useCallback(() => setRefreshToken((token) => token + 1), []);

  const canSeeHistory = can("visit:read");
  const canCreateVisit = can("visit:create");
  const canSeeOrders = can("order:read");
  const canOrder = can("order:create");

  /**
   * Fetched directly in the effect, with state touched only once it
   * resolves — a synchronous loading flag would cascade a render before the
   * request began. `active` discards a response that arrives after the
   * component moved on.
   *
   * History needs `visit:read` as well as `patient:read`; a caller holding
   * only the latter reads the patient alone rather than being shown an
   * error for something they did not ask for.
   */
  useEffect(() => {
    const controller = new AbortController();

    const request = canSeeHistory
      ? apiRequest<History>(`/api/v1/patients/${patientId}/history`, {
          signal: controller.signal,
        }).then((result) => result.data)
      : apiData<Patient>(`/api/v1/patients/${patientId}`, { signal: controller.signal }).then(
          (row) => ({ patient: row, visits: [] }),
        );

    request
      .then((history) => {
        if (controller.signal.aborted) return;
        setPatient(history.patient);
        setVisits(history.visits);
        setError(null);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          caught instanceof ApiError && caught.status === 404
            ? "That patient does not exist in this laboratory."
            : "Could not load this patient.",
        );
        setLoading(false);
      });

    return () => controller.abort();
  }, [patientId, canSeeHistory, refreshToken]);

  /**
   * The patient's orders.
   *
   * Fetched separately rather than folded into `/history`, because reading
   * orders is its own grant: `@RequirePermissions` demands *all* the codes a
   * route lists, so adding `order:read` to the history endpoint would hide
   * visits from everyone who cannot see orders.
   */
  useEffect(() => {
    if (!canSeeOrders) return;
    const controller = new AbortController();

    apiRequest<OrderSummary[]>("/api/v1/orders", {
      query: { patientId, status: "ALL", pageSize: 50 },
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setOrders(result.data);
      })
      .catch(() => {
        // An order list that fails to load must not take the patient record
        // down with it; the section renders empty.
        if (!controller.signal.aborted) setOrders([]);
      });

    return () => controller.abort();
  }, [patientId, canSeeOrders, refreshToken]);

  if (loading) return <DetailSkeleton label="Loading the patient" />;

  if (error || !patient) {
    return (
      <div className="flex flex-col gap-lg">
        <Alert tone="error" title="Patient not available">
          {error ?? "Could not load this patient."}
        </Alert>
        <Link href="/patients" className="text-body text-primary hover:underline">
          Back to patients
        </Link>
      </div>
    );
  }

  const visitColumns: Column<Visit>[] = [
    {
      key: "visitNumber",
      header: "Visit",
      width: "150px",
      render: (row) => <span className="font-mono text-small text-ink">{row.visitNumber}</span>,
    },
    {
      key: "visitDate",
      header: "Date",
      width: "190px",
      render: (row) => (
        <span className="text-small text-ink-secondary" data-numeric>
          {formatDateTime(row.visitDate)}
        </span>
      ),
    },
    {
      key: "branch",
      header: "Branch",
      render: (row) => (
        <span className="text-small text-ink-secondary">{row.branch?.name ?? "—"}</span>
      ),
    },
    {
      key: "doctor",
      header: "Referred by",
      render: (row) => (
        <span className="text-small text-ink-secondary">{row.doctor?.name ?? "Walk-in"}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      width: "140px",
      render: (row) => (
        <StatusBadge tone={VISIT_TONE[row.status]} size="sm">
          {VISIT_LABEL[row.status]}
        </StatusBadge>
      ),
    },
    ...(canOrder
      ? [
          {
            key: "order",
            header: "Actions",
            width: "130px",
            render: (row: Visit) =>
              row.status === "OPEN" ? (
                <Link
                  href={`/visits/${row.id}/order`}
                  className="rounded-sm px-sm py-xs text-small text-primary transition-colors duration-fast hover:bg-primary-soft"
                >
                  Order tests
                </Link>
              ) : (
                <span className="px-sm text-small text-ink-muted">—</span>
              ),
          },
        ]
      : []),
  ];

  const orderColumns: Column<OrderSummary>[] = [
    {
      key: "orderNumber",
      header: "Order",
      width: "170px",
      render: (row) => (
        <Link
          href={`/orders/${row.id}`}
          className="font-mono text-small text-primary hover:underline"
        >
          {row.orderNumber}
        </Link>
      ),
    },
    {
      key: "createdAt",
      header: "Placed",
      width: "185px",
      render: (row) => (
        <span className="text-small text-ink-secondary" data-numeric>
          {formatDateTime(row.createdAt)}
        </span>
      ),
    },
    {
      key: "netAmount",
      header: "Total",
      numeric: true,
      width: "130px",
      render: (row) => <span className="text-ink">{formatMoney(row.netAmount)}</span>,
    },
    {
      key: "status",
      header: "Status",
      width: "150px",
      render: (row) => (
        <StatusBadge tone={ORDER_TONE[row.status]} size="sm">
          {ORDER_LABEL[row.status]}
        </StatusBadge>
      ),
    },
  ];

  const tabs = [
    { value: "visits" as const, label: "Visits", count: visits.length },
    ...(canSeeOrders ? [{ value: "orders" as const, label: "Orders", count: orders.length }] : []),
    { value: "delivery" as const, label: "Report delivery" },
  ];

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        crumbs={[{ label: "Patients", href: "/patients" }, { label: patientName(patient) }]}
        title={patientName(patient)}
        action={
          canCreateVisit ? (
            <Button
              type="button"
              variant="primary"
              icon={<CalendarPlus aria-hidden="true" className="size-4" />}
              onClick={() => setCreatingVisit(true)}
            >
              New visit
            </Button>
          ) : undefined
        }
        secondaryAction={
          can("patient:update") ? (
            <Button
              type="button"
              icon={<Pencil aria-hidden="true" className="size-4" />}
              onClick={() => setEditing(true)}
            >
              Edit
            </Button>
          ) : undefined
        }
      />

      {/* Identity stays visible while the history below it scrolls: the
          worst thing this screen can do is let somebody read one patient's
          record believing it is another's. */}
      <StickyBar className="-mx-xxl bg-surface px-xxl pb-md">
        <PatientIdentityCard patient={patient} />
      </StickyBar>

      <section aria-label="Patient history" className="flex flex-col gap-lg">
        <Tabs label="Patient sections" value={section} tabs={tabs} onChange={setSection} />

        {section === "visits" ? (
          canSeeHistory ? (
            <DataTable
              columns={visitColumns}
              rows={visits}
              rowKey={(row) => row.id}
              caption={`Visits for ${patientName(patient)}`}
              emptyState={
                <EmptyState
                  title="No visits recorded for this patient yet."
                  description="A visit is the attendance an order is placed against."
                  action={
                    canCreateVisit ? (
                      <Button
                        type="button"
                        variant="primary"
                        onClick={() => setCreatingVisit(true)}
                      >
                        Create the first visit
                      </Button>
                    ) : undefined
                  }
                />
              }
            />
          ) : (
            <Alert tone="info">
              You do not have permission to view this patient&rsquo;s visits.
            </Alert>
          )
        ) : null}

        {section === "orders" && canSeeOrders ? (
          <DataTable
            columns={orderColumns}
            rows={orders}
            rowKey={(row) => row.id}
            rowHref={(row) => `/orders/${row.id}`}
            caption={`Orders for ${patientName(patient)}`}
            emptyState={
              <EmptyState
                title="Nothing has been ordered for this patient yet."
                description="Orders are placed against an open visit."
              />
            }
          />
        ) : null}

        {/* Consent sits with the contact details it governs: the answer to
            "may we email this" belongs beside the address (Phase 12.3). */}
        {section === "delivery" ? <DeliveryConsentSection patientId={patient.id} /> : null}
      </section>

      <PatientForm
        open={editing}
        patient={patient}
        onClose={() => setEditing(false)}
        onSaved={(saved) => {
          setEditing(false);
          setPatient(saved);
          toast.success("Patient updated", saved.patientCode);
        }}
      />

      <VisitForm
        open={creatingVisit}
        patient={patient}
        onClose={() => setCreatingVisit(false)}
        onCreated={(visit) => {
          setCreatingVisit(false);
          toast.success("Visit created", visit.visitNumber);
          reload();
        }}
      />
    </div>
  );
}
