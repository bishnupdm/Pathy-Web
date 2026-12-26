"use client";

import { SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { ChoiceRow, ColorWell, Millimetres, Section, Toggle } from "./controls";
import { ImageUpload } from "./image-upload";
import { SignatoriesSection } from "./signatories-section";
import type { Branding, DocumentTemplate, DocumentType } from "./types";

/**
 * Everything a laboratory can decide about one document
 * (docs/UI_IMPLEMENTATION_PLAN.md §AD.9).
 *
 * ## The order is the order somebody works in
 *
 * Branding first, because it is shared and because it is the thing a
 * laboratory sets once; then the head, then the foot, then the body, then
 * the page. That is roughly top-to-bottom on the document, which is how
 * somebody looking at the preview beside it will hunt for a control.
 *
 * ## Only the settings this document has
 *
 * `showReferenceRanges` means nothing on a receipt and
 * `showDepartmentTotals` means nothing on a report. Rather than render them
 * disabled — which invites the question "why can't I?" — each is simply
 * absent, and `FIELDS` says which belong to which. A template row still
 * stores all of them, at their defaults; this is about what is worth asking.
 *
 * ## Branding is edited here and is not this document's
 *
 * The panel says so, in one line, because the single most confusing thing
 * about a shared setting is discovering it was shared after changing it.
 */

/** Which body settings each document actually has. */
const BODY_FIELDS: Record<DocumentType, readonly (keyof DocumentTemplate)[]> = {
  REPORT: [
    "showBarcode",
    "showReferringDoctor",
    "showTimeline",
    "showSpecimen",
    "showMethod",
    "showUnits",
    "showReferenceRanges",
    "showAbnormalFlags",
    "showSignatures",
  ],
  INVOICE: [
    "showBarcode",
    "showReferringDoctor",
    "showPatientContact",
    // `showDepartmentTotals` is deliberately **not** offered. The bill
    // document model carries per-department figures (register item B-22)
    // and neither renderer prints them — they are a *screen* breakdown on
    // the billing detail page. A switch for something no document draws is
    // a control that lies, and adding the block to the paper would be a
    // layout change nobody asked for. The column stays, defaulted and
    // unread, until a document has a use for it.
    "showPaymentHistory",
    "showAmountInWords",
    "showBalanceDue",
  ],
  RECEIPT: [
    "showBarcode",
    "showReferringDoctor",
    "showPatientContact",
    "showAmountInWords",
    "showBalanceDue",
    "showReceivedBy",
  ],
};

const BODY_LABELS: Partial<Record<keyof DocumentTemplate, { label: string; hint?: string }>> = {
  showBarcode: { label: "Barcode", hint: "Scannable, with the number printed beneath it." },
  showReferringDoctor: { label: "Referring doctor" },
  showPatientContact: { label: "Patient phone number" },
  showTimeline: {
    label: "The four stamps",
    hint: "Registered, collected, received and reported.",
  },
  showSpecimen: { label: "Specimen barcode and collection time" },
  showMethod: { label: "Method, under each test" },
  showUnits: { label: "Units column" },
  showReferenceRanges: { label: "Reference range column" },
  showAbnormalFlags: {
    label: "Abnormal markers",
    hint: "Bold and labelled, never colour alone — this document is photocopied.",
  },
  showSignatures: { label: "Signature block" },
  showPaymentHistory: { label: "List of payments received" },
  showAmountInWords: { label: "Amount in words" },
  showBalanceDue: { label: "Balance due" },
  showReceivedBy: { label: "Who took the money" },
};

const NOTE_LABEL: Record<DocumentType, { label: string; hint: string }> = {
  REPORT: { label: "Remarks", hint: "A standing note printed under the results." },
  INVOICE: { label: "Payment terms", hint: "Printed under the totals." },
  RECEIPT: { label: "Notes", hint: "Printed under the ledger." },
};

export function ConfigPanel({
  documentType,
  template,
  branding,
  editable,
  scopeQuery,
  signatoryBranchId,
  onTemplate,
  onBranding,
  prepareImage,
  onImageChanged,
}: {
  documentType: DocumentType;
  template: DocumentTemplate;
  branding: Branding;
  editable: boolean;
  /** `?branchId=…` or an empty string — the scope every write carries. */
  scopeQuery: string;
  /** The branch whose signatories this panel lists. Null while unresolved. */
  signatoryBranchId: string | null;
  onTemplate: (changes: Partial<DocumentTemplate>) => void;
  onBranding: (changes: Partial<Branding>) => void;
  /** Gives a branch its own template first, when it has none. */
  prepareImage: () => Promise<void>;
  onImageChanged: (updated: unknown) => void;
}) {
  const bodyFields = BODY_FIELDS[documentType];
  const note = NOTE_LABEL[documentType];

  return (
    <div className="flex flex-col">
      <Section title="Laboratory branding" description="Shared by all three documents" defaultOpen>
        <p className="mb-sm text-caption text-ink-muted">
          These are the laboratory&rsquo;s, not this document&rsquo;s — changing one changes the
          report, the bill and the receipt. A branch that has its own legal name, address or
          accreditation number keeps printing those instead.
        </p>

        <TextField
          label="Laboratory name"
          value={branding.name ?? ""}
          disabled={!editable}
          onChange={(event) => {
            onBranding({ name: emptyToNull(event.target.value) });
          }}
        />
        <TextField
          label="Tagline"
          hint="A short line under the name — “Accurate results. Better care.”"
          value={branding.tagline ?? ""}
          disabled={!editable}
          onChange={(event) => {
            onBranding({ tagline: emptyToNull(event.target.value) });
          }}
        />
        <TextAreaField
          label="Address"
          rows={2}
          value={branding.address ?? ""}
          disabled={!editable}
          onChange={(event) => {
            onBranding({ address: emptyToNull(event.target.value) });
          }}
        />
        <TextField
          label="Phone"
          value={branding.phone ?? ""}
          disabled={!editable}
          onChange={(event) => {
            onBranding({ phone: emptyToNull(event.target.value) });
          }}
        />
        <TextField
          label="Email"
          value={branding.email ?? ""}
          disabled={!editable}
          onChange={(event) => {
            onBranding({ email: emptyToNull(event.target.value) });
          }}
        />
        <TextField
          label="Website"
          value={branding.website ?? ""}
          disabled={!editable}
          onChange={(event) => {
            onBranding({ website: emptyToNull(event.target.value) });
          }}
        />
        <TextField
          label="Registration number"
          hint="CIN, UDYAM, or whatever the law asks a laboratory to print."
          value={branding.registrationNumber ?? ""}
          disabled={!editable}
          onChange={(event) => {
            onBranding({ registrationNumber: emptyToNull(event.target.value) });
          }}
        />

        <div className="mt-md flex flex-col gap-lg">
          <ImageUpload
            label="Logo"
            hint="No logo yet. A square or wide mark reads best in a header band."
            path="/api/v1/branding/logo?slot=PRIMARY"
            present={branding.logoFileId !== null}
            disabled={!editable}
            onChanged={onImageChanged}
          />
          <ImageUpload
            label="Second mark"
            hint="Optional — an accreditation badge or a group logo."
            path="/api/v1/branding/logo?slot=SECONDARY"
            present={branding.secondaryLogoFileId !== null}
            disabled={!editable}
            onChanged={onImageChanged}
          />
        </div>

        <div className="mt-md">
          <ColorWell
            label="Primary colour"
            value={branding.primaryColor}
            fallback="#16181d"
            disabled={!editable}
            onChange={(value) => {
              onBranding({ primaryColor: value });
            }}
          />
          <ColorWell
            label="Secondary colour"
            value={branding.secondaryColor}
            fallback="#4a4f5a"
            disabled={!editable}
            onChange={(value) => {
              onBranding({ secondaryColor: value });
            }}
          />
          <ColorWell
            label="Accent colour"
            value={branding.accentColor}
            fallback={template.theme === "CURVE" ? "#17b3a3" : "#16181d"}
            disabled={!editable}
            onChange={(value) => {
              onBranding({ accentColor: value });
            }}
          />
          <ColorWell
            label="Body text"
            value={branding.textColor}
            fallback="#16181d"
            disabled={!editable}
            onChange={(value) => {
              onBranding({ textColor: value });
            }}
          />
        </div>

        <SelectField
          label="Typeface"
          hint="Fonts already on the machine — a document never fetches one."
          value={branding.fontFamily}
          disabled={!editable}
          onChange={(event) => {
            onBranding({ fontFamily: event.target.value as Branding["fontFamily"] });
          }}
        >
          <option value="HELVETICA">Helvetica</option>
          <option value="ARIAL">Arial</option>
          <option value="TIMES">Times</option>
          <option value="GEORGIA">Georgia</option>
          <option value="SYSTEM">System</option>
        </SelectField>
      </Section>

      <Section title="Header" description="The band at the top of every page" defaultOpen>
        <ChoiceRow
          label="How the header is made"
          value={template.headerMode}
          disabled={!editable}
          options={[
            { value: "BUILT", label: "Built from branding" },
            { value: "UPLOAD", label: "Uploaded design" },
            { value: "FULL_PAGE", label: "Full-page letterhead" },
            { value: "NONE", label: "None" },
          ]}
          onChange={(value) => {
            onTemplate({ headerMode: value });
          }}
        />

        {template.headerMode === "BUILT" ? (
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

        {template.headerMode === "UPLOAD" || template.headerFileId !== null ? (
          <ImageUpload
            label="Header design"
            hint="No header artwork yet."
            path={`/api/v1/document-templates/${documentType}/image${scopeQuery === "" ? "?" : `${scopeQuery}&`}band=HEADER`}
            present={template.headerFileId !== null}
            disabled={!editable}
            prepare={prepareImage}
            onChanged={onImageChanged}
          />
        ) : null}

        {template.headerMode === "FULL_PAGE" ? (
          <>
            <ImageUpload
              label="Full-page letterhead"
              hint="One A4 image — head, watermark and foot together."
              path={`/api/v1/document-templates/${documentType}/image${scopeQuery === "" ? "?" : `${scopeQuery}&`}band=PAGE`}
              present={template.pageImageFileId !== null}
              disabled={!editable}
              prepare={prepareImage}
              onChanged={onImageChanged}
            />

            <p className="mt-sm text-caption text-ink-muted">
              The two heights below do not draw anything now — the artwork carries its own head and
              foot. They say where the body may start and stop, so nothing is printed over them.
            </p>

            <Millimetres
              label="Keep clear at the top"
              value={template.headerHeightMm}
              disabled={!editable}
              onChange={(value) => {
                onTemplate({ headerHeightMm: value });
              }}
            />
            <Millimetres
              label="Keep clear at the foot"
              value={template.footerHeightMm}
              disabled={!editable}
              onChange={(value) => {
                onTemplate({ footerHeightMm: value });
              }}
            />
          </>
        ) : null}

        {template.headerMode === "NONE" || template.headerMode === "FULL_PAGE" ? null : (
          <>
            <Millimetres
              label="Header height"
              value={template.headerHeightMm}
              disabled={!editable}
              onChange={(value) => {
                onTemplate({ headerHeightMm: value });
              }}
            />

            {template.headerMode === "UPLOAD" || template.headerFileId !== null ? (
              <ChoiceRow
                label="How the artwork fills the band"
                value={template.headerFit}
                disabled={!editable}
                options={[
                  { value: "CONTAIN", label: "Fit inside" },
                  { value: "COVER", label: "Fill and crop" },
                  { value: "FILL", label: "Stretch" },
                ]}
                onChange={(value) => {
                  onTemplate({ headerFit: value });
                }}
              />
            ) : template.theme === "CURVE" ? null : (
              <ChoiceRow
                label="Arrangement"
                value={template.headerLayout}
                disabled={!editable}
                options={[
                  { value: "LOGO_LEFT", label: "Logo left" },
                  { value: "LOGO_CENTER", label: "Logo centred" },
                  { value: "LOGO_RIGHT", label: "Logo right" },
                ]}
                onChange={(value) => {
                  onTemplate({ headerLayout: value });
                }}
              />
            )}

            <ChoiceRow
              label="Alignment"
              value={template.headerAlign}
              disabled={!editable}
              options={[
                { value: "LEFT", label: "Left" },
                { value: "CENTER", label: "Centre" },
                { value: "RIGHT", label: "Right" },
              ]}
              onChange={(value) => {
                onTemplate({ headerAlign: value });
              }}
            />

            {template.headerMode === "BUILT" && template.headerFileId === null ? (
              <div className="mt-xs">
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
                  label="Phone, email and website"
                  checked={template.headerShowContact}
                  disabled={!editable}
                  onChange={(value) => {
                    onTemplate({ headerShowContact: value });
                  }}
                />
              </div>
            ) : null}

            <Toggle
              label="Repeat on every page"
              hint="Reserves the band in the page margin, so no text can run under it."
              checked={template.headerRepeat}
              disabled={!editable}
              onChange={(value) => {
                onTemplate({ headerRepeat: value });
              }}
            />
            <Toggle
              label="Rule under the header"
              checked={template.headerRule}
              disabled={!editable}
              onChange={(value) => {
                onTemplate({ headerRule: value });
              }}
            />
          </>
        )}
      </Section>

      <Section title="Footer" description="What the laboratory says at the foot">
        {template.headerMode === "FULL_PAGE" ? (
          <p className="text-caption text-ink-muted">
            This document prints a full-page letterhead, which carries its own foot. These settings
            come back if you switch the header to another design.
          </p>
        ) : null}

        <ChoiceRow
          label="How the footer is made"
          value={template.footerMode}
          disabled={!editable}
          options={[
            { value: "BUILT", label: "Built from text" },
            { value: "UPLOAD", label: "Uploaded design" },
            { value: "NONE", label: "None" },
          ]}
          onChange={(value) => {
            onTemplate({ footerMode: value });
          }}
        />

        {template.footerMode === "UPLOAD" || template.footerFileId !== null ? (
          <ImageUpload
            label="Footer design"
            hint="No footer artwork yet."
            path={`/api/v1/document-templates/${documentType}/image${scopeQuery === "" ? "?" : `${scopeQuery}&`}band=FOOTER`}
            present={template.footerFileId !== null}
            disabled={!editable}
            prepare={prepareImage}
            onChanged={onImageChanged}
          />
        ) : null}

        {template.footerMode === "NONE" ? null : (
          <>
            <Millimetres
              label="Footer height"
              value={template.footerHeightMm}
              disabled={!editable}
              onChange={(value) => {
                onTemplate({ footerHeightMm: value });
              }}
            />

            {template.footerMode === "BUILT" ? (
              <>
                <p className="mt-sm text-caption text-ink-muted">
                  Nothing below is printed unless you write it. This software will not claim an
                  accreditation on a laboratory&rsquo;s behalf.
                </p>
                <TextField
                  label="Accreditation"
                  hint="Exactly as it should print — “NABL accredited, M-0000”."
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
                  label="Registration"
                  hint="Left empty, the branch's accreditation number prints here."
                  value={template.footerRegistrationText ?? ""}
                  disabled={!editable}
                  onChange={(event) => {
                    onTemplate({ footerRegistrationText: emptyToNull(event.target.value) });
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
                <TextAreaField
                  label="Disclaimer"
                  rows={2}
                  value={template.footerDisclaimerText ?? ""}
                  disabled={!editable}
                  onChange={(event) => {
                    onTemplate({ footerDisclaimerText: emptyToNull(event.target.value) });
                  }}
                />
                <Toggle
                  label="Phone, email and website"
                  checked={template.footerShowContact}
                  disabled={!editable}
                  onChange={(value) => {
                    onTemplate({ footerShowContact: value });
                  }}
                />
              </>
            ) : null}

            <ChoiceRow
              label="Alignment"
              value={template.footerAlign}
              disabled={!editable}
              options={[
                { value: "LEFT", label: "Left" },
                { value: "CENTER", label: "Centre" },
                { value: "RIGHT", label: "Right" },
              ]}
              onChange={(value) => {
                onTemplate({ footerAlign: value });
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
              label="Rule above the footer"
              checked={template.footerRule}
              disabled={!editable}
              onChange={(value) => {
                onTemplate({ footerRule: value });
              }}
            />
            <Toggle
              label="Page numbers"
              hint="“Page 2 of 5”, in a strip reserved below the footer."
              checked={template.footerShowPageNumbers}
              disabled={!editable}
              onChange={(value) => {
                onTemplate({ footerShowPageNumbers: value });
              }}
            />
          </>
        )}
      </Section>

      <Section title="Document body" description="What this document shows">
        <TextField
          label="Title"
          hint="Leave empty to keep the document's own heading."
          value={template.title ?? ""}
          disabled={!editable}
          onChange={(event) => {
            onTemplate({ title: emptyToNull(event.target.value) });
          }}
        />

        <div className="mt-xs">
          {bodyFields.map((field) => {
            const labels = BODY_LABELS[field];
            if (labels === undefined) return null;

            return (
              <Toggle
                key={field}
                label={labels.label}
                hint={labels.hint}
                checked={template[field] === true}
                disabled={!editable}
                onChange={(value) => {
                  onTemplate({ [field]: value } as Partial<DocumentTemplate>);
                }}
              />
            );
          })}
        </div>

        {documentType === "REPORT" && template.showSignatures ? (
          <Millimetres
            label="Signature band height"
            value={template.signatureHeightMm}
            disabled={!editable}
            onChange={(value) => {
              onTemplate({ signatureHeightMm: value });
            }}
          />
        ) : null}

        <TextAreaField
          label={note.label}
          hint={note.hint}
          rows={2}
          value={template.bodyNote ?? ""}
          disabled={!editable}
          onChange={(event) => {
            onTemplate({ bodyNote: emptyToNull(event.target.value) });
          }}
        />
        <TextAreaField
          label="Disclaimer"
          hint="Printed small, below the body."
          rows={2}
          value={template.disclaimer ?? ""}
          disabled={!editable}
          onChange={(event) => {
            onTemplate({ disclaimer: emptyToNull(event.target.value) });
          }}
        />
      </Section>

      {documentType === "REPORT" ? (
        <Section title="Signatories" description="Who may sign this branch's reports">
          <SignatoriesSection branchId={signatoryBranchId} editable={editable} />
        </Section>
      ) : null}

      <Section title="Page" description="Paper size and margins">
        <ChoiceRow
          label="Paper"
          value={template.pageSize}
          disabled={!editable}
          options={[
            { value: "A4", label: "A4" },
            { value: "A5", label: "A5" },
          ]}
          onChange={(value) => {
            onTemplate({ pageSize: value });
          }}
        />
        <Millimetres
          label="Top margin"
          min={3}
          max={40}
          value={template.marginTopMm}
          disabled={!editable}
          onChange={(value) => {
            onTemplate({ marginTopMm: value });
          }}
        />
        <Millimetres
          label="Right margin"
          min={3}
          max={40}
          value={template.marginRightMm}
          disabled={!editable}
          onChange={(value) => {
            onTemplate({ marginRightMm: value });
          }}
        />
        <Millimetres
          label="Bottom margin"
          min={3}
          max={40}
          value={template.marginBottomMm}
          disabled={!editable}
          onChange={(value) => {
            onTemplate({ marginBottomMm: value });
          }}
        />
        <Millimetres
          label="Left margin"
          min={3}
          max={40}
          value={template.marginLeftMm}
          disabled={!editable}
          onChange={(value) => {
            onTemplate({ marginLeftMm: value });
          }}
        />
        <TextField
          label="Template name"
          value={template.name}
          disabled={!editable}
          onChange={(event) => {
            onTemplate({ name: event.target.value });
          }}
        />
      </Section>
    </div>
  );
}

/** An emptied field clears the value rather than storing a blank string. */
function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : value;
}
