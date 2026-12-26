"use client";

import { ChoiceRow } from "./controls";
import type { DraftResolution } from "./apply-draft";
import type { Branding, DocumentTemplate, DocumentTheme } from "./types";

/**
 * Which design the header and footer are drawn in
 * (docs/UI_IMPLEMENTATION_PLAN.md §AE.12).
 *
 * Each picture is in the inks the laboratory would get, so choosing between
 * them is choosing between what it would print.
 */
const DESIGNS: readonly { value: DocumentTheme; label: string }[] = [
  { value: "CURVE", label: "Modern" },
  { value: "BOLD", label: "Bold" },
  { value: "ELEGANT", label: "Elegant" },
  { value: "CLASSIC", label: "Simple" },
];

export function DesignChoice({
  template,
  branding,
  fallback,
  editable,
  onTemplate,
}: {
  template: DocumentTemplate;
  branding: Branding;
  /** What each design prints in until a colour is chosen. */
  fallback: DraftResolution["fallback"] | null;
  editable: boolean;
  onTemplate: (changes: Partial<DocumentTemplate>) => void;
}) {
  return (
    <ChoiceRow
      label="Choose a design"
      value={template.theme}
      disabled={!editable}
      options={DESIGNS.map((design) => ({
        ...design,
        picture: (
          <Thumbnail
            theme={design.value}
            primary={branding.primaryColor ?? fallback?.[design.value].primary ?? "#16181d"}
            accent={branding.accentColor ?? fallback?.[design.value].accent ?? "#16181d"}
          />
        ),
      }))}
      onChange={(theme) => {
        // A header of artwork, or none, would hide the design just chosen.
        onTemplate({ theme, headerMode: "BUILT" });
      }}
    />
  );
}

/** The page in miniature: its head and foot in the design, its body the same. */
function Thumbnail({
  theme,
  primary,
  accent,
}: {
  theme: DocumentTheme;
  primary: string;
  accent: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 120 150"
      className="w-full rounded-sm border border-border bg-surface"
    >
      {HEADS[theme]({ primary, accent })}
      <path
        d="M10 50h32M10 57h24M78 50h32M10 72h100M10 82h100M10 92h100M10 102h70"
        stroke="#16181d"
        strokeWidth="2"
        opacity=".18"
      />
    </svg>
  );
}

type Inks = { primary: string; accent: string };

const HEADS: Record<DocumentTheme, (inks: Inks) => React.ReactNode> = {
  CURVE: ({ primary, accent }) => (
    <>
      <path d="M120 0v36H92C101 25 106 14 105 0z" fill={accent} />
      <path d="M120 0v9c-9 6-13 16-15 27H92C101 25 106 14 105 0z" fill={primary} />
      <path d="M0 37h120" stroke={accent} strokeWidth="2" />
      <circle cx="17" cy="18" r="8" fill={accent} />
      <path d="M30 15h30" stroke={primary} strokeWidth="5" />
      <path d="M30 23h20" stroke={accent} strokeWidth="2" />
      <path d="M0 136c36 6 80 2 120-8v22H0z" fill={primary} />
    </>
  ),
  BOLD: ({ primary, accent }) => (
    <>
      <path d="M0 0h120v36H0z" fill={primary} />
      <path d="M0 36h120v3H0zM0 138h120v3H0z" fill={accent} />
      <rect x="8" y="9" width="18" height="18" rx="2" fill="#fff" />
      <circle cx="17" cy="18" r="6" fill={accent} />
      <path d="M33 15h32" stroke="#fff" strokeWidth="5" />
      <path d="M33 23h20M84 13h26M84 19h26M84 25h18" stroke="#fff" strokeWidth="2" opacity=".8" />
      <path d="M0 141h120v9H0z" fill={primary} />
    </>
  ),
  ELEGANT: ({ primary, accent }) => (
    <>
      <circle cx="60" cy="10" r="6" fill={accent} />
      <path d="M36 21h48" stroke={primary} strokeWidth="4" />
      <path d="M44 27h32M30 32h60" stroke={primary} strokeWidth="1.5" opacity=".5" />
      <path d="M0 37h120M0 137h120" stroke={primary} strokeWidth="2" />
      <path d="M0 40h120M0 134h120" stroke={accent} strokeWidth="1" />
      <path d="M36 143h48" stroke={primary} strokeWidth="1.5" opacity=".5" />
    </>
  ),
  CLASSIC: ({ primary }) => (
    <>
      <circle cx="17" cy="18" r="8" fill={primary} opacity=".75" />
      <path d="M31 13h36" stroke={primary} strokeWidth="4" />
      <path d="M31 20h46M31 26h40" stroke={primary} strokeWidth="1.5" opacity=".5" />
      <path d="M10 37h100" stroke={primary} strokeWidth="1.5" />
      <path d="M10 136h100" stroke={primary} strokeWidth="1" />
      <path d="M36 143h48" stroke={primary} strokeWidth="1.5" opacity=".5" />
    </>
  ),
};
