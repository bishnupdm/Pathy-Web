import { redirect } from "next/navigation";

import { TEMPLATES, documentTypeOf } from "@/features/document-templates/routes";
import { DocumentTemplatesWorkspace } from "@/features/document-templates/workspace";

/**
 * One document's editor (docs/UI_IMPLEMENTATION_PLAN.md §AD, §BP): `report`, `bill` or
 * `receipt`. Any other address goes to the cards.
 */
export default async function DocumentTemplatePage({
  params,
}: {
  params: Promise<{ document: string }>;
}) {
  const type = documentTypeOf((await params).document);
  if (type === undefined) redirect(TEMPLATES);

  return <DocumentTemplatesWorkspace key={type} documentType={type} />;
}
