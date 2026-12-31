"use client";

import { ChoiceRow, Millimetres, Toggle } from "./controls";
import { ImageUpload } from "./image-upload";
import type { DocumentTemplate, DocumentType } from "./types";

/**
 * Whose head and foot this document prints
 * (docs/UI_IMPLEMENTATION_PLAN.md §AE.10).
 *
 * The first question on the panel, because every header and footer setting
 * depends on the answer. Each side keeps its own settings, so going from one
 * to the other and back loses nothing.
 */
export function SetupChoice({
  template,
  editable,
  onTemplate,
}: {
  template: DocumentTemplate;
  editable: boolean;
  onTemplate: (changes: Partial<DocumentTemplate>) => void;
}) {
  return (
    <ChoiceRow
      label="How do you want to set up this document?"
      value={usesLetterhead(template) ? "LETTERHEAD" : "DESIGN"}
      disabled={!editable}
      options={[
        {
          value: "LETTERHEAD",
          label: "Use my own letterhead",
          description: "Upload your ready-made page",
          picture: <LetterheadPicture />,
        },
        {
          value: "DESIGN",
          label: "Design it here",
          description: "Made from your lab details",
          picture: <DesignPicture />,
        },
      ]}
      onChange={(value) => {
        onTemplate(value === "LETTERHEAD" ? letterheadOf(template) : designOf(template));
      }}
    />
  );
}

/** The letterhead and the space it needs. Shared by the panel and the inspector. */
export function LetterheadControls({
  documentType,
  template,
  editable,
  scopeQuery,
  onTemplate,
  prepareImage,
  onImageChanged,
}: {
  documentType: DocumentType;
  template: DocumentTemplate;
  editable: boolean;
  scopeQuery: string;
  onTemplate: (changes: Partial<DocumentTemplate>) => void;
  /** Gives a branch its own template first, when it has none. */
  prepareImage: () => Promise<void>;
  onImageChanged: (updated: unknown) => void;
}) {
  return (
    <>
      <Step number={1} title="Upload your letterhead" />
      <ImageUpload
        label="Letterhead image"
        hint={`One full ${template.pageSize} page, saved as an image.`}
        path={`/api/v1/document-templates/${documentType}/image${scopeQuery === "" ? "?" : `${scopeQuery}&`}band=PAGE`}
        present={template.pageImageFileId !== null}
        disabled={!editable}
        prepare={prepareImage}
        onChanged={onImageChanged}
      />
      <p className="text-caption text-ink-muted">
        {documentType === "REPORT"
          ? "Reports use it as soon as it is uploaded, those released earlier too."
          : "New documents use it as soon as it is uploaded."}
      </p>

      <Step number={2} title="Keep your header and footer clear" />
      <p className="text-caption text-ink-muted">
        Results print between the two dashed lines on the page. Change the numbers until the lines
        clear your header and footer.
      </p>

      <Millimetres
        label="Space at the top"
        max={120}
        value={template.letterheadTopMm}
        disabled={!editable}
        onChange={(value) => {
          onTemplate({ letterheadTopMm: value });
        }}
      />
      <Millimetres
        label="Space at the bottom"
        max={120}
        value={template.letterheadBottomMm}
        disabled={!editable}
        onChange={(value) => {
          onTemplate({ letterheadBottomMm: value });
        }}
      />
      <Toggle
        label="Page numbers"
        hint="Printed just above your footer."
        checked={template.footerShowPageNumbers}
        disabled={!editable}
        onChange={(value) => {
          onTemplate({ footerShowPageNumbers: value });
        }}
      />
    </>
  );
}

function Step({ number, title }: { number: number; title: string }) {
  return (
    <h3 className="mt-sm flex items-center gap-sm text-label text-ink first:mt-0">
      <span
        aria-hidden="true"
        className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-caption text-surface"
      >
        {number}
      </span>
      {title}
    </h3>
  );
}

/** A page whose head and foot are already printed. */
function LetterheadPicture() {
  return (
    <svg aria-hidden="true" viewBox="0 0 60 76" className="mx-auto h-20 text-primary">
      <rect
        x="1"
        y="1"
        width="58"
        height="74"
        rx="3"
        className="fill-surface"
        stroke="currentColor"
      />
      <path
        d="M1 4a3 3 0 0 1 3-3h52a3 3 0 0 1 3 3v12H1zM1 64h58v8a3 3 0 0 1-3 3H4a3 3 0 0 1-3-3z"
        fill="currentColor"
      />
      <path d="M30 51V31m-8 8 8-8 8 8" fill="none" stroke="currentColor" strokeWidth="2.5" />
    </svg>
  );
}

/** A page put together from a logo, a name and lines of text. */
function DesignPicture() {
  return (
    <svg aria-hidden="true" viewBox="0 0 60 76" className="mx-auto h-20 text-primary">
      <rect
        x="1"
        y="1"
        width="58"
        height="74"
        rx="3"
        className="fill-surface"
        stroke="currentColor"
      />
      <circle cx="12" cy="12" r="5" fill="currentColor" />
      <path d="M21 10h16M21 14h10M7 22h46M7 66h46" stroke="currentColor" strokeWidth="2" />
      <path d="M9 31h42M9 38h42M9 45h30" stroke="currentColor" strokeWidth="1.5" opacity=".35" />
      <path d="M44 9h9M44 12h9M44 15h9" stroke="currentColor" strokeWidth="1.2" opacity=".6" />
    </svg>
  );
}

export function usesLetterhead(template: DocumentTemplate): boolean {
  return template.headerMode === "FULL_PAGE";
}

function letterheadOf(template: DocumentTemplate): Partial<DocumentTemplate> {
  if (usesLetterhead(template)) return {};

  return {
    headerMode: "FULL_PAGE",
    designHeaderMode: template.headerMode as DocumentTemplate["designHeaderMode"],
    // An uploaded footer with no image cannot be saved, and the control that
    // would fix it is not shown beside a letterhead.
    ...(template.footerMode === "UPLOAD" && template.footerFileId === null
      ? { footerMode: "BUILT" as const }
      : {}),
  };
}

function designOf(template: DocumentTemplate): Partial<DocumentTemplate> {
  const mode = template.designHeaderMode;
  return { headerMode: mode === "UPLOAD" && template.headerFileId === null ? "BUILT" : mode };
}
