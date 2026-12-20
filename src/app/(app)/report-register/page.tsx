import { RegisterScreen } from "@/features/report-register/register-screen";

/**
 * `Reports` in the rail — the reporting register.
 *
 * ## Why the path is not `/reports`
 *
 * `/reports` is a **redirect**, and has been since the four operational
 * queues became tabs of `/operations` (§S.4.5). It carries its whole query
 * string across so that a bookmarked `/reports?status=AWAITING_RELEASE`
 * still lands on the same set of rows it always did — which is the one
 * thing AGENTS.md asks of those four retired routes. Taking the path over
 * would keep the URL resolving and quietly send every one of those links to
 * a different list.
 *
 * So this screen gets a path of its own, and the rail entry is labelled
 * `Reports` regardless: a label need not be its path, which is the same
 * reasoning that had `Collection` at `/samples` and `Laboratory` at
 * `/worklist` (§S.4.1), and the same split `/bills` and `/billing` already
 * live under.
 *
 * The screen itself is a client component because every piece of its state
 * — the window, the stage, the sort, the page, the search — is read from
 * and written to the URL in the browser.
 */
export default function ReportRegisterPage() {
  return <RegisterScreen />;
}
