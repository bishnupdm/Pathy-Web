"use client";

import { useState } from "react";

import { apiData } from "@/lib/api-client";
import { formatDateTime, formatDay } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Answer } from "@/components/ui/answer";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { SurfacePanel } from "@/components/ui/surface";
import { StatusBadge } from "@/components/status-badge";
import { reasonOf } from "@/features/profile/steps";
import { AcceptBox } from "@/features/public/accept-box";
import { legalHref, legalName } from "@/features/public/legal";
import type { LegalDocument } from "@/features/public/legal";

const PATH = "/api/v1/account/agreements";

interface Agreement extends LegalDocument {
  /** The newest of its kind. */
  current: boolean;
  acceptedAt: string | null;
  acceptedBy: string | null;
}

const COLUMNS: Column<Agreement>[] = [
  {
    key: "name",
    header: "Agreement",
    render: (row) => (
      <>
        <a
          href={legalHref(row.kind, row.version)}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-primary underline-offset-2 hover:underline"
        >
          {legalName(row.kind)}
        </a>
        <span className="block text-small text-ink-muted">
          Version {row.version}, {formatDay(row.publishedAt)}
        </span>
      </>
    ),
  },
  { key: "summary", header: "What changed", render: (row) => row.summary },
  {
    key: "accepted",
    header: "Accepted",
    render: (row) =>
      row.acceptedAt ? (
        <>
          {row.acceptedBy}
          <span className="block text-small text-ink-muted">{formatDateTime(row.acceptedAt)}</span>
        </>
      ) : (
        <StatusBadge tone="verification" size="sm">
          Not yet
        </StatusBadge>
      ),
  },
];

/** What the laboratory has agreed to with the people who run this (docs/SAAS_PLAN.md §6). */
export function Agreements() {
  const answer = useApi<Agreement[]>(PATH);
  return (
    <Answer of={answer} label="Loading your agreements">
      {(rows) => {
        const waiting = rows.filter((row) => row.current && row.acceptedAt === null);
        const past = rows.filter((row) => !row.current);
        return (
          <>
            {waiting.length > 0 ? (
              // By what is waiting, so that a newer version asks afresh.
              <Accept
                key={waiting.map(({ id }) => id).join()}
                waiting={waiting}
                current={rows.filter((row) => row.current)}
                onAccepted={(saved) => answer.replace(() => saved)}
                onRefused={answer.reload}
              />
            ) : null}
            <DataTable
              caption="Agreements in force"
              columns={COLUMNS}
              rows={rows.filter((row) => row.current)}
              rowKey={(row) => row.id}
              emptyState={<EmptyState title="Nothing has been published yet" />}
            />
            {past.length > 0 ? (
              <section aria-labelledby="earlier" className="flex flex-col gap-lg">
                <h2 id="earlier" className="text-section-title text-ink">
                  Earlier versions you accepted
                </h2>
                <DataTable
                  caption="Earlier versions you accepted"
                  columns={COLUMNS}
                  rows={past}
                  rowKey={(row) => row.id}
                  emptyState={null}
                />
              </section>
            ) : null}
          </>
        );
      }}
    </Answer>
  );
}

function Accept({
  waiting,
  current,
  onAccepted,
  onRefused,
}: {
  waiting: readonly Agreement[];
  /** All of them: the server refuses anything less than every one in force. */
  current: readonly Agreement[];
  onAccepted: (saved: Agreement[]) => void;
  /** Another was published since this page was opened. It is asked for too. */
  onRefused: () => void;
}) {
  const [checked, setChecked] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setAttempted(true);
    if (!checked) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await apiData<Agreement[]>(`${PATH}/accept`, {
        method: "POST",
        body: { documentIds: current.map(({ id }) => id) },
      });
      onAccepted(saved);
      toast.success("Accepted. Thank you.");
    } catch (caught) {
      setError(reasonOf(caught));
      setBusy(false);
      onRefused();
    }
  }

  return (
    <SurfacePanel title="Please read and accept" bodyClassName="px-xl py-lg">
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-lg">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <AcceptBox
          documents={waiting}
          checked={checked}
          error={attempted && !checked ? "Tick the box to accept." : undefined}
          onChange={setChecked}
        />
        <div>
          <Button type="submit" variant="primary" loading={busy} loadingLabel="Saving…">
            Accept for my laboratory
          </Button>
        </div>
      </form>
    </SurfacePanel>
  );
}
