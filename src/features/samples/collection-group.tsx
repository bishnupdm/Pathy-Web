"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, Loader2, MoreHorizontal, Printer } from "lucide-react";

import { apiData } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { Surface } from "@/components/ui/surface";
import { StatusBadge } from "@/components/status-badge";
import { patientName } from "@/features/patients/types";
import { PRIORITY_LABEL } from "@/features/orders/types";
import type { OrderPriority } from "@/features/orders/types";
import { labelsOffered } from "./labels-offered";
import { SAMPLE_LABEL, SAMPLE_TONE, sampleTests } from "./types";
import type { Sample } from "./types";
import {
  describeTransition,
  isSettled,
  mintEventId,
  transitionEach,
  transitionSample,
} from "./transition";
import type { TransitionResult } from "./transition";

/**
 * One patient's order, and its tubes — docs/UI_IMPLEMENTATION_PLAN.md
 * §S.6.2 (UI-17).
 *
 * ## Grouped, because that is how a specimen is actually drawn
 *
 * `/samples` was a flat list of tubes, newest first, with the only Collect
 * action on each tube's own detail page. A phlebotomist drawing a tray of
 * twenty therefore navigated twenty times and back — the largest single
 * measured loss in the product (§S.3 S-1).
 *
 * A phlebotomist works **one patient at a time**: the patient is in the
 * chair, and every tube their order needs is drawn in one sitting. So the
 * unit here is the order, the priority is on the header where it is read
 * before the chair is approached, and Collect-all moves every tube the
 * group is still waiting on.
 *
 * ## Tests per tube arrive once per group, on expand
 *
 * `GET /samples` does not carry `items`, and asking it to would be a server
 * change (§S.9 R-4). `GET /orders/:id/samples` **does** — its relations
 * include `items.orderItem.test` — and it answers for every tube on the
 * order in one request. So the tests are fetched when a group is opened,
 * once, and never per row.
 *
 * The fetch is additive: the rows the list already gave are what is
 * rendered, and the detail only fills in the tests. A group whose fetch
 * fails is still a group whose tubes can be collected.
 *
 * ## Nothing is marked before the server says so
 *
 * No row is updated optimistically. Every action waits for its response,
 * the group reloads from the list, and the outcome is reported **per tube
 * by barcode** — never as "3 of 5 failed" (§S.10 criteria 4, 6, 7).
 */

/** The tubes of one order, as the list gave them. */
export interface SampleGroup {
  orderId: string;
  orderNumber: string;
  priority: OrderPriority | null;
  patientLabel: string;
  patientCode: string | null;
  patientId: string | null;
  branchName: string | null;
  samples: readonly Sample[];
}

/**
 * Tubes into groups, preserving the server's ordering.
 *
 * The list is ordered `createdAt DESC, barcode DESC`, and a group takes the
 * position of its first tube — so the order the server considers most
 * recent stays at the top and nothing is re-sorted in the browser
 * (§S.10 criterion 9's sibling rule: the browser never re-orders a queue).
 */
export function groupSamples(samples: readonly Sample[]): SampleGroup[] {
  const groups = new Map<string, SampleGroup>();

  for (const sample of samples) {
    const key = sample.orderId;
    const existing = groups.get(key);

    if (existing) {
      groups.set(key, { ...existing, samples: [...existing.samples, sample] });
      continue;
    }

    const patient = sample.order?.patient ?? null;
    groups.set(key, {
      orderId: sample.orderId,
      orderNumber: sample.order?.orderNumber ?? "—",
      priority: sample.order?.priority ?? null,
      patientLabel: patient ? patientName(patient) : "Unknown patient",
      patientCode: patient?.patientCode ?? null,
      patientId: patient?.id ?? null,
      branchName: sample.branch?.name ?? null,
      samples: [sample],
    });
  }

  return [...groups.values()];
}

/** What a finished Collect-all has to say about one tube. */
interface RunLine {
  barcode: string;
  result: TransitionResult;
}

export function CollectionGroup({
  group,
  selected,
  onSelect,
  onReject,
  onChanged,
  canCollect,
  canReject,
}: {
  group: SampleGroup;
  selected: ReadonlySet<string>;
  /** Absent while there is nothing to do with a ticked tube. */
  onSelect?: (id: string, on: boolean) => void;
  onReject: (sample: Sample) => void;
  /** The list reloads; nothing here edits a row in place. */
  onChanged: () => void;
  canCollect: boolean;
  canReject: boolean;
}) {
  const [open, setOpen] = useState(false);
  /** Tests per tube, keyed by sample id. Filled once, on first expand. */
  const [tests, setTests] = useState<Record<string, string[]> | null>(null);
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<RunLine[] | null>(null);

  const drawable = group.samples.filter((sample) => sample.status === "PENDING");

  const expand = useCallback(() => {
    setOpen((wasOpen) => !wasOpen);

    if (tests !== null) return;
    void apiData<Sample[]>(`/api/v1/orders/${group.orderId}/samples`)
      .then((loaded) => {
        const byId: Record<string, string[]> = {};
        for (const sample of loaded) byId[sample.id] = sampleTests(sample);
        setTests(byId);
      })
      .catch(() => {
        // The tests are context, not the work. An empty map renders the
        // tubes without them rather than failing the group.
        setTests({});
      });
  }, [group.orderId, tests]);

  /**
   * Draw every tube this order is still waiting on.
   *
   * Sequential, each with its own minted event id, and the control is
   * disabled for the whole run — so a second click cannot start a second
   * pass and a replayed request cannot append a second event
   * (§S.10 criterion 5).
   */
  async function collectAll(targets: readonly Sample[]) {
    if (running || targets.length === 0) return;

    setRunning(true);
    setReport(null);

    const outcomes = await transitionEach(targets, "collect");

    setReport(
      targets.map((sample) => ({
        barcode: sample.barcode,
        // Every target gets a line. `transitionEach` returns one per
        // specimen, so the fallback is unreachable and is there because an
        // unreported tube would be the one failure mode that matters.
        result: outcomes.get(sample.id) ?? {
          kind: "failed" as const,
          message: "No response was recorded for this specimen.",
        },
      })),
    );

    setRunning(false);
    // Whatever happened, the rendered state comes from the server.
    onChanged();
  }

  /** The tubes a retry should attempt: the ones that did not settle. */
  const unsettled =
    report === null
      ? []
      : group.samples.filter((sample) => {
          const line = report.find((entry) => entry.barcode === sample.barcode);
          return line !== undefined && !isSettled(line.result) && sample.status === "PENDING";
        });

  return (
    <Surface level="outline" as="li" className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-md px-lg py-md">
        <IconButton
          label={
            open
              ? `Hide the tubes for ${group.orderNumber}`
              : `Show the tubes for ${group.orderNumber}`
          }
          onClick={expand}
          aria-expanded={open}
          icon={
            <ChevronDown
              aria-hidden="true"
              className={"size-4 transition-transform duration-fast " + (open ? "" : "-rotate-90")}
            />
          }
        />

        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-sm text-body text-ink">
            {group.patientId ? (
              <Link href={`/patients/${group.patientId}`} className="hover:underline">
                {group.patientLabel}
              </Link>
            ) : (
              group.patientLabel
            )}
            {/* Priority as a word, never as colour alone (docs/DESIGN.md
                §6) — and rendered, never offered as a filter or a sort,
                because the server can do neither (B-15, §S.10 #9). */}
            {group.priority !== null && group.priority !== "ROUTINE" ? (
              <span className="rounded-pill bg-warning-soft px-sm text-caption font-semibold text-warning">
                {PRIORITY_LABEL[group.priority]}
              </span>
            ) : null}
          </p>
          <p className="mt-xs flex flex-wrap gap-sm text-caption text-ink-muted">
            {group.patientCode ? <span className="font-mono">{group.patientCode}</span> : null}
            <Link
              href={`/orders/${group.orderId}`}
              className="font-mono text-primary hover:underline"
            >
              {group.orderNumber}
            </Link>
            <span>
              {group.samples.length === 1 ? "1 tube" : `${String(group.samples.length)} tubes`}
            </span>
            {group.branchName ? <span>{group.branchName}</span> : null}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-sm">
          {labelsOffered() ? (
            <Link href={`/samples/labels?orderId=${group.orderId}`}>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                icon={<Printer aria-hidden="true" className="size-4" />}
                aria-label={`Print labels for ${group.orderNumber}`}
              >
                Labels
              </Button>
            </Link>
          ) : null}

          {canCollect && drawable.length > 0 ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={running}
              loadingLabel="Collecting…"
              // Disabled for the whole run: a second click must not start a
              // second pass (§S.10 criterion 5).
              disabled={running}
              onClick={() => void collectAll(drawable)}
              aria-label={`Collect ${String(drawable.length)} tube${drawable.length === 1 ? "" : "s"} for ${group.orderNumber}`}
            >
              {drawable.length === group.samples.length
                ? "Collect all"
                : `Collect ${String(drawable.length)}`}
            </Button>
          ) : null}
        </div>
      </div>

      {report !== null ? (
        <RunReport
          lines={report}
          retryable={unsettled}
          running={running}
          onRetry={() => void collectAll(unsettled)}
          onDismiss={() => setReport(null)}
        />
      ) : null}

      {open ? (
        <table className="w-full border-collapse border-t border-border text-body">
          <caption className="sr-only-label">{`Tubes for case ${group.orderNumber}`}</caption>
          <tbody>
            {group.samples.map((sample) => (
              <tr key={sample.id} className="border-b border-border last:border-b-0">
                {onSelect ? (
                  <td className="w-11 px-md py-sm align-middle">
                    <input
                      type="checkbox"
                      checked={selected.has(sample.id)}
                      onChange={(event) => onSelect(sample.id, event.target.checked)}
                      aria-label={`Select ${sample.barcode}`}
                    />
                  </td>
                ) : null}

                <td className="px-md py-sm align-middle">
                  <Link
                    href={`/samples/${sample.id}`}
                    className="font-mono text-small text-primary hover:underline"
                  >
                    {sample.barcode}
                  </Link>
                  {sample.replacesSampleId ? (
                    // Lineage is never hidden to tidy a row: this tube
                    // exists because an earlier one was rejected.
                    <span className="ml-sm text-caption text-ink-muted">Recollection</span>
                  ) : null}
                </td>

                <td className="px-md py-sm align-middle text-small text-ink">
                  {sample.sampleType?.name ?? "—"}
                  {sample.container ? (
                    <span className="block text-caption text-ink-muted">
                      {sample.container.name}
                    </span>
                  ) : null}
                </td>

                <td className="px-md py-sm align-middle text-small text-ink-secondary">
                  {tests === null ? (
                    <span className="flex items-center gap-xs text-ink-muted">
                      <Loader2 aria-hidden="true" className="size-3 animate-spin" />
                      Loading tests…
                    </span>
                  ) : (tests[sample.id] ?? []).length > 0 ? (
                    (tests[sample.id] ?? []).join(", ")
                  ) : (
                    <span className="text-ink-muted">—</span>
                  )}
                </td>

                <td className="w-45 px-md py-sm align-middle">
                  <StatusBadge tone={SAMPLE_TONE[sample.status]} size="sm">
                    {SAMPLE_LABEL[sample.status]}
                  </StatusBadge>
                  {sample.collectedAt ? (
                    <span className="mt-xs block text-caption text-ink-muted" data-numeric>
                      {formatDateTime(sample.collectedAt)}
                    </span>
                  ) : null}
                </td>

                <td className="w-12 px-md py-sm align-middle text-right">
                  <TubeMenu
                    sample={sample}
                    running={running}
                    canCollect={canCollect}
                    canReject={canReject}
                    onCollected={onChanged}
                    onReject={() => onReject(sample)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </Surface>
  );
}

/**
 * What a run did, tube by tube.
 *
 * Per specimen and by barcode, because "3 of 5 failed" tells a phlebotomist
 * nothing about which two tubes to pick back up (§S.10 criterion 4). Each
 * line says what the server confirmed, including the two outcomes that are
 * not failures: a tube that was already collected, and one a colleague
 * moved first.
 */
function RunReport({
  lines,
  retryable,
  running,
  onRetry,
  onDismiss,
}: {
  lines: readonly RunLine[];
  retryable: readonly Sample[];
  running: boolean;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  const settled = lines.filter((line) => isSettled(line.result)).length;

  return (
    <div
      // Announced: the operator's eyes are on the tray, not the screen.
      role="status"
      aria-live="polite"
      className="border-t border-border bg-surface-subtle px-lg py-md"
    >
      <p className="text-small text-ink">
        <span data-numeric>{settled}</span> of <span data-numeric>{lines.length}</span> collected.
      </p>

      <ul className="mt-sm flex flex-col gap-xs">
        {lines.map((line) => (
          <li key={line.barcode} className="flex flex-wrap items-baseline gap-sm text-caption">
            <span className="font-mono text-ink">{line.barcode}</span>
            <span
              className={
                line.result.kind === "moved" || line.result.kind === "already"
                  ? "text-success"
                  : "text-error"
              }
            >
              {describeTransition(line.result, "collect")}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-md flex flex-wrap items-center gap-sm">
        {retryable.length > 0 ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={running}
            loadingLabel="Retrying…"
            disabled={running}
            onClick={onRetry}
            // Only the ones that did not move, each with a fresh event id
            // (§S.10 criterion 5).
            aria-label={`Retry ${String(retryable.length)} specimen${retryable.length === 1 ? "" : "s"} that did not move`}
          >
            Retry {retryable.length}
          </Button>
        ) : null}
        <Button type="button" variant="ghost" size="sm" onClick={onDismiss}>
          Dismiss
        </Button>
      </div>
    </div>
  );
}

/**
 * A tube's own actions.
 *
 * Collect is on the row rather than only in the menu, because it is the
 * thing this screen is for. Reject lives in the menu *and* keeps its
 * visible affordance on `/samples/[sampleId]`, which is what §45 asks for:
 * an overflow menu may carry a destructive action but must not be its only
 * route. The rejection drawer's required reason is the deliberate
 * confirmation.
 */
function TubeMenu({
  sample,
  running,
  canCollect,
  canReject,
  onCollected,
  onReject,
}: {
  sample: Sample;
  running: boolean;
  canCollect: boolean;
  canReject: boolean;
  onCollected: () => void;
  onReject: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function collect() {
    setBusy(true);
    // One tube, one minted event id, and the control disabled while it is
    // in flight — the same guarantees Collect-all gives.
    await transitionSample(sample, "collect", mintEventId());
    setBusy(false);
    // The row is never edited here; the list refetches.
    onCollected();
  }

  const collectable = canCollect && sample.status === "PENDING";
  const rejectable = canReject && (sample.status === "COLLECTED" || sample.status === "RECEIVED");

  if (!collectable && !rejectable) {
    return (
      <Link
        href={`/samples/${sample.id}`}
        className="text-caption text-primary hover:underline"
        aria-label={`Open ${sample.barcode}`}
      >
        Open
      </Link>
    );
  }

  return (
    <div className="flex items-center justify-end gap-sm">
      {collectable ? (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          loading={busy}
          loadingLabel="Collecting…"
          disabled={busy || running}
          onClick={() => void collect()}
          aria-label={`Collect ${sample.barcode}`}
        >
          Collect
        </Button>
      ) : null}

      <Menu
        trigger={<MoreHorizontal aria-hidden="true" className="size-4" />}
        label={`More actions for ${sample.barcode}`}
      >
        <MenuItem onSelect={() => router.push(`/samples/${sample.id}`)}>Open the specimen</MenuItem>
        {labelsOffered() ? (
          <MenuItem onSelect={() => router.push(`/samples/labels?ids=${sample.id}`)}>
            Print this label
          </MenuItem>
        ) : null}
        {rejectable ? (
          <>
            <MenuSeparator />
            <MenuItem tone="danger" onSelect={onReject}>
              Reject the specimen…
            </MenuItem>
          </>
        ) : null}
      </Menu>
    </div>
  );
}
