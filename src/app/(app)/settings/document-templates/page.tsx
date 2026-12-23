import { DocumentTemplatesWorkspace } from "@/features/document-templates/workspace";

/**
 * Settings → Document Templates
 * (docs/UI_IMPLEMENTATION_PLAN.md §AD).
 *
 * The one place a laboratory decides what its paper looks like — the
 * report, the bill and the receipt. It absorbs `/settings/report-identity`,
 * which now redirects here: two screens that both set a letterhead is the
 * second copy `AGENTS.md`'s standing instruction exists to prevent.
 */
export default function DocumentTemplatesPage() {
  return <DocumentTemplatesWorkspace />;
}
