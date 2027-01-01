import { TemplateCards } from "@/features/document-templates/template-cards";

/**
 * Settings → Document templates (docs/UI_IMPLEMENTATION_PLAN.md §BP): one card for each
 * document the laboratory gives out. Each opens its own editor, at `[document]`.
 */
export default function DocumentTemplatesPage() {
  return <TemplateCards />;
}
