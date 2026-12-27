/** The three agreements (docs/SAAS_PLAN.md §6), by the names in their addresses. */
export const LEGAL = {
  terms: { kind: "TERMS", name: "Terms of service" },
  privacy: { kind: "PRIVACY", name: "Privacy policy" },
  "data-agreement": { kind: "DATA_AGREEMENT", name: "Data agreement" },
} as const;

export type LegalPath = keyof typeof LEGAL;
export type LegalKind = (typeof LEGAL)[LegalPath]["kind"];

export const LEGAL_PATHS = Object.keys(LEGAL) as LegalPath[];

const pathOf = (kind: LegalKind): LegalPath =>
  LEGAL_PATHS.find((path) => LEGAL[path].kind === kind) ?? "terms";

export const legalName = (kind: LegalKind): string => LEGAL[pathOf(kind)].name;

/** One version, or whichever is in force. */
export const legalHref = (kind: LegalKind, version?: number): string =>
  `/legal/${pathOf(kind)}${version === undefined ? "" : `?version=${String(version)}`}`;

export interface LegalDocument {
  id: string;
  kind: LegalKind;
  version: number;
  /** What changed since the one before. */
  summary: string;
  publishedAt: string;
}
