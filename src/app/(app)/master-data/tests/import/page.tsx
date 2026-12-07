"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";
import { CheckCircle2, Upload } from "lucide-react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Surface } from "@/components/ui/surface";
import { TextAreaField } from "@/components/ui/field";

type Format = "CSV" | "JSON";

interface ImportIssue {
  line: number | null;
  at: string | null;
  message: string;
}

interface ImportReport {
  dryRun: boolean;
  applied: boolean;
  counts: { tests: number; parameters: number; options: number; referenceRanges: number };
  tests: { code: string; name: string; parameters: number; referenceRanges: number }[];
  issues: ImportIssue[];
  /**
   * Imported, but needing configuration before it can be used — currently
   * only "this test has no specimen type".
   *
   * Separate from `issues` because these do not stop the file being written,
   * and rendering them in the error treatment would say the import failed
   * when it succeeded. They still have to be shown: a test with no specimen
   * type cannot be ordered, and the operator is the person who can fix it.
   */
  warnings?: ImportIssue[];
}

/** Shown in the help block, and loaded into the box by "Use this example". */
const CSV_EXAMPLE = [
  "testName,testCode,resultType,price,TAT,departmentCode,sampleType,container,parameterName,parameterCode,unit,gender,lowValue,highValue,criticalLow,criticalHigh",
  "Complete Blood Count,CBC,QUANTITATIVE,300.00,60,BIO,EDTA,LAVENDER,Haemoglobin,HGB,g/dL,MALE,13,17,7,20",
  "Complete Blood Count,CBC,,,,,,,Haemoglobin,HGB,,FEMALE,12,15,7,20",
  "Complete Blood Count,CBC,,,,,,,Platelet Count,PLT,10^3/uL,ANY,150,410,20,",
].join("\n");

const JSON_EXAMPLE = JSON.stringify(
  [
    {
      name: "Liver Function Test",
      code: "LFT",
      resultType: "QUANTITATIVE",
      price: "450.00",
      turnaroundTime: 240,
      departmentCode: "BIO",
      sampleTypeCode: "SERUM",
      parameters: [
        {
          name: "Albumin",
          code: "ALB",
          unit: "g/dL",
          referenceRanges: [{ lowValue: "3.5", highValue: "5.2" }],
        },
        {
          name: "Total Protein",
          code: "TP",
          unit: "g/dL",
          referenceRanges: [{ lowValue: "6.4", highValue: "8.3" }],
        },
        { name: "A:G Ratio", code: "AGR", formula: "([ALB] / ([TP] - [ALB]))" },
      ],
    },
  ],
  null,
  2,
);

/**
 * Bulk import of the test catalogue (`docs/API.md` §12.1).
 *
 * ## Why this is a route and not a drawer
 *
 * Nine master-data screens render one shared component, and this screen has
 * nothing in common with it: a document to paste, a report to read, and a
 * two-step validate-then-apply. It also needs the room — an issue list is
 * the whole point of the screen and a drawer would make the operator scroll
 * a column of line numbers.
 *
 * ## Why uploading a file posts text
 *
 * The file is read here with `file.text()` and sent as `content`, so the
 * pasted and the uploaded case are the same request. The server has one
 * parser and one size limit, and learns no filename it has no use for.
 *
 * ## Why Import is not available until a validation passes
 *
 * This writes configuration the whole laboratory orders against, and the
 * server applies the file whole or not at all. So the screen validates
 * first, shows what would happen, and only then offers to apply it —
 * and a single keystroke in the box withdraws that offer, because the report
 * on screen then describes a document that no longer exists.
 */
export default function ImportTestsPage() {
  const { can } = useAuth();
  const toast = useToast();
  const router = useRouter();

  const [format, setFormat] = useState<Format>("CSV");
  const [content, setContent] = useState("");
  const [report, setReport] = useState<ImportReport | null>(null);
  /** The exact text the report on screen describes. */
  const [reportedContent, setReportedContent] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState<"validating" | "importing" | null>(null);

  if (!can("masterdata:manage")) {
    return (
      <Alert tone="info" title="No access to laboratory configuration">
        Importing tests needs permission to manage master data. An administrator can grant it.
      </Alert>
    );
  }

  const validated =
    report !== null && reportedContent === content && content.trim() !== "" && !report.applied;
  const clean = validated && report.issues.length === 0;

  async function submit(dryRun: boolean): Promise<void> {
    setBusy(dryRun ? "validating" : "importing");
    setFailure(null);

    try {
      const result = await apiData<ImportReport>("/api/v1/tests/import", {
        method: "POST",
        body: { format, content, dryRun },
      });

      setReport(result);
      setReportedContent(content);

      if (result.applied) {
        toast.success(
          `${String(result.counts.tests)} ${result.counts.tests === 1 ? "test" : "tests"} imported`,
        );
        router.push("/master-data/tests");
      }
    } catch (caught) {
      // A refusal of the *request* — too large, not a format, no permission.
      // A refusal of the *file* arrives as a report, not an error.
      setFailure(caught instanceof ApiError ? caught.message : "Could not reach the server.");
    } finally {
      setBusy(null);
    }
  }

  async function choose(file: File): Promise<void> {
    const text = await file.text();

    setContent(text);
    setReport(null);
    setReportedContent(null);
    setFailure(null);

    // The extension is a better guess than whatever the toggle was left on.
    if (file.name.toLowerCase().endsWith(".json")) setFormat("JSON");
    if (file.name.toLowerCase().endsWith(".csv")) setFormat("CSV");
  }

  function edit(next: string): void {
    setContent(next);
    // The report described the previous text. Keeping it on screen beside a
    // changed document is how somebody imports a file they never validated.
    setReport(null);
    setReportedContent(null);
  }

  return (
    <div className="flex max-w-240 flex-col gap-xl">
      <PageHeader
        crumbs={[{ label: "Tests", href: "/master-data/tests" }, { label: "Bulk import" }]}
        title="Import tests"
        description="Add many tests at once, with their parameters and first reference ranges."
      />

      <Alert tone="info">
        This <strong>adds</strong> tests. A code that already exists is reported rather than
        overwritten, and nothing is written unless the whole file can be.
      </Alert>

      <Surface level="outline" padding="md" className="flex flex-col gap-lg">
        <SegmentedControl<Format>
          label="Format"
          value={format}
          onChange={(next) => {
            setFormat(next);
            setReport(null);
            setReportedContent(null);
          }}
          segments={[
            { value: "CSV", label: "CSV" },
            { value: "JSON", label: "JSON" },
          ]}
        />

        <div className="flex flex-wrap items-center gap-md">
          <label className="inline-flex">
            <span className="sr-only-label">Choose a file to import</span>
            <input
              type="file"
              accept=".csv,.json,text/csv,application/json,text/plain"
              disabled={busy !== null}
              onChange={(event) => {
                const file = event.target.files?.[0];
                // Cleared so choosing the same file twice fires again.
                event.target.value = "";
                if (file) void choose(file);
              }}
              className="text-small text-ink-secondary file:mr-md file:h-(--control-height-desktop) file:rounded-md file:border file:border-border-strong file:bg-surface file:px-lg file:text-button file:text-ink"
            />
          </label>
          <span className="text-caption text-ink-muted">
            A chosen file is read into the box below, where it can still be corrected.
          </span>
        </div>

        <TextAreaField
          label={format === "CSV" ? "Rows" : "Tests"}
          hint={
            format === "CSV"
              ? "One row per parameter. Repeat the test code across its rows; blank cells inherit."
              : "An array of tests, each with its parameters."
          }
          rows={14}
          value={content}
          onChange={(event) => edit(event.target.value)}
          className="font-mono text-small"
        />

        <div className="flex flex-wrap items-center gap-md">
          <Button
            type="button"
            variant={clean ? "secondary" : "primary"}
            loading={busy === "validating"}
            loadingLabel="Checking…"
            disabled={content.trim() === "" || busy !== null}
            onClick={() => void submit(true)}
          >
            Validate
          </Button>

          <Button
            type="button"
            variant="primary"
            icon={<Upload aria-hidden="true" className="size-4" />}
            loading={busy === "importing"}
            loadingLabel="Importing…"
            disabled={!clean || busy !== null}
            onClick={() => void submit(false)}
          >
            {clean
              ? `Import ${String(report.counts.tests)} ${report.counts.tests === 1 ? "test" : "tests"}`
              : "Import"}
          </Button>

          {!clean && content.trim() !== "" ? (
            <span className="text-caption text-ink-muted">
              {validated ? "Fix the problems below, then validate again." : "Validate first."}
            </span>
          ) : null}
        </div>
      </Surface>

      {failure ? <Alert tone="error">{failure}</Alert> : null}

      {validated ? <Report report={report} /> : null}

      <details className="rounded-md border border-border px-lg py-md">
        <summary className="cursor-pointer text-body text-ink">
          What the file should look like
        </summary>

        <div className="mt-lg flex flex-col gap-lg">
          <div className="flex flex-col gap-sm">
            <h2 className="text-label text-ink-muted">Columns</h2>
            <dl className="flex flex-col gap-xs text-small text-ink-secondary">
              <div>
                <dt className="inline font-semibold text-ink">Test</dt>{" "}
                <dd className="inline font-mono">
                  testName*, testCode*, resultType, method, price, turnaroundTime, departmentCode,
                  sampleType, container, requiresSpecimen, description, status
                </dd>
              </div>
              <div>
                <dt className="inline font-semibold text-ink">Parameter</dt>{" "}
                <dd className="inline font-mono">
                  parameterName, parameterCode, dataType, unit, displayOrder, formula, options
                </dd>
              </div>
              <div>
                <dt className="inline font-semibold text-ink">Reference range</dt>{" "}
                <dd className="inline font-mono">
                  gender, ageMin, ageMax, ageUnit, lowValue, highValue, criticalLow, criticalHigh
                </dd>
              </div>
            </dl>
            <ul className="flex list-inside list-disc flex-col gap-xs text-caption text-ink-muted">
              <li>
                Departments, sample types and containers are named by their <strong>code</strong>,
                and must already exist.
              </li>
              <li>
                Writing a <span className="font-mono">formula</span> is what makes a parameter
                calculated — reference the test&rsquo;s other parameters in brackets, as{" "}
                <span className="font-mono">([ALB] / ([TP] - [ALB]))</span>.
              </li>
              <li>
                <span className="font-mono">options</span> is a semicolon-separated list, for{" "}
                <span className="font-mono">OPTION</span> parameters only.
              </li>
              <li>A row needs at least one range value to publish a range.</li>
              <li>Unrecognised columns are refused rather than ignored.</li>
            </ul>
          </div>

          <div className="flex flex-col gap-sm">
            <h2 className="text-label text-ink-muted">Example</h2>
            <pre className="overflow-x-auto rounded-md bg-surface-subtle p-md font-mono text-caption text-ink-secondary">
              {format === "CSV" ? CSV_EXAMPLE : JSON_EXAMPLE}
            </pre>
            <Button
              type="button"
              size="sm"
              className="self-start"
              onClick={() => edit(format === "CSV" ? CSV_EXAMPLE : JSON_EXAMPLE)}
            >
              Use this example
            </Button>
          </div>
        </div>
      </details>
    </div>
  );
}

/**
 * What the server says it would do, or did.
 *
 * The issues come first when there are any: they are the reason the import
 * has not happened, and a summary above them would read as progress.
 */
function Report({ report }: { report: ImportReport }) {
  const failed = report.issues.length > 0;
  const warnings = report.warnings ?? [];

  return (
    <Surface level="outline" padding="md" className="flex flex-col gap-lg">
      {failed ? (
        <Alert
          tone="error"
          title={`${String(report.issues.length)} ${report.issues.length === 1 ? "problem" : "problems"} to fix`}
        >
          Nothing has been imported. The file is applied whole or not at all, so every problem below
          has to be corrected before any of it can be.
        </Alert>
      ) : (
        <Alert tone="success" title="Ready to import">
          <span className="inline-flex items-center gap-xs">
            <CheckCircle2 aria-hidden="true" className="size-4" />
            Nothing has been written yet.
          </span>
        </Alert>
      )}

      {/* Shown whether the file failed or not: a warning survives a
          successful import and is the next thing to do about it. */}
      {warnings.length > 0 ? (
        <Alert
          tone="warning"
          title={`${String(warnings.length)} ${warnings.length === 1 ? "test" : "tests"} cannot be ordered yet`}
        >
          {report.applied
            ? "These were imported, but no specimen type is set on them, so an order containing one will be refused. Set a specimen type on each under Tests."
            : "No specimen type is set on these, so once imported an order containing one will be refused until you set one under Tests."}
          <ul className="mt-xs flex flex-col gap-xs">
            {warnings.map((issue, index) => (
              <li key={`${String(issue.line)}-${issue.at ?? ""}-${String(index)}`}>
                <span className="font-mono text-caption">{issue.at ?? "the file"}</span>
                {issue.line === null ? "" : ` (line ${String(issue.line)})`} — {issue.message}
              </li>
            ))}
          </ul>
        </Alert>
      ) : null}

      {failed ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-small">
            <caption className="sr-only-label">Problems found in the submitted catalogue</caption>
            <thead>
              <tr className="text-left text-caption text-ink-muted">
                <th scope="col" className="pb-xs font-semibold">
                  Line
                </th>
                <th scope="col" className="pb-xs font-semibold">
                  Where
                </th>
                <th scope="col" className="pb-xs font-semibold">
                  Problem
                </th>
              </tr>
            </thead>
            <tbody>
              {report.issues.map((issue, index) => (
                <tr
                  key={`${String(issue.line)}-${issue.at ?? ""}-${String(index)}`}
                  className="border-t border-border"
                >
                  <td className="py-sm text-ink-muted" data-numeric>
                    {issue.line ?? "—"}
                  </td>
                  <td className="py-sm font-mono text-caption text-ink-secondary">
                    {issue.at ?? "the file"}
                  </td>
                  <td className="py-sm text-ink">{issue.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-md wide:grid-cols-4">
            <Count label="Tests" value={report.counts.tests} />
            <Count label="Parameters" value={report.counts.parameters} />
            <Count label="Reference ranges" value={report.counts.referenceRanges} />
            <Count label="Allowed values" value={report.counts.options} />
          </dl>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-small">
              <caption className="sr-only-label">Tests that would be created</caption>
              <thead>
                <tr className="text-left text-caption text-ink-muted">
                  <th scope="col" className="pb-xs font-semibold">
                    Code
                  </th>
                  <th scope="col" className="pb-xs font-semibold">
                    Name
                  </th>
                  <th scope="col" className="pb-xs font-semibold">
                    Parameters
                  </th>
                  <th scope="col" className="pb-xs font-semibold">
                    Ranges
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.tests.map((test) => (
                  <tr key={test.code} className="border-t border-border">
                    <td className="py-sm font-mono text-ink">{test.code}</td>
                    <td className="py-sm text-ink">{test.name}</td>
                    <td className="py-sm text-ink-secondary" data-numeric>
                      {test.parameters}
                    </td>
                    <td className="py-sm text-ink-secondary" data-numeric>
                      {test.referenceRanges}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Surface>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col gap-xs">
      <dt className="text-label text-ink-muted">{label}</dt>
      <dd className="text-card-title text-ink" data-numeric>
        {value}
      </dd>
    </div>
  );
}
