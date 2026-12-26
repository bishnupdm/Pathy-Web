"use client";

import { X } from "lucide-react";

import { IconButton } from "@/components/ui/icon-button";
import { FooterControls, HeaderControls } from "./band-controls";
import { LetterheadControls, usesLetterhead } from "./letterhead-controls";
import type { DocumentEditor } from "./use-editor";
import type { DocumentTemplate, DocumentType } from "./types";

/**
 * The controls for whatever is selected on the document
 * (docs/UI_IMPLEMENTATION_PLAN.md §AE.4).
 *
 * ## Why this is not the configuration panel in a popover
 *
 * The panel lists every setting a document has; this lists the settings of
 * the **one thing somebody just clicked**. Those are different jobs, and
 * collapsing them would give back the screen this cycle moved away from —
 * a form you hunt through, beside a picture you cannot touch.
 *
 * It sits beside the document rather than over it. A popover anchored to a
 * band would cover the band being configured, which is the one thing a
 * person adjusting a header height needs to watch.
 *
 * ## It owns nothing
 *
 * These are the panel's own controls (`band-controls.tsx`), writing through the
 * same `onTemplate`, so a height changed here and a height changed there are one
 * edit to one field. There is no inspector state to fall out of step.
 */
export function Inspector({
  editor,
  documentType,
  template,
  editable,
  scopeQuery,
  onTemplate,
  prepareImage,
  onImageChanged,
}: {
  editor: DocumentEditor;
  documentType: DocumentType;
  template: DocumentTemplate;
  editable: boolean;
  scopeQuery: string;
  onTemplate: (changes: Partial<DocumentTemplate>) => void;
  /** Gives a branch its own template first, when it has none. */
  prepareImage: () => Promise<void>;
  onImageChanged: (updated: unknown) => void;
}) {
  const target = editor.target;
  if (target === null) return null;

  // Its top and bottom are one piece of artwork, set up in one place.
  const letterhead = usesLetterhead(template);
  const { title, description } = letterhead
    ? { title: "Your letterhead", description: "The page this document prints on." }
    : target;

  const controls = {
    documentType,
    template,
    editable,
    scopeQuery,
    onTemplate,
    prepareImage,
    onImageChanged,
  };

  return (
    <aside
      className="order-last flex h-[45%] shrink-0 flex-col border-t border-border bg-surface desktop:order-none desktop:h-auto desktop:w-[380px] desktop:border-t-0 desktop:border-r"
      aria-label={`${title} settings`}
    >
      <div className="flex items-start justify-between gap-md border-b border-border px-lg py-md">
        <span className="min-w-0">
          <span className="block text-label text-ink">{title}</span>
          <span className="block text-caption text-ink-muted">{description}</span>
        </span>
        <IconButton
          label="Close"
          size="sm"
          icon={<X aria-hidden="true" className="size-4" />}
          onClick={() => {
            editor.select(null);
          }}
        />
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-sm slim-scroll overflow-y-auto px-lg py-md">
        {letterhead ? (
          <LetterheadControls {...controls} />
        ) : target.field === "header" ? (
          <HeaderControls {...controls} />
        ) : (
          <FooterControls {...controls} />
        )}
      </div>
    </aside>
  );
}
