"use client";

import { TextAreaField, TextField } from "@/components/ui/field";
import { ChoiceRow, Millimetres, MoreOptions, Toggle } from "./controls";
import { ImageUpload } from "./image-upload";
import type { Alignment, DocumentTemplate, DocumentType, ImageFit } from "./types";

/**
 * The header's and the footer's settings
 * (docs/UI_IMPLEMENTATION_PLAN.md §AE.11).
 *
 * One set of each, shown in the settings list and beside a clicked band, so
 * the two can never offer different things. What most laboratories change
 * comes first; the rest is under More options.
 */
export interface BandProps {
  documentType: DocumentType;
  template: DocumentTemplate;
  editable: boolean;
  /** `?branchId=…` or an empty string — the scope every write carries. */
  scopeQuery: string;
  onTemplate: (changes: Partial<DocumentTemplate>) => void;
  /** Gives a branch its own template first, when it has none. */
  prepareImage: () => Promise<void>;
  onImageChanged: (updated: unknown) => void;
}

export function HeaderControls(props: BandProps) {
  const { template, editable, onTemplate } = props;
  const mode = template.headerMode;
  /** The other designs place the logo and draw their own lines. */
  const simple = mode === "BUILT" && template.theme === "CLASSIC";

  return (
    <>
      <ChoiceRow
        label="Style"
        value={mode}
        disabled={!editable}
        options={[
          { value: "BUILT", label: "Use the design" },
          { value: "UPLOAD", label: "My own image" },
          { value: "NONE", label: "No header" },
        ]}
        onChange={(value) => {
          onTemplate({ headerMode: value });
        }}
      />

      {mode === "UPLOAD" ? <BandImage {...props} band="HEADER" /> : null}

      {mode === "BUILT" ? (
        <fieldset className="mt-xs">
          <legend className="text-small text-ink">Show</legend>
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
            label="Address"
            checked={template.headerShowAddress}
            disabled={!editable}
            onChange={(value) => {
              onTemplate({ headerShowAddress: value });
            }}
          />
          <Toggle
            label="Contact details"
            checked={template.headerShowContact}
            disabled={!editable}
            onChange={(value) => {
              onTemplate({ headerShowContact: value });
            }}
          />
          <Toggle
            label="Website"
            checked={template.headerShowWebsite}
            disabled={!editable || !template.headerShowContact}
            onChange={(value) => {
              onTemplate({ headerShowWebsite: value });
            }}
          />
        </fieldset>
      ) : null}

      {mode === "NONE" ? null : (
        <>
          <Millimetres
            label="Height"
            value={template.headerHeightMm}
            disabled={!editable}
            onChange={(value) => {
              onTemplate({ headerHeightMm: value });
            }}
          />

          <MoreOptions>
            {simple ? (
              <ChoiceRow
                label="Logo position"
                value={template.headerLayout}
                disabled={!editable}
                options={[
                  { value: "LOGO_LEFT", label: "Left" },
                  { value: "LOGO_CENTER", label: "Centre" },
                  { value: "LOGO_RIGHT", label: "Right" },
                ]}
                onChange={(value) => {
                  onTemplate({ headerLayout: value });
                }}
              />
            ) : null}
            {mode === "UPLOAD" ? (
              <ImageFitChoice
                value={template.headerFit}
                disabled={!editable}
                onChange={(value) => {
                  onTemplate({ headerFit: value });
                }}
              />
            ) : null}
            {simple || mode === "UPLOAD" ? (
              <AlignmentChoice
                value={template.headerAlign}
                disabled={!editable}
                onChange={(value) => {
                  onTemplate({ headerAlign: value });
                }}
              />
            ) : null}
            <Toggle
              label="Show on every page"
              checked={template.headerRepeat}
              disabled={!editable}
              onChange={(value) => {
                onTemplate({ headerRepeat: value });
              }}
            />
            {simple || mode === "UPLOAD" ? (
              <Toggle
                label="Line under the header"
                checked={template.headerRule}
                disabled={!editable}
                onChange={(value) => {
                  onTemplate({ headerRule: value });
                }}
              />
            ) : null}
          </MoreOptions>
        </>
      )}
    </>
  );
}

export function FooterControls(props: BandProps) {
  const { template, editable, onTemplate } = props;
  const plain = template.footerMode === "UPLOAD" || template.theme === "CLASSIC";

  return (
    <>
      <ChoiceRow
        label="Style"
        value={template.footerMode}
        disabled={!editable}
        options={[
          { value: "BUILT", label: "My own text" },
          { value: "UPLOAD", label: "My own image" },
          { value: "NONE", label: "No footer" },
        ]}
        onChange={(value) => {
          onTemplate({ footerMode: value });
        }}
      />

      {template.footerMode === "UPLOAD" ? <BandImage {...props} band="FOOTER" /> : null}

      {template.footerMode === "BUILT" ? (
        <>
          <p className="text-caption text-ink-muted">Anything you leave empty is not printed.</p>
          <TextField
            label="Accreditation"
            hint="For example: NABL accredited, M-0000"
            value={template.footerAccreditationText ?? ""}
            disabled={!editable}
            onChange={(event) => {
              onTemplate({ footerAccreditationText: emptyToNull(event.target.value) });
            }}
          />
          <TextField
            label="Certification"
            value={template.footerCertificationText ?? ""}
            disabled={!editable}
            onChange={(event) => {
              onTemplate({ footerCertificationText: emptyToNull(event.target.value) });
            }}
          />
          <TextField
            label="Thank-you line"
            value={template.footerThankYouText ?? ""}
            disabled={!editable}
            onChange={(event) => {
              onTemplate({ footerThankYouText: emptyToNull(event.target.value) });
            }}
          />
          <TextField
            label="Registration"
            hint="If empty, the branch’s accreditation number is printed."
            value={template.footerRegistrationText ?? ""}
            disabled={!editable}
            onChange={(event) => {
              onTemplate({ footerRegistrationText: emptyToNull(event.target.value) });
            }}
          />
          <TextAreaField
            label="Small print"
            rows={2}
            value={template.footerDisclaimerText ?? ""}
            disabled={!editable}
            onChange={(event) => {
              onTemplate({ footerDisclaimerText: emptyToNull(event.target.value) });
            }}
          />
          <Toggle
            label="Contact details"
            checked={template.footerShowContact}
            disabled={!editable}
            onChange={(value) => {
              onTemplate({ footerShowContact: value });
            }}
          />
        </>
      ) : null}

      {template.footerMode === "NONE" ? null : (
        <>
          <Toggle
            label="Page numbers"
            checked={template.footerShowPageNumbers}
            disabled={!editable}
            onChange={(value) => {
              onTemplate({ footerShowPageNumbers: value });
            }}
          />
          <Millimetres
            label="Height"
            value={template.footerHeightMm}
            disabled={!editable}
            onChange={(value) => {
              onTemplate({ footerHeightMm: value });
            }}
          />

          <MoreOptions>
            {template.footerMode === "UPLOAD" ? (
              <ImageFitChoice
                value={template.footerFit}
                disabled={!editable}
                onChange={(value) => {
                  onTemplate({ footerFit: value });
                }}
              />
            ) : null}
            {plain ? (
              <AlignmentChoice
                value={template.footerAlign}
                disabled={!editable}
                onChange={(value) => {
                  onTemplate({ footerAlign: value });
                }}
              />
            ) : null}
            <Toggle
              label="Show on every page"
              checked={template.footerRepeat}
              disabled={!editable}
              onChange={(value) => {
                onTemplate({ footerRepeat: value });
              }}
            />
            {plain ? (
              <Toggle
                label="Line above the footer"
                checked={template.footerRule}
                disabled={!editable}
                onChange={(value) => {
                  onTemplate({ footerRule: value });
                }}
              />
            ) : null}
          </MoreOptions>
        </>
      )}
    </>
  );
}

function BandImage({
  band,
  documentType,
  template,
  editable,
  scopeQuery,
  prepareImage,
  onImageChanged,
}: BandProps & { band: "HEADER" | "FOOTER" }) {
  const header = band === "HEADER";

  return (
    <ImageUpload
      label={header ? "Header image" : "Footer image"}
      hint={header ? "A wide image for the top of the page." : "A wide image for the page’s foot."}
      path={`/api/v1/document-templates/${documentType}/image${scopeQuery === "" ? "?" : `${scopeQuery}&`}band=${band}`}
      present={(header ? template.headerFileId : template.footerFileId) !== null}
      disabled={!editable}
      prepare={prepareImage}
      onChanged={onImageChanged}
    />
  );
}

function ImageFitChoice({
  value,
  disabled,
  onChange,
}: {
  value: ImageFit;
  disabled: boolean;
  onChange: (value: ImageFit) => void;
}) {
  return (
    <ChoiceRow
      label="How the image fits"
      value={value}
      disabled={disabled}
      options={[
        { value: "CONTAIN", label: "Show all of it" },
        { value: "COVER", label: "Fill and crop" },
        { value: "FILL", label: "Stretch" },
      ]}
      onChange={onChange}
    />
  );
}

function AlignmentChoice({
  value,
  disabled,
  onChange,
}: {
  value: Alignment;
  disabled: boolean;
  onChange: (value: Alignment) => void;
}) {
  return (
    <ChoiceRow
      label="Alignment"
      value={value}
      disabled={disabled}
      options={[
        { value: "LEFT", label: "Left" },
        { value: "CENTER", label: "Centre" },
        { value: "RIGHT", label: "Right" },
      ]}
      onChange={onChange}
    />
  );
}

/** An emptied field clears the value rather than storing a blank string. */
export function emptyToNull(value: string): string | null {
  return value.trim() === "" ? null : value;
}
