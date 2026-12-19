"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ScanLine } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { tabHref } from "@/features/operations/tabs";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useToast } from "@/lib/use-toast";
import { formatDateTime } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { Surface } from "@/components/ui/surface";
import { StatusBadge } from "@/components/status-badge";
import { patientName } from "@/features/patients/types";
import { PRIORITY_LABEL } from "@/features/orders/types";
import { RejectSampleForm } from "@/features/samples/reject-form";
import { ScanNotice } from "@/features/samples/scan-notice";
import { useScan } from "@/features/samples/use-scan";
import { describeTransition, mintEventId, transitionSample } from "@/features/samples/transition";
import { SAMPLE_LABEL, SAMPLE_TONE, sampleTests } from "@/features/samples/types";
import type { Sample } from "@/features/samples/types";

/**
 * Specimen reception — docs/UI_IMPLEMENTATION_PLAN.md §S.6.3 (UI-17).
 *
 * A screen with one job: a rack of tubes arrives from the collection room or
 * a courier, and each one is scanned, checked against the patient it claims,
 * and accepted or refused.
 *
 * ## Why it is its own route rather than a filter on Collection
 *
 * `docs/UI_IMPLEMENTATION_PLAN.md` §F.12 argued the opposite — that reception
 * is an action on the sample and should not become a separate route — and
 * §S.6.3 supersedes it for two reasons that note did not weigh. Reception
 * has a **permission of its own**, `sample:receive`, which a collector does
 * not hold and a technician does; a screen shared with collection cannot
 * gate that. And the interaction is a **loop** — scan, look, accept, scan —
 * which has to keep focus in one box, and a filtered list of links cannot.
 *
 * `/samples/[sampleId]` keeps its own Receive button. This route is
 * additive, which is what that note's own principle intends.
 *
 * ## The loop
 *
 * The scan box holds focus and gets it back after every accept, so a rack
 * is worked without touching the mouse and without a navigation. Nothing is
 * marked before the server answers, and the queue beneath reloads from the
 * server afterwards — so what is rendered is what the laboratory holds, not
 * what this screen assumed (§S.10 criteria 6–7).
 *
 * The queue is there for a desk with no scanner, and for the operator who
 * wants to see how much is still coming.
 *
 * ## Permissions
 *
 * Receiving needs `sample:receive`; reading the specimen and the queue needs
 * `sample:read`. Both are checked, because a caller holding only the first
 * would otherwise meet a refusal from the list rather than an explanation
 * here. The rail's entry asks for the same pair.
 */
export default function ReceptionPage() {
  const { can } = useAuth();

  // The gate is here, above every other hook, so a caller who may not be
  // on this screen does not cause the queue to be requested at all. Not
  // requested and then hidden — not requested (the rule the command
  // palette already follows).
  if (!can("sample:receive") || !can("sample:read")) {
    return (
      <Alert tone="info" title="No access to specimen reception">
        Receiving a specimen into the laboratory needs both the reception and the specimen-reading
        permissions. An administrator can grant them.
      </Alert>
    );
  }

  return <ReceptionDesk />;
}

function ReceptionDesk() {
  const { can } = useAuth();
  const { branchId } = useBranch();
  const toast = useToast();

  const scanner = useScan();
  const [typed, setTyped] = useState("");
  const [accepting, setAccepting] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<Sample | null>(null);

  /** The scan box, so focus can be returned to it after every accept. */
  const scanBox = useRef<HTMLInputElement>(null);

  // No filters of its own — but the page a clerk is on survives a trip to a
  // specimen and back, which is the whole of PRA-015 here.
  const queue = usePaginatedList<Sample>(
    "samples",
    { status: "COLLECTED", branchId: branchFilter(branchId) },
    { urlState: true },
  );

  function focusScanBox() {
    scanBox.current?.focus();
    scanBox.current?.select();
  }

  async function onScan(event: React.FormEvent) {
    event.preventDefault();
    setRefusal(null);
    const outcome = await scanner.resolve(typed);
    // The code is cleared only once it resolved to one specimen. An unknown
    // or ambiguous code stays in the box to be re-read from the tube.
    if (outcome.kind === "resolved") setTyped("");
    focusScanBox();
  }

  /**
   * Accept the specimen on screen.
   *
   * One minted event id, the button disabled while it is in flight, and a
   * 409 answered by reading the specimen's real status rather than by
   * guessing from the message — all of that is `transitionSample`
   * (§S.10 criterion 5).
   */
  async function accept(sample: Sample) {
    if (accepting) return;

    setAccepting(true);
    setRefusal(null);

    const result = await transitionSample(sample, "receive", mintEventId());

    setAccepting(false);

    if (result.kind === "moved") {
      toast.success("Specimen received", `${sample.barcode} · ${sampleTests(sample).join(", ")}`);
      scanner.reset();
    } else if (result.kind === "already") {
      // Not an error: the tube is in the building, which is the point.
      toast.show({
        tone: "info",
        message: "Already received",
        detail: `${sample.barcode} was already in the laboratory.`,
      });
      scanner.reset();
    } else {
      // Stated on the panel rather than toasted away, because the operator
      // has to decide what to do with the tube in their hand.
      setRefusal(describeTransition(result, "receive"));
    }

    queue.reload();
    focusScanBox();
  }

  const resolved = scanner.outcome.kind === "resolved" ? scanner.outcome.sample : null;

  const columns: Column<Sample>[] = [
    {
      key: "barcode",
      header: "Barcode",
      width: "170px",
      render: (row) => (
        <Link
          href={`/samples/${row.id}`}
          className="font-mono text-small text-primary hover:underline"
        >
          {row.barcode}
        </Link>
      ),
    },
    {
      key: "patient",
      header: "Patient",
      render: (row) =>
        row.order?.patient ? (
          <span className="flex flex-col">
            <span className="text-ink">{patientName(row.order.patient)}</span>
            <span className="font-mono text-caption text-ink-muted">
              {row.order.patient.patientCode}
            </span>
          </span>
        ) : (
          <span className="text-ink-muted">—</span>
        ),
    },
    {
      key: "specimen",
      header: "Specimen",
      width: "200px",
      render: (row) => (
        <span className="text-small text-ink">
          {row.sampleType?.name ?? "—"}
          {row.container ? (
            <span className="block text-caption text-ink-muted">{row.container.name}</span>
          ) : null}
        </span>
      ),
    },
    {
      key: "order",
      header: "Order",
      width: "160px",
      render: (row) => (
        <span className="flex flex-col">
          {row.order ? (
            <Link
              href={`/orders/${row.order.id}`}
              className="font-mono text-caption text-primary hover:underline"
            >
              {row.order.orderNumber}
            </Link>
          ) : (
            <span className="text-ink-muted">—</span>
          )}
          {/* Priority on every row, as a word. Rendered and never
              filterable: `SampleQueryDto` has no `priority` (B-15). */}
          {row.order?.priority && row.order.priority !== "ROUTINE" ? (
            <span className="text-caption font-semibold text-warning">
              {PRIORITY_LABEL[row.order.priority]}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: "collectedAt",
      header: "Drawn",
      width: "185px",
      render: (row) => (
        <span className="text-small text-ink-secondary" data-numeric>
          {row.collectedAt ? formatDateTime(row.collectedAt) : "—"}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      width: "190px",
      render: (row) => (
        <div className="flex gap-xs">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={accepting}
            onClick={() => void accept(row)}
            aria-label={`Receive ${row.barcode}`}
          >
            Receive
          </Button>
          {can("sample:reject") ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setRejecting(row)}
              aria-label={`Reject ${row.barcode}`}
            >
              Reject
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Specimen reception"
        description="Scan each tube as it arrives. Accept it into the laboratory, or refuse it with a reason."
        action={
          <Link href={tabHref("collection")}>
            <Button type="button" variant="secondary">
              Collection
            </Button>
          </Link>
        }
      />

      {/* The scan box is the screen. It holds focus on load and gets it
          back after every accept, so a rack is worked without the mouse. */}
      <Surface level="band" className="px-xl py-lg">
        <form onSubmit={(event) => void onScan(event)}>
          <SearchInput
            ref={scanBox}
            label="Scan a tube"
            placeholder="Scan or type a barcode, then press Enter…"
            autoFocus
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            onClear={() => {
              setTyped("");
              scanner.reset();
              focusScanBox();
            }}
          />
        </form>
        <p className="mt-sm flex items-center gap-xs text-caption text-ink-muted">
          <ScanLine aria-hidden="true" className="size-3" />A handheld scanner types the code and
          presses Enter. Only a complete barcode resolves.
        </p>
      </Surface>

      <ScanNotice
        outcome={scanner.outcome}
        onOpen={(candidate) => {
          // Resolved properly, by its own barcode, rather than navigating
          // away from the loop. The candidate carries the code, so this
          // does not depend on the queue happening to contain it.
          void scanner.resolve(candidate.barcode);
          focusScanBox();
        }}
      />

      {resolved ? (
        <ResolvedSpecimen
          sample={resolved}
          refusal={refusal}
          accepting={accepting}
          canReject={can("sample:reject")}
          onAccept={() => void accept(resolved)}
          onReject={() => setRejecting(resolved)}
          onDismiss={() => {
            scanner.reset();
            setRefusal(null);
            focusScanBox();
          }}
        />
      ) : null}

      <section aria-labelledby="reception-queue" className="flex flex-col gap-md">
        <h2 id="reception-queue" className="text-section-title text-ink">
          Awaiting reception
          {queue.meta.total === undefined ? null : (
            <span className="ml-sm text-body text-ink-muted" data-numeric>
              {queue.meta.total}
            </span>
          )}
        </h2>

        {queue.error ? <Alert tone="error">{queue.error}</Alert> : null}

        <DataTable
          columns={columns}
          rows={queue.rows}
          rowKey={(row) => row.id}
          caption="Specimens drawn and waiting to be received"
          loading={queue.loading}
          loadingLabel="Loading the reception queue"
          density="compact"
          emptyState={
            <EmptyState
              title="Nothing is waiting to be received."
              description="A specimen appears here once the collection room has drawn it."
            />
          }
        />

        <Pagination
          page={queue.meta.page ?? 1}
          pageSize={queue.meta.pageSize ?? 25}
          total={queue.meta.total ?? 0}
          onPageChange={queue.setPage}
        />
      </section>

      {rejecting ? (
        <RejectSampleForm
          open
          sample={rejecting}
          onClose={() => {
            setRejecting(null);
            focusScanBox();
          }}
          onRejected={(rejected) => {
            setRejecting(null);
            toast.success("Specimen rejected", rejected.barcode);
            scanner.reset();
            queue.reload();
            focusScanBox();
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * The tube in the operator's hand, as the server describes it.
 *
 * Identity first and largest, because the single worst outcome a reception
 * desk can produce is accepting a tube against the wrong person
 * (docs/DESIGN.md §33's reasoning, applied one step earlier).
 *
 * Accept is offered only when the server would allow it: `COLLECTED` is the
 * only status `ALLOWED_TRANSITIONS` moves to `RECEIVED`. Every other status
 * is explained rather than met with a disabled button, because a disabled
 * control says "not now" where the truth is "not ever, and here is why".
 */
function ResolvedSpecimen({
  sample,
  refusal,
  accepting,
  canReject,
  onAccept,
  onReject,
  onDismiss,
}: {
  sample: Sample;
  refusal: string | null;
  accepting: boolean;
  canReject: boolean;
  onAccept: () => void;
  onReject: () => void;
  onDismiss: () => void;
}) {
  const tests = sampleTests(sample);
  const receivable = sample.status === "COLLECTED";
  const rejectable = sample.status === "COLLECTED" || sample.status === "RECEIVED";

  return (
    <Surface
      level="raised"
      as="section"
      aria-label={`Specimen ${sample.barcode}`}
      // Announced, because the operator is looking at the tube and not at
      // the screen when the scan lands.
      role="status"
      aria-live="polite"
      className="flex flex-col gap-lg px-xl py-lg"
    >
      <div className="flex flex-wrap items-start justify-between gap-md">
        <div className="min-w-0">
          <p className="font-mono text-section-title text-ink">{sample.barcode}</p>
          <p className="mt-xs text-body text-ink">
            {sample.order?.patient ? patientName(sample.order.patient) : "Unknown patient"}
            {sample.order?.patient ? (
              <span className="ml-sm font-mono text-caption text-ink-muted">
                {sample.order.patient.patientCode}
              </span>
            ) : null}
          </p>
        </div>

        <StatusBadge tone={SAMPLE_TONE[sample.status]}>{SAMPLE_LABEL[sample.status]}</StatusBadge>
      </div>

      <dl className="grid grid-cols-1 gap-md tablet:grid-cols-2">
        <Fact label="Specimen">
          {sample.sampleType?.name ?? "—"}
          {sample.container ? ` · ${sample.container.name}` : ""}
        </Fact>
        <Fact label="Order">
          {sample.order?.orderNumber ?? "—"}
          {sample.order?.priority && sample.order.priority !== "ROUTINE"
            ? ` · ${PRIORITY_LABEL[sample.order.priority]}`
            : ""}
          {/* The specimen's own branch, not the selected one: a scan is
              deliberately not narrowed by the branch picker, so this is
              where an operator sees where the tube belongs. */}
          {sample.branch ? ` · ${sample.branch.name}` : ""}
        </Fact>
        <Fact label="Drawn">
          {sample.collectedAt ? formatDateTime(sample.collectedAt) : "Not yet drawn"}
        </Fact>
        <Fact label="Tests">{tests.length > 0 ? tests.join(", ") : "—"}</Fact>
      </dl>

      {/* Lineage is never hidden to tidy the panel: this tube exists
          because an earlier one was refused, and whoever is holding it
          should know (§S.10's rule against simplifying away lineage). */}
      {sample.replacesSampleId ? (
        <Alert tone="info">
          This is a recollection — it replaces a specimen that was rejected.{" "}
          <Link
            href={`/samples/${sample.replacesSampleId}`}
            className="text-primary hover:underline"
          >
            See the specimen it replaces
          </Link>
          .
        </Alert>
      ) : null}

      {sample.status === "REJECTED" && sample.rejectionReason ? (
        <Alert tone="warning" title="This specimen was rejected">
          {sample.rejectionReason}
        </Alert>
      ) : null}

      {!receivable && sample.status !== "REJECTED" ? (
        <Alert tone="info" title="This specimen cannot be received">
          {sample.status === "PENDING"
            ? "It has not been drawn yet. The collection room records that first."
            : "It is already in the laboratory."}
        </Alert>
      ) : null}

      {refusal ? (
        <Alert tone="error" title="The laboratory did not accept it">
          {refusal}
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center gap-sm">
        {receivable ? (
          <Button
            type="button"
            variant="primary"
            loading={accepting}
            loadingLabel="Accepting…"
            // Disabled for the duration: a second press must not append a
            // second event (§S.10 criterion 5).
            disabled={accepting}
            onClick={onAccept}
            aria-label={`Accept ${sample.barcode} into the laboratory`}
          >
            Accept
          </Button>
        ) : null}

        {canReject && rejectable ? (
          <Button
            type="button"
            variant="destructive"
            onClick={onReject}
            aria-label={`Reject ${sample.barcode}`}
          >
            Reject…
          </Button>
        ) : null}

        <Link href={`/samples/${sample.id}`} className="text-small text-primary hover:underline">
          Open the specimen
        </Link>

        <Button type="button" variant="ghost" onClick={onDismiss} className="ml-auto">
          Clear
        </Button>
      </div>
    </Surface>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-caption text-ink-muted">{label}</dt>
      <dd className="mt-xs text-body text-ink">{children}</dd>
    </div>
  );
}
