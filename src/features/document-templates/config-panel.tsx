"use client";

import {
  Building2,
  FileImage,
  FileText,
  LayoutTemplate,
  Image as ImageIcon,
  ListChecks,
  Palette,
  PanelBottom,
  PanelTop,
  PenLine,
} from "lucide-react";

import { SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { emptyToNull, FooterControls, HeaderControls } from "./band-controls";
import type { DraftResolution } from "./apply-draft";
import { DesignChoice } from "./design-choice";
import { ChoiceRow, ColorWell, Measurement, Millimetres, Section, Toggle } from "./controls";
import { ImageUpload } from "./image-upload";
import { LetterheadControls, SetupChoice, usesLetterhead } from "./letterhead-controls";
import { SignatoriesSection } from "./signatories-section";
import { TEXT_SIZE_PX } from "./types";
import type { Branding, ChromePalette, DocumentTemplate, DocumentType } from "./types";

/**
 * Everything a laboratory can decide about one document
 * (docs/UI_IMPLEMENTATION_PLAN.md §AD.9).
 *
 * ## The order is the order somebody works in
 *
 * How the page is made first, because everything about a header and a footer
 * depends on it (`SetupChoice`). Then branding, because it is shared and because it is the thing a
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
  showBarcode: { label: "Barcode", hint: "With the number under it." },
  showReferringDoctor: { label: "Referring doctor" },
  showPatientContact: { label: "Patient phone number" },
  showTimeline: {
    label: "Dates and times",
    hint: "Registered, collected, received and reported.",
  },
  showSpecimen: { label: "Sample number and collection time" },
  showMethod: { label: "Test method" },
  showUnits: { label: "Units" },
  showReferenceRanges: { label: "Reference ranges" },
  showAbnormalFlags: {
    label: "High and low markers",
    hint: "Results outside the range are marked in bold.",
  },
  showSignatures: { label: "Signatures" },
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
  fallback,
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
  /** What each design prints in until a colour is chosen. Null while loading. */
  fallback: DraftResolution["fallback"] | null;
  onTemplate: (changes: Partial<DocumentTemplate>) => void;
  onBranding: (changes: Partial<Branding>) => void;
  /** Gives a branch its own template first, when it has none. */
  prepareImage: () => Promise<void>;
  onImageChanged: (updated: unknown) => void;
}) {
  const letterhead = usesLetterhead(template);
  const band = {
    documentType,
    template,
    editable,
    scopeQuery,
    onTemplate,
    prepareImage,
    onImageChanged,
  };
  const bodyFields = BODY_FIELDS[documentType];
  const note = NOTE_LABEL[documentType];

  return (
    <div className="flex flex-col">
      <div className="border-b border-border px-lg py-md">
        <SetupChoice template={template} editable={editable} onTemplate={onTemplate} />
      </div>

      {letterhead ? (
        <>
          <Section
            icon={<FileImage />}
            title="Your letterhead"
            description="Upload it, then fit the text to it"
            defaultOpen
          >
            <LetterheadControls {...band} />
          </Section>
        </>
      ) : (
        <>
          <Section
            icon={<LayoutTemplate />}
            title="Design"
            description="How the header and footer look"
            defaultOpen
          >
            <DesignChoice
              template={template}
              branding={branding}
              fallback={fallback}
              editable={editable}
              onTemplate={onTemplate}
            />
          </Section>
          <Section icon={<Building2 />} title="Lab details" description="Name, address and contact">
            <SharedNote />

            <TextField
              label="Lab name"
              value={branding.name ?? ""}
              disabled={!editable}
              onChange={(event) => {
                onBranding({ name: emptyToNull(event.target.value) });
              }}
            />
            <TextField
              label="Tagline"
              hint="A short line under the name"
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
              hint="Such as CIN or UDYAM"
              value={branding.registrationNumber ?? ""}
              disabled={!editable}
              onChange={(event) => {
                onBranding({ registrationNumber: emptyToNull(event.target.value) });
              }}
            />
          </Section>

          <Section icon={<ImageIcon />} title="Logo" description="Your logo, and a second one">
            <SharedNote />
            <div className="flex flex-col gap-lg">
              <ImageUpload
                label="Logo"
                hint="No logo yet."
                path="/api/v1/branding/logo?slot=PRIMARY"
                present={branding.logoFileId !== null}
                disabled={!editable}
                onChanged={onImageChanged}
              />
              <ImageUpload
                label="Second logo"
                hint="Optional, such as an accreditation badge."
                path="/api/v1/branding/logo?slot=SECONDARY"
                present={branding.secondaryLogoFileId !== null}
                disabled={!editable}
                onChanged={onImageChanged}
              />
            </div>
          </Section>

          <Section icon={<PanelTop />} title="Header" description="The top of the page">
            <HeaderControls {...band} />
          </Section>
          <Section icon={<PanelBottom />} title="Footer" description="The bottom of the page">
            <FooterControls {...band} />
          </Section>
        </>
      )}

      <Section
        icon={<Palette />}
        title={documentType === "REPORT" ? "Colours, font and text size" : "Colours and font"}
        description="How the text looks"
      >
        <SharedNote />
        <InkControls
          inks={fallback?.[template.theme] ?? null}
          branding={branding}
          editable={editable}
          onBranding={onBranding}
        />
        {documentType === "REPORT" ? (
          <TextSize
            value={template.textSizePx}
            editable={editable}
            onChange={(textSizePx) => {
              onTemplate({ textSizePx });
            }}
          />
        ) : null}
      </Section>

      <Section
        icon={<ListChecks />}
        title="What to show"
        description="Choose what is printed on the page"
      >
        <TextField
          label="Title"
          hint="Leave empty to use the usual title."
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

        <Toggle
          label="Faint pattern behind the text"
          checked={template.showBodyWatermark}
          disabled={!editable}
          onChange={(value) => {
            onTemplate({ showBodyWatermark: value });
          }}
        />

        {documentType === "REPORT" && template.showSignatures ? (
          <Millimetres
            label="Space for signatures"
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
          hint="Printed small, at the end."
          rows={2}
          value={template.disclaimer ?? ""}
          disabled={!editable}
          onChange={(event) => {
            onTemplate({ disclaimer: emptyToNull(event.target.value) });
          }}
        />
      </Section>

      {documentType === "REPORT" ? (
        <Section
          icon={<PenLine />}
          title="Signatures"
          description="Who signs this branch’s reports"
        >
          <SignatoriesSection branchId={signatoryBranchId} editable={editable} />
        </Section>
      ) : null}

      <Section icon={<FileText />} title="Paper" description="Size and margins">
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
        {letterhead ? null : (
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
        )}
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
        {letterhead ? null : (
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
        )}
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

/** The inks and the typeface, which print whatever the page is made of. */
function InkControls({
  inks,
  branding,
  editable,
  onBranding,
}: {
  inks: ChromePalette | null;
  branding: Branding;
  editable: boolean;
  onBranding: (changes: Partial<Branding>) => void;
}) {
  return (
    <>
      <div className="mt-md">
        <ColorWell
          label="Main colour"
          value={branding.primaryColor}
          fallback={inks?.primary ?? "#16181d"}
          disabled={!editable}
          onChange={(value) => {
            onBranding({ primaryColor: value });
          }}
        />
        <ColorWell
          label="Second colour"
          value={branding.secondaryColor}
          fallback={inks?.secondary ?? "#4a4f5a"}
          disabled={!editable}
          onChange={(value) => {
            onBranding({ secondaryColor: value });
          }}
        />
        <ColorWell
          label="Accent colour"
          value={branding.accentColor}
          fallback={inks?.accent ?? "#16181d"}
          disabled={!editable}
          onChange={(value) => {
            onBranding({ accentColor: value });
          }}
        />
        <ColorWell
          label="Text colour"
          value={branding.textColor}
          fallback={inks?.text ?? "#16181d"}
          disabled={!editable}
          onChange={(value) => {
            onBranding({ textColor: value });
          }}
        />
      </div>

      <SelectField
        label="Font"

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
    </>
  );
}

/** The report's own: a bill and a receipt have none (docs/UI_IMPLEMENTATION_PLAN.md §BQ). */
function TextSize({
  value,
  editable,
  onChange,
}: {
  value: number;
  editable: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <div className="border-t border-border pt-sm">
      <Measurement
        unit="px"
        label="Text size"
        buttons
        min={TEXT_SIZE_PX.min}
        max={TEXT_SIZE_PX.max}
        value={value}
        disabled={!editable}
        onChange={onChange}
      />
      <p className="text-caption text-ink-muted">
        Only on the report. The usual size is {TEXT_SIZE_PX.usual}.
      </p>
    </div>
  );
}

/** Said where it matters: a shared value changed here changes all three. */
function SharedNote() {
  return (
    <p className="text-caption text-ink-muted">Used on the report, the bill and the receipt.</p>
  );
}
