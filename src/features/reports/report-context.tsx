"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Stethoscope, UserRound } from "lucide-react";

import { apiRequest } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { Surface } from "@/components/ui/surface";
import { StatusBadge } from "@/components/status-badge";
import type { ReportDocument } from "./document-model";
import { REPORT_LABEL, REPORT_TONE, reportPatientName } from "./types";
import type { Report } from "./types";

/**
 * The context rail beside a report — who it is about, where it came from,
 * and what else this patient has had.
 *
 * ## Why a rail rather than more sections down the page
 *
 * The screen's main column is the document, and a person reading a document
 * before signing it needs the surrounding facts *at the same time*, not
 * after scrolling past the document to find them. That is the one
 * structural idea worth taking from the reference design, and it is the
 * same construction the bill screen already uses for its own context.
 *
 * ## Every panel is real data or absent
 *
 * The reference design's rail carries five entries and two of them —
 * "Patient history" and "Report activities" as a general audit — are things
 * this system either answers elsewhere or does not record. A panel that
 * opened on nothing would be worse than no panel, so:
 *
 * - **Patient** and **Order** come from the document model itself, which is
 *   the same structure the PDF is rendered from. No second resolution of
 *   who this is.
 * - **Sections** says which tests are signed and by whom. Attribution is
 *   per section rather than per report because two tests on one order are
 *   routinely verified by different people (Phase 12.2).
 * - **Recent reports** is this patient's other documents, which is a real
 *   list behind a real filter (`GET /reports?patientId=`).
 *
 * There is no audit panel. Phase 16 and register item B-16 own that, and
 * `activity.ts` already records — twice — that a derived timeline is not an
 * audit trail. The version history below the document says what happened to
 * *this* report, which is the honest half of that question.
 *
 * ## There is no specimen panel either
 *
 * One was built — the barcodes the sections were run on, with when each was
 * drawn and booked in — and removed by explicit instruction. It is register
 * item **B-24** (`docs/UI_IMPLEMENTATION_PLAN.md` §R.3, §U.5), deferred
 * rather than declined.
 *
 * The specimen block is still **on the document itself**, where Phase 12.1
 * put it: `ReportDocument.sections[].specimen` is rendered into the PDF by
 * `ReportHtmlService`, and the pane beside this rail shows that PDF. So
 * nothing was taken away from what a reader can see — what was removed is a
 * second copy of it in a different layout, which is the one thing §T.1
 * forbids.
 */
export function ReportContext({
  report,
  document,
}: {
  report: Report;
  /** Null while the document model is still loading, or where it failed. */
  document: ReportDocument | null;
}) {
  return (
    <aside aria-label="Report context" className="flex flex-col gap-md">
      <Panel icon={<UserRound aria-hidden="true" className="size-4" />} title="Patient">
        <Fact label="Name">
          {report.patient ? (
            <Link href={`/patients/${report.patient.id}`} className="text-primary hover:underline">
              {reportPatientName(report)}
            </Link>
          ) : (
            "—"
          )}
        </Fact>
        <Fact label="Code" mono>
          {report.patient?.patientCode ?? "—"}
        </Fact>
        {document ? (
          <Fact label="Age / sex">
            <span data-numeric>
              {document.patient.age} / {document.patient.gender}
            </span>
            {/* Marked, because a reference range was selected against it. */}
            {document.patient.ageIsEstimated ? (
              <span className="ml-sm text-caption text-ink-muted">age was stated</span>
            ) : null}
          </Fact>
        ) : null}
      </Panel>

      <Panel icon={<Stethoscope aria-hidden="true" className="size-4" />} title="Order">
        {/* The registration number as a fact, not a link into the order
            screen — §V withdrew those from the operational path, and the
            number is what is printed on the bill and spoken at the counter
            rather than a route. */}
        <Fact label="Reg. no." mono>
          {report.order?.orderNumber ?? "—"}
        </Fact>
        {document ? (
          <>
            <Fact label="Registered">{formatDateTime(document.order.placedAt)}</Fact>
            <Fact label="Referred by">
              {/* "Self" rather than an em dash: a walk-in with no referrer
                  is a fact about the visit, not a missing value. */}
              {document.order.referringDoctor ?? "Self"}
            </Fact>
            {document.order.priority === "ROUTINE" ? null : (
              <Fact label="Priority">
                <StatusBadge tone="verification" size="sm">
                  {document.order.priority}
                </StatusBadge>
              </Fact>
            )}
          </>
        ) : null}
      </Panel>

      {document && document.sections.length > 0 ? (
        <Panel title="Sections and who signed them">
          <ul className="flex flex-col gap-sm">
            {document.sections.map((section) => (
              <li key={section.testCode} className="flex flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-sm">
                  <span className="text-small text-ink">{section.testName}</span>
                  {section.verified ? null : (
                    <StatusBadge tone="submitted" size="sm">
                      Not verified
                    </StatusBadge>
                  )}
                </span>
                <span className="text-caption text-ink-muted">
                  {/* `verifiedBy`, which is what the server's model calls
                      it. This read `section.attribution` — a field no
                      response has ever carried — so every line here said
                      "no attribution yet" however many were signed. */}
                  {section.verifiedBy
                    ? `Signed by ${section.verifiedBy.name}${
                        section.verifiedBy.designation ? `, ${section.verifiedBy.designation}` : ""
                      }`
                    : section.pending
                      ? "Not reported yet"
                      : "No attribution yet"}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      <RecentReports report={report} />
    </aside>
  );
}

/**
 * This patient's other reports.
 *
 * `status=ALL` deliberately: somebody checking a previous result wants the
 * previous result, not only the ones still waiting to go out. Five rows,
 * because this is a rail and the patient screen is where a full history
 * belongs.
 *
 * A failure is silent and the panel is absent. It is context beside a
 * document; a rail that started reporting errors would pull attention off
 * the thing being signed, and the main column reports its own failures.
 */
function RecentReports({ report }: { report: Report }) {
  const [rows, setRows] = useState<Report[] | null>(null);

  const patientId = report.patient?.id;

  useEffect(() => {
    if (patientId === undefined) return;
    const controller = new AbortController();

    apiRequest<Report[]>("/api/v1/reports", {
      query: { patientId, status: "ALL", page: 1, pageSize: 6 },
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setRows(result.data);
      })
      .catch(() => {
        // Deliberately silent — see above.
      });

    return () => controller.abort();
  }, [patientId]);

  const others = (rows ?? []).filter((row) => row.id !== report.id).slice(0, 5);
  if (others.length === 0) return null;

  return (
    <Panel title="Recent reports for this patient">
      <ul className="flex flex-col gap-sm">
        {others.map((row) => (
          <li key={row.id} className="flex flex-col gap-0.5">
            <Link
              href={`/reports/${row.id}`}
              className="font-mono text-small text-primary hover:underline"
            >
              {row.reportNumber}
            </Link>
            <span className="flex flex-wrap items-center gap-sm">
              <StatusBadge tone={REPORT_TONE[row.status]} size="sm">
                {REPORT_LABEL[row.status]}
              </StatusBadge>
              <span className="text-caption text-ink-muted">
                {row.releasedAt === null ? "Not released" : formatDateTime(row.releasedAt)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Panel({
  icon,
  title,
  children,
}: {
  icon?: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Surface level="outline" className="overflow-hidden">
      <h3 className="flex items-center gap-sm border-b border-border px-lg py-sm text-label text-ink-secondary">
        {icon ? <span className="text-ink-muted">{icon}</span> : null}
        {title}
      </h3>
      <div className="flex flex-col gap-sm px-lg py-md">{children}</div>
    </Surface>
  );
}

function Fact({
  label,
  mono,
  children,
}: {
  label: string;
  mono?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-label text-ink-muted">{label}</span>
      <span className={`text-small text-ink ${mono ? "font-mono" : ""}`}>{children}</span>
    </div>
  );
}
