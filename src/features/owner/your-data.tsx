"use client";

import { useState } from "react";
import { Download } from "lucide-react";

import { apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatDay } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { useToast } from "@/lib/use-toast";
import { env } from "@/config/env";
import { Alert } from "@/components/ui/alert";
import { Answer } from "@/components/ui/answer";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { PasswordField, TextAreaField, TextField } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { SurfacePanel } from "@/components/ui/surface";
import { ModalActions, PasswordStep, reasonOf } from "@/features/profile/steps";
import { counted } from "./words";

const PATH = "/api/v1/account/data";

interface FileMonth {
  /** `2026-12`. */
  month: string;
  files: number;
  bytes: string;
}

interface Closure {
  askedBy: string;
  askedAt: string;
  closesAt: string;
}

interface YourDataView {
  closure: Closure | null;
  months: FileMonth[];
}

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" });
function monthName(month: string): string {
  const [year = 0, number = 1] = month.split("-").map(Number);
  return MONTH.format(new Date(year, number - 1, 1));
}

/** `4.2 MB`: near enough to know whether to wait for it. */
function sizeOf(bytes: string): string {
  const kilobytes = Number(bytes) / 1000;
  if (kilobytes < 1000) return `${String(Math.max(1, Math.round(kilobytes)))} KB`;
  const megabytes = kilobytes / 1000;
  return megabytes < 1000 ? `${megabytes.toFixed(1)} MB` : `${(megabytes / 1000).toFixed(1)} GB`;
}

/** Taking a copy of everything, and leaving (docs/SAAS_PLAN.md §7). */
export function YourData() {
  const answer = useApi<YourDataView>(PATH);
  const toast = useToast();
  /** A month's files, or null for the records. */
  const [taking, setTaking] = useState<{ month: string | null } | null>(null);

  const start = async (password: string): Promise<void> => {
    if (!taking) return;
    const { ticket } = await apiData<{ ticket: string }>(`${PATH}/export`, {
      method: "POST",
      body: { password, month: taking.month },
    });
    setTaking(null);
    // A file, so the browser saves it and stays here.
    window.location.assign(env.apiBaseUrl + "/api/v1/exports/" + ticket);
    toast.success("Your download is starting");
  };

  const columns: Column<FileMonth>[] = [
    { key: "month", header: "Month", render: (row) => monthName(row.month) },
    {
      key: "files",
      header: "Files",
      render: (row) => `${counted(row.files, "file")}, ${sizeOf(row.bytes)}`,
    },
    {
      key: "download",
      header: <span className="sr-only-label">Download</span>,
      render: (row) => (
        <Button
          size="sm"
          aria-label={`Download the files of ${monthName(row.month)}`}
          icon={<Download aria-hidden="true" className="size-4" />}
          onClick={() => setTaking({ month: row.month })}
        >
          Download
        </Button>
      ),
    },
  ];

  return (
    <Answer of={answer} label="Loading">
      {({ closure, months }) => (
        <>
          {closure ? <Closing closure={closure} onStay={answer.reload} /> : null}

          <SurfacePanel
            title="Records"
            bodyClassName="flex flex-col items-start gap-lg px-xl py-lg"
          >
            <p className="max-w-(--measure-prose) text-body text-ink-secondary">
              Patients, cases, results, bills, payments, people and settings, as spreadsheets in one
              ZIP file. They open in Excel.
            </p>
            <Button
              variant="primary"
              icon={<Download aria-hidden="true" className="size-4" />}
              onClick={() => setTaking({ month: null })}
            >
              Download all records
            </Button>
          </SurfacePanel>

          <section aria-labelledby="files" className="flex flex-col gap-lg">
            <div>
              <h2 id="files" className="text-section-title text-ink">
                Reports and other files
              </h2>
              <p className="mt-xs text-small text-ink-secondary">
                The PDFs and pictures themselves, a month at a time.
              </p>
            </div>
            <DataTable
              caption="Files by month"
              columns={columns}
              rows={months}
              rowKey={(row) => row.month}
              emptyState={
                <EmptyState title="No files yet" description="Generated reports appear here." />
              }
            />
          </section>

          {closure ? null : <Close onClosing={answer.reload} />}

          <Modal
            open={taking !== null}
            title={
              taking?.month
                ? `Download the files of ${monthName(taking.month)}`
                : "Download all records"
            }
            onClose={() => setTaking(null)}
          >
            <PasswordStep
              intro="This is every patient's information in one file, so we ask for your password. Keep the file somewhere safe."
              label="Download"
              onClose={() => setTaking(null)}
              onSubmit={start}
            />
          </Modal>
        </>
      )}
    </Answer>
  );
}

/** Asked for, and still time to think again. */
function Closing({ closure, onStay }: { closure: Closure; onStay: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  async function stay(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await apiData(`${PATH}/stay`, { method: "POST" });
      toast.success("Your laboratory stays open");
      onStay();
    } catch (caught) {
      setError(reasonOf(caught));
      setBusy(false);
    }
  }

  return (
    <Alert
      tone="warning"
      title={`This laboratory closes on ${formatDay(closure.closesAt)}`}
      action={
        <Button size="sm" loading={busy} onClick={() => void stay()}>
          Keep it open
        </Button>
      }
    >
      {closure.askedBy} asked for this on {formatDay(closure.askedAt)}. Everything works until then.
      After that nobody can sign in, so download what you need first.
      {error ? <span className="mt-xs block font-semibold">{error}</span> : null}
    </Alert>
  );
}

function Close({ onClosing }: { onClosing: () => void }) {
  const labId = useAuth().user?.activeTenant?.tenantCode ?? "";
  const [open, setOpen] = useState(false);
  return (
    <SurfacePanel
      title="Close this laboratory"
      bodyClassName="flex flex-col items-start gap-lg px-xl py-lg"
    >
      <p className="max-w-(--measure-prose) text-body text-ink-secondary">
        It closes 30 days after you ask, and you can change your mind until then. After that nobody
        here can sign in. Download your records first.
      </p>
      <Button onClick={() => setOpen(true)}>Close this laboratory</Button>
      <Modal open={open} title="Close this laboratory" onClose={() => setOpen(false)}>
        <CloseForm
          labId={labId}
          onClose={() => setOpen(false)}
          onClosing={() => {
            setOpen(false);
            onClosing();
          }}
        />
      </Modal>
    </SurfacePanel>
  );
}

function CloseForm({
  labId,
  onClose,
  onClosing,
}: {
  labId: string;
  onClose: () => void;
  onClosing: () => void;
}) {
  const [typed, setTyped] = useState("");
  const [password, setPassword] = useState("");
  const [reason, setReason] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = typed.trim().toUpperCase() === labId;

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setAttempted(true);
    if (!matches || !password) return;
    setBusy(true);
    setError(null);
    try {
      await apiData(`${PATH}/close`, { method: "POST", body: { labId: typed, password, reason } });
      onClosing();
    } catch (caught) {
      setError(reasonOf(caught));
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-lg">
      <p className="text-body text-ink-secondary">
        Everything works for 30 more days. Then nobody can sign in, and later its records may be
        erased.
      </p>
      {error ? <Alert tone="error">{error}</Alert> : null}
      <TextField
        label={`Type the Lab ID, ${labId}`}
        aria-required
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={20}
        error={attempted && !matches ? "This is not your Lab ID." : undefined}
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
      <PasswordField
        label="Your password"
        name="current-password"
        autoComplete="current-password"
        aria-required
        error={attempted && !password ? "Enter your password." : undefined}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      <TextAreaField
        label="Why are you leaving? (if you want to say)"
        rows={2}
        maxLength={300}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      <ModalActions onClose={onClose} busy={busy} label="Close in 30 days" busyLabel="Saving…" />
    </form>
  );
}
