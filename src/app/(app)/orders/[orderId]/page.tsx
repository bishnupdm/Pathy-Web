"use client";

import { use, useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ClipboardList, Ellipsis, FilePlus2, FileText } from "lucide-react";

import { ApiError, apiData } from "@/lib/api-client";
import { recallData } from "@/lib/last-answers";
import { useAuth } from "@/lib/auth-context";
import { formatDateTime } from "@/lib/format";
import { usePart } from "@/lib/use-part";
import type { Part } from "@/lib/use-part";
import { useToast } from "@/lib/use-toast";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { BackLink } from "@/components/ui/back-link";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Menu, MenuItem } from "@/components/ui/menu";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { raiseInvoice } from "@/features/billing/raise-invoice";
import type { Invoice } from "@/features/billing/types";
import { BillCard, ReportCard, SamplesCard } from "@/features/orders/case-rail";
import { CaseTests } from "@/features/orders/case-tests";
import { ORDER_LABEL, ORDER_TONE, PRIORITY_LABEL } from "@/features/orders/types";
import type { Order, OrderItem } from "@/features/orders/types";
import { PatientIdentityCard } from "@/features/patients/patient-identity-card";
import { patientName } from "@/features/patients/types";
import { useReportPreview } from "@/features/report-identity/use-report-preview";
import { renderFailure, reportCoverage } from "@/features/reports/types";
import type { RenderFailure, ReportDetail } from "@/features/reports/types";
import { resultHref } from "@/features/results/types";
import { specimenSituation } from "@/features/samples/lineage";
import type { Sample } from "@/features/samples/types";

/** The one thing to do next. It is the page's only filled button. */
interface NextStep {
  label: string;
  busyLabel?: string;
  icon: ReactNode;
  act: () => void;
}

const refusedAs =
  (title: string) =>
  (caught: unknown): RenderFailure => ({
    tone: "error",
    title,
    message: caught instanceof ApiError ? caught.message : "Check the connection and try again.",
  });

/**
 * One case: who it is for, its tests, its bill and its report
 * (docs/UI_IMPLEMENTATION_PLAN.md §AU).
 *
 * The case is the order. Its bill, report and samples each have their own
 * grant, so each loads on its own and says so when it did not: a bill that
 * could not be read once looked like a case that had none.
 *
 * Money is shown as the server totalled it. Once billed the case is frozen,
 * and the server refuses to change or cancel it until the bill is cancelled
 * (docs/PHASES.md §15).
 */
export default function CasePage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = use(params);
  const { can } = useAuth();
  const router = useRouter();
  const toast = useToast();

  const [order, setOrder] = useState<Order | null>(
    () => recallData<Order>(`/api/v1/orders/${orderId}`) ?? null,
  );
  const [loadError, setLoadError] = useState<{ message: string; missing: boolean } | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<RenderFailure | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const base = `/api/v1/orders/${orderId}`;
  const [invoices, reloadBill] = usePart<Invoice[]>(
    can("billing:read") ? `/api/v1/invoices?orderId=${orderId}&status=ALL&pageSize=5` : null,
  );
  const [report, reloadReport] = usePart<ReportDetail | null>(
    can("report:read") ? `${base}/report` : null,
  );
  const [samples, reloadSamples] = usePart<Sample[]>(can("sample:read") ? `${base}/samples` : null);
  const preview = useReportPreview(orderId);

  // A cancelled bill does not hold the case: another may be raised.
  const bill = useMemo<Part<Invoice | null>>(
    () =>
      invoices.state === "ready"
        ? {
            state: "ready",
            data: invoices.data.find((row) => row.status !== "CANCELLED") ?? null,
          }
        : invoices,
    [invoices],
  );

  useEffect(() => {
    const controller = new AbortController();
    apiData<Order>(base, { signal: controller.signal }).then(
      (loaded) => {
        if (controller.signal.aborted) return;
        setOrder(loaded);
        setLoadError(null);
      },
      (caught: unknown) => {
        if (controller.signal.aborted) return;
        const missing = caught instanceof ApiError && caught.status === 404;
        setLoadError({
          missing,
          message: missing
            ? "That case does not exist in this laboratory."
            : "Check the connection and try again.",
        });
      },
    );
    return () => controller.abort();
  }, [base, refreshToken]);

  const reload = useCallback(() => {
    setRefreshToken((token) => token + 1);
    reloadBill();
    reloadReport();
    reloadSamples();
  }, [reloadBill, reloadReport, reloadSamples]);

  const back = <BackLink href="/orders">Cases</BackLink>;

  if (order === null) {
    return loadError === null ? (
      <DetailSkeleton label="Loading the case" />
    ) : (
      <div className="flex flex-col gap-lg">
        {back}
        <Alert
          tone="error"
          title={loadError.missing ? "Case not found" : "Could not load this case"}
          action={
            loadError.missing ? undefined : (
              <Button type="button" size="sm" onClick={reload}>
                Try again
              </Button>
            )
          }
        >
          {loadError.message}
        </Alert>
      </div>
    );
  }

  const live = order.status !== "CANCELLED";
  const open = order.status === "CONFIRMED" || order.status === "IN_PROGRESS";
  const coverage = reportCoverage(order.items);

  /** Every write reads the case back, so a refusal shows what is really so. */
  async function run<T>(
    work: () => Promise<T>,
    done: (result: T) => void,
    refused: (caught: unknown) => RenderFailure,
  ) {
    setBusy(true);
    setFailure(null);
    try {
      done(await work());
    } catch (caught) {
      setFailure(refused(caught));
    } finally {
      setBusy(false);
      reload();
    }
  }

  async function cancelCase() {
    setBusy(true);
    setCancelError(null);
    try {
      await apiData(`${base}/cancel`, { method: "POST" });
      setCancelling(false);
      toast.success("Case cancelled", order?.orderNumber);
    } catch (caught) {
      setCancelError(
        caught instanceof ApiError ? caught.message : "Could not cancel the case. Try again.",
      );
    } finally {
      setBusy(false);
      reload();
    }
  }

  /** Bill it, then fill it in, then report it. */
  function nextStep(current: Order): NextStep | null {
    if (!live) return null;

    if (bill.state === "ready" && bill.data === null && can("billing:create")) {
      return {
        label: "Create bill",
        busyLabel: "Creating the bill…",
        icon: <FilePlus2 aria-hidden="true" className="size-4" />,
        // No amount is sent: the server takes it from the case.
        act: () =>
          void run(
            () => raiseInvoice(current.id),
            (raised) => router.push(`/billing/${raised.id}`),
            refusedAs("Could not create the bill"),
          ),
      };
    }

    const waiting = current.items.find(
      (item) => item.test !== null && item.status !== "CANCELLED" && item.status !== "COMPLETED",
    );
    if (waiting) {
      return can("result:enter")
        ? {
            label: "Enter results",
            icon: <ClipboardList aria-hidden="true" className="size-4" />,
            act: () => router.push(resultHref(waiting.id, waiting.test?.resultType)),
          }
        : null;
    }

    if (report.state !== "ready" || coverage.total === 0) return null;
    if (report.data === null) {
      return can("report:generate")
        ? {
            label: "Generate report",
            busyLabel: "Generating…",
            icon: <FileText aria-hidden="true" className="size-4" />,
            act: () =>
              void run(
                () => apiData<ReportDetail>(`${base}/report`, { method: "POST" }),
                (made) =>
                  toast.success(
                    "Report generated — it still has to be released",
                    made.report.reportNumber,
                  ),
                (caught) => renderFailure(caught, "Could not generate a report for this case."),
              ),
          }
        : null;
    }
    const made = report.data.report;
    return made.status !== "RELEASED" && can("report:release")
      ? {
          label: "Release report",
          icon: <FileText aria-hidden="true" className="size-4" />,
          act: () => router.push(`/reports/${made.id}`),
        }
      : null;
  }

  const next = nextStep(order);

  // Offered only once it is known that nothing is billed. A caller who may
  // not read bills cannot know, and the server answers for them.
  const cancellable =
    open &&
    can("order:cancel") &&
    (bill.state === "off" || (bill.state === "ready" && bill.data === null));
  const startable = order.status === "CONFIRMED" && can("order:update");
  const previewable = live && can("report:read");

  // Without `sample:read` the tubes are unknown, not absent, so nothing is said.
  const situationFor = (item: OrderItem) =>
    samples.data === null ? null : specimenSituation(samples.data, item.id);

  const problem = failure ?? preview.failure;

  return (
    <div className="flex flex-col gap-lg">
      {back}

      <header className="flex flex-wrap items-center justify-between gap-lg">
        <div className="flex flex-col gap-sm">
          <div className="flex flex-wrap items-center gap-sm">
            <h1 className="text-page-title text-ink">Case {order.orderNumber}</h1>
            <StatusBadge tone={ORDER_TONE[order.status]}>{ORDER_LABEL[order.status]}</StatusBadge>
            {order.priority === "ROUTINE" ? null : (
              <StatusBadge tone="verification">{PRIORITY_LABEL[order.priority]}</StatusBadge>
            )}
          </div>
          {live && coverage.total > 0 ? (
            <p className="flex items-center gap-sm text-small text-ink-secondary">
              <span
                aria-hidden="true"
                className="h-1.5 w-32 overflow-hidden rounded-pill bg-border"
              >
                <span
                  className="block h-full rounded-pill bg-status-completed-fg"
                  style={{ width: `${String((coverage.reported / coverage.total) * 100)}%` }}
                />
              </span>
              <span data-numeric>
                {coverage.reported} of {coverage.total} {coverage.total === 1 ? "test" : "tests"}{" "}
                reported
              </span>
            </p>
          ) : null}
        </div>

        <div className="flex items-center gap-sm max-tablet:w-full">
          {next ? (
            <Button
              type="button"
              variant="primary"
              icon={next.icon}
              loading={busy && !cancelling}
              loadingLabel={next.busyLabel}
              onClick={next.act}
              className="max-tablet:flex-1"
            >
              {next.label}
            </Button>
          ) : null}
          {startable || previewable || cancellable ? (
            <Menu
              label="More actions"
              bordered
              trigger={<Ellipsis aria-hidden="true" className="size-4" />}
            >
              {previewable ? (
                <MenuItem disabled={preview.busy} onSelect={() => void preview.open()}>
                  {preview.busy ? "Opening the preview…" : "Preview report"}
                </MenuItem>
              ) : null}
              {startable ? (
                <MenuItem
                  disabled={busy}
                  onSelect={() =>
                    void run(
                      () =>
                        apiData(`${base}/status`, {
                          method: "PUT",
                          body: { status: "IN_PROGRESS" },
                        }),
                      () => toast.success("Work started", order.orderNumber),
                      refusedAs("Could not start work on this case"),
                    )
                  }
                >
                  Mark as in progress
                </MenuItem>
              ) : null}
              {cancellable ? (
                <MenuItem tone="danger" onSelect={() => setCancelling(true)}>
                  Cancel case…
                </MenuItem>
              ) : null}
            </Menu>
          ) : null}
        </div>
      </header>

      {problem ? (
        <Alert tone={problem.tone} title={problem.title}>
          {problem.message}
        </Alert>
      ) : null}
      {loadError ? (
        <Alert
          tone="error"
          action={
            <Button type="button" size="sm" onClick={reload}>
              Try again
            </Button>
          }
        >
          Could not refresh this case. What is shown may be out of date.
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-lg min-[1280px]:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-lg">
          {order.patient ? (
            <PatientIdentityCard
              patient={order.patient}
              href={`/patients/${order.patient.id}`}
              about={[
                { label: "Referred by", value: order.visit?.doctor?.name ?? "Self" },
                ...(order.branch ? [{ label: "Branch", value: order.branch.name }] : []),
                { label: "Registered", value: formatDateTime(order.createdAt) },
              ]}
            />
          ) : null}

          <section aria-labelledby="tests-heading" className="flex flex-col gap-md">
            <h2 id="tests-heading" className="text-section-title text-ink">
              Tests
            </h2>
            <CaseTests order={order} situationFor={situationFor} />
          </section>
        </div>

        <div className="grid grid-cols-1 items-start gap-lg tablet:max-[1279px]:grid-cols-2 tablet:max-[1279px]:grid-rows-[auto_1fr] tablet:max-[1279px]:[&>:first-child]:row-span-2">
          <BillCard order={order} bill={bill} onRetry={reloadBill} />
          {report.state === "off" ? null : (
            <ReportCard
              report={report}
              reported={coverage.reported}
              total={coverage.total}
              onRetry={reloadReport}
            />
          )}
          <SamplesCard orderId={order.id} samples={samples} onRetry={reloadSamples} />
        </div>
      </div>

      <ConfirmDialog
        open={cancelling}
        title="Cancel this case?"
        consequence="Its tests are withdrawn: nothing more can be collected, reported or billed on it. This cannot be undone."
        confirmLabel="Cancel case"
        cancelLabel="Keep it"
        tone="destructive"
        busy={busy}
        busyLabel="Cancelling…"
        error={cancelError}
        onClose={() => {
          setCancelling(false);
          setCancelError(null);
        }}
        onConfirm={() => void cancelCase()}
      >
        <p className="text-small text-ink-secondary">
          {order.orderNumber}
          {order.patient ? ` · ${patientName(order.patient)}` : ""}
        </p>
      </ConfirmDialog>
    </div>
  );
}
