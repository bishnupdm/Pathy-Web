"use client";

import { use, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, FilePlus2 } from "lucide-react";

import { ApiError, apiData, apiRequest } from "@/lib/api-client";
import type { ApiMeta } from "@/lib/api-client";
import { recall } from "@/lib/last-answers";
import { useAuth } from "@/lib/auth-context";
import { useBranch } from "@/lib/branch-context";
import { useToast } from "@/lib/use-toast";
import { useUrlFilter } from "@/lib/use-url-filter";
import { Alert } from "@/components/ui/alert";
import { BackLink } from "@/components/ui/back-link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/data-table";
import { Pagination } from "@/components/ui/pagination";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { QUICK_BILL_HREF } from "@/components/shell/quick-bill";
import { DeliveryConsentSection } from "@/features/patients/delivery-consent";
import { PatientForm } from "@/features/patients/patient-form";
import { PatientHistory } from "@/features/patients/patient-history";
import type { HistoryVisit } from "@/features/patients/patient-history";
import { PatientIdentityCard } from "@/features/patients/patient-identity-card";
import { patientName } from "@/features/patients/types";
import type { Patient } from "@/features/patients/types";
import { VisitForm } from "@/features/visits/visit-form";

interface History {
  patient: Patient;
  visits: HistoryVisit[];
  /** Absent for a caller who may not read bills. */
  dueAmount?: string;
}

const pageParam = (raw: string | null) => {
  const page = Number(raw);
  return Number.isInteger(page) && page > 1 ? String(page) : "1";
};

/**
 * One patient: who they are, and everything that happened to them
 * (docs/DESIGN.md §27).
 *
 * One request answers the whole page. The server leaves out whatever the
 * caller has no grant for, so nothing here is asked for and refused.
 */
export default function PatientDetailPage({ params }: { params: Promise<{ patientId: string }> }) {
  const { patientId } = use(params);
  const { can } = useAuth();
  const { canChoose } = useBranch();
  const router = useRouter();
  const toast = useToast();

  const [page, setPage] = useUrlFilter("page", pageParam);
  const [kept] = useState(() =>
    recall<History>(`/api/v1/patients/${patientId}/history`, { page: 1 }),
  );
  const [patient, setPatient] = useState<Patient | null>(kept?.data.patient ?? null);
  const [history, setHistory] = useState<Omit<History, "patient"> | null>(kept?.data ?? null);
  const [meta, setMeta] = useState<ApiMeta>(kept?.meta ?? {});
  const [error, setError] = useState<{ message: string; missing: boolean } | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [editing, setEditing] = useState(false);
  const [creatingVisit, setCreatingVisit] = useState(false);

  const canSeeHistory = can("visit:read");
  const canCreateVisit = can("visit:create");
  const canBill = canCreateVisit && can("order:create") && can("billing:create");

  const reload = useCallback(() => {
    setError(null);
    setRefreshToken((token) => token + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    const request = canSeeHistory
      ? apiRequest<History>(`/api/v1/patients/${patientId}/history`, { query: { page }, signal })
      : apiData<Patient>(`/api/v1/patients/${patientId}`, { signal }).then((row) => ({
          data: { patient: row, visits: [] } as History,
          meta: undefined,
        }));

    request.then(
      (result) => {
        if (signal.aborted) return;
        const { patient: found, ...rest } = result.data;
        setPatient(found);
        setHistory(rest);
        setMeta(result.meta ?? {});
        setError(null);
      },
      (caught: unknown) => {
        if (signal.aborted) return;
        const missing = caught instanceof ApiError && caught.status === 404;
        setError({
          missing,
          message: missing
            ? "That patient does not exist in this laboratory."
            : "Check the connection and try again.",
        });
      },
    );

    return () => controller.abort();
  }, [patientId, canSeeHistory, page, refreshToken]);

  const failure =
    error === null ? null : (
      <Alert
        tone="error"
        title={error.missing ? "Patient not found" : "Could not load this patient"}
        action={
          error.missing ? undefined : (
            <Button type="button" size="sm" onClick={reload}>
              Try again
            </Button>
          )
        }
      >
        {error.message}
      </Alert>
    );

  const back = <BackLink href="/patients">Patients</BackLink>;

  if (patient === null || history === null) {
    return failure === null ? (
      <DetailSkeleton label="Loading the patient" />
    ) : (
      <div className="flex flex-col gap-lg">
        {back}
        {failure}
      </div>
    );
  }

  const newBill = () => router.push(`${QUICK_BILL_HREF}?patient=${patient.id}`);

  return (
    <div className="flex flex-col gap-lg">
      {back}

      <div className="grid grid-cols-1 gap-lg min-[1280px]:grid-cols-[minmax(0,1fr)_20rem]">
        <PatientIdentityCard
          patient={patient}
          dueAmount={history.dueAmount}
          onEdit={can("patient:update") ? () => setEditing(true) : undefined}
          actions={
            canCreateVisit ? (
              <>
                <Button
                  type="button"
                  variant={canBill ? "secondary" : "primary"}
                  icon={<CalendarPlus aria-hidden="true" className="size-4" />}
                  onClick={() => setCreatingVisit(true)}
                >
                  New visit
                </Button>
                {canBill ? (
                  <Button
                    type="button"
                    variant="primary"
                    icon={<FilePlus2 aria-hidden="true" className="size-4" />}
                    onClick={newBill}
                  >
                    New bill
                  </Button>
                ) : null}
              </>
            ) : undefined
          }
        />
        <DeliveryConsentSection patientId={patient.id} />
      </div>

      <section aria-labelledby="history-heading" className="flex flex-col gap-md">
        <h2 id="history-heading" className="text-section-title text-ink">
          History
        </h2>
        {failure !== null ? (
          // In place of the list: an empty one would say nothing happened.
          failure
        ) : !canSeeHistory ? (
          <Alert tone="info">You do not have permission to view this patient&rsquo;s visits.</Alert>
        ) : history.visits.length === 0 && (meta.total ?? 0) > 0 ? (
          // A bookmark past the end, which is not a patient with no history.
          <Alert
            tone="info"
            action={
              <Button type="button" size="sm" onClick={() => setPage("1")}>
                Go to the first page
              </Button>
            }
          >
            There is nothing on this page.
          </Alert>
        ) : history.visits.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface px-lg py-huge">
            <EmptyState
              title="Nothing has happened yet."
              description="Bills, tests and reports for this patient will be listed here."
              action={
                canBill ? (
                  <Button type="button" variant="primary" onClick={newBill}>
                    Create the first bill
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            <PatientHistory
              visits={history.visits}
              patientName={patientName(patient)}
              canOrder={can("order:create")}
              showBranch={canChoose}
            />
            <Pagination
              page={meta.page ?? 1}
              pageSize={meta.pageSize ?? 25}
              total={meta.total ?? 0}
              onPageChange={(next) => setPage(String(next))}
            />
          </>
        )}
      </section>

      <PatientForm
        open={editing}
        patient={patient}
        onClose={() => setEditing(false)}
        onSaved={(saved) => {
          setEditing(false);
          setPatient(saved);
          toast.success("Patient updated", patientName(saved));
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
