"use client";

import { X } from "lucide-react";

import { IconButton } from "@/components/ui/icon-button";
import { ChoiceRow, ColorWell, Millimetres, Toggle } from "./controls";
import { ImageUpload } from "./image-upload";
import type { DocumentEditor } from "./use-editor";
import type { Branding, DocumentTemplate, DocumentType } from "./types";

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
 * Every control writes through the same `onTemplate` / `onBranding` the
 * panel uses, so a height changed here and a height changed there are one
 * edit to one field. There is no inspector state to fall out of step.
 */
export function Inspector({
  editor,
  documentType,
  template,
  branding,
  editable,
  scopeQuery,
  onTemplate,
  onBranding,
  prepareImage,
  onImageChanged,
}: {
  editor: DocumentEditor;
  documentType: DocumentType;
  template: DocumentTemplate;
  branding: Branding;
  editable: boolean;
  scopeQuery: string;
  onTemplate: (changes: Partial<DocumentTemplate>) => void;
  onBranding: (changes: Partial<Branding>) => void;
  /** Gives a branch its own template first, when it has none. */
  prepareImage: () => Promise<void>;
  onImageChanged: (updated: unknown) => void;
}) {
  const target = editor.target;
  if (target === null) return null;

  const band = target.field === "header" ? "HEADER" : "FOOTER";
  const imagePath =
    `/api/v1/document-templates/${documentType}/image` +
    `${scopeQuery === "" ? "?" : `${scopeQuery}&`}band=${band}`;

  return (
    <aside
      className="flex h-[45%] shrink-0 flex-col border-t border-border bg-surface desktop:h-auto desktop:w-[300px] desktop:border-t-0 desktop:border-l"
      aria-label={`${target.title} settings`}
    >
      <div className="flex items-start justify-between gap-md border-b border-border px-lg py-md">
        <span className="min-w-0">
          <span className="block text-label text-ink">{target.title}</span>
          <span className="block text-caption text-ink-muted">{target.description}</span>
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

      <div className="min-h-0 flex-1 overflow-y-auto px-lg py-md">
        {target.field === "header" ? (
          <HeaderControls
            template={template}
            branding={branding}
            editable={editable}
            imagePath={imagePath}
            onTemplate={onTemplate}
            onBranding={onBranding}
            prepareImage={prepareImage}
            onImageChanged={onImageChanged}
          />
        ) : (
          <FooterControls
            template={template}
            editable={editable}
            imagePath={imagePath}
            onTemplate={onTemplate}
            prepareImage={prepareImage}
            onImageChanged={onImageChanged}
          />
        )}
      </div>
    </aside>
  );
}

function HeaderControls({
  template,
  branding,
  editable,
  imagePath,
  onTemplate,
  onBranding,
  prepareImage,
  onImageChanged,
}: {
  template: DocumentTemplate;
  branding: Branding;
  editable: boolean;
  imagePath: string;
  onTemplate: (changes: Partial<DocumentTemplate>) => void;
  onBranding: (changes: Partial<Branding>) => void;
  /** Gives a branch its own template first, when it has none. */
  prepareImage: () => Promise<void>;
  onImageChanged: (updated: unknown) => void;
}) {
  const designed = template.theme === "CURVE";
  const built = template.headerMode === "BUILT";

  return (
    <>
      {/* A header made of artwork has no design, ink or rows to set. */}
      {built ? (
        <ChoiceRow
          label="Design"
          value={template.theme}
          disabled={!editable}
          options={[
            { value: "CURVE", label: "Designed" },
            { value: "CLASSIC", label: "Plain" },
          ]}
          onChange={(value) => {
            onTemplate({ theme: value });
          }}
        />
      ) : null}

      <Millimetres
        label={template.headerMode === "FULL_PAGE" ? "Keep clear at the top" : "Band height"}
        value={template.headerHeightMm}
        disabled={!editable}
        onChange={(value) => {
          onTemplate({ headerHeightMm: value });
        }}
      />

      {built ? (
        <>
          {/* The two inks the design moves together. Changing the accent
          recolours the curve, the icon discs and the badge rules at once —
          which is why it is a field of its own rather than a reuse of the
          muted text colour. */}
          <ColorWell
            label="Brand accent"
            value={branding.accentColor}
            fallback={designed ? "#17b3a3" : "#16181d"}
            disabled={!editable}
            onChange={(value) => {
              onBranding({ accentColor: value });
            }}
          />
          <ColorWell
            label="Heading ink"
            value={branding.primaryColor}
            fallback={designed ? "#0f3c4c" : "#16181d"}
            disabled={!editable}
            onChange={(value) => {
              onBranding({ primaryColor: value });
            }}
          />

          <Toggle
            label="Logo"
            checked={template.headerShowLogo}
            disabled={!editable}
            onChange={(value) => {
              onTemplate({ headerShowLogo: value });
            }}
          />
          <Toggle
            label="Tagline"
            checked={template.headerShowTagline}
            disabled={!editable}
            onChange={(value) => {
              onTemplate({ headerShowTagline: value });
            }}
          />
          <Toggle
            label="Address row"
            checked={template.headerShowAddress}
            disabled={!editable}
            onChange={(value) => {
              onTemplate({ headerShowAddress: value });
            }}
          />
          <Toggle
            label="Website row"
            checked={template.headerShowWebsite}
            disabled={!editable}
            onChange={(value) => {
              onTemplate({ headerShowWebsite: value });
            }}
          />
        </>
      ) : null}
      {template.headerMode === "FULL_PAGE" ? null : (
        <Toggle
          label="Repeat on every page"
          hint="Reserves the band in the page margin, so no text runs under it."
          checked={template.headerRepeat}
          disabled={!editable}
          onChange={(value) => {
            onTemplate({ headerRepeat: value });
          }}
        />
      )}

      <div className="mt-lg flex flex-col gap-lg">
        <ImageUpload
          label="Or upload a header"
          hint="Artwork replaces the whole band."
          path={imagePath}
          present={template.headerFileId !== null}
          disabled={!editable}
          prepare={prepareImage}
          onChanged={onImageChanged}
        />

        {/* The whole page, for a laboratory that already has designed
            artwork. Uploading it switches the document to FULL_PAGE: the
            bands stop being drawn and their heights become the space the
            body is kept out of. */}
        <ImageUpload
          label="Or a full-page letterhead"
          hint="One A4 image — head, watermark and foot together."
          path={imagePath.replace("band=HEADER", "band=PAGE")}
          present={template.pageImageFileId !== null}
          disabled={!editable}
          prepare={prepareImage}
          onChanged={onImageChanged}
        />
      </div>
    </>
  );
}

function FooterControls({
  template,
  editable,
  imagePath,
  onTemplate,
  prepareImage,
  onImageChanged,
}: {
  template: DocumentTemplate;
  editable: boolean;
  imagePath: string;
  onTemplate: (changes: Partial<DocumentTemplate>) => void;
  /** Gives a branch its own template first, when it has none. */
  prepareImage: () => Promise<void>;
  onImageChanged: (updated: unknown) => void;
}) {
  return (
    <>
      <p className="mb-sm text-caption text-ink-muted">
        The three badge slots print only what you type into them. Nothing is claimed on your
        laboratory&rsquo;s behalf — an empty slot prints nothing at all.
      </p>

      <Millimetres
        label="Band height"
        value={template.footerHeightMm}
        disabled={!editable}
        onChange={(value) => {
          onTemplate({ footerHeightMm: value });
        }}
      />
      <Toggle
        label="Repeat on every page"
        checked={template.footerRepeat}
        disabled={!editable}
        onChange={(value) => {
          onTemplate({ footerRepeat: value });
        }}
      />
      <Toggle
        label="Page numbers"
        hint="Printed in a strip reserved below the band."
        checked={template.footerShowPageNumbers}
        disabled={!editable}
        onChange={(value) => {
          onTemplate({ footerShowPageNumbers: value });
        }}
      />
      <Toggle
        label="Contact line"
        checked={template.footerShowContact}
        disabled={!editable}
        onChange={(value) => {
          onTemplate({ footerShowContact: value });
        }}
      />
      <Toggle
        label="Motif behind the body"
        hint="A faint mark in the accent ink, behind the page."
        checked={template.showBodyWatermark}
        disabled={!editable}
        onChange={(value) => {
          onTemplate({ showBodyWatermark: value });
        }}
      />

      <div className="mt-lg">
        <ImageUpload
          label="Or upload a footer"
          hint="Artwork replaces the whole band."
          path={imagePath}
          present={template.footerFileId !== null}
          disabled={!editable}
          prepare={prepareImage}
          onChanged={onImageChanged}
        />
      </div>
    </>
  );
}
