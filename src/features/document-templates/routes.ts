import { DOCUMENT_TYPES } from "./types";
import type { DocumentType } from "./types";

/** Where the cards are. */
export const TEMPLATES = "/settings/document-templates";

/** The last part of each editor's address, in the words staff use. */
const NAMES: Record<DocumentType, string> = {
  REPORT: "report",
  INVOICE: "bill",
  RECEIPT: "receipt",
};

/** A document's editor, on the branch being looked at if there is one. */
export function templateHref(type: DocumentType, branchId: string | null = null): string {
  const branch = branchId === null ? "" : `?branch=${encodeURIComponent(branchId)}`;
  return `${TEMPLATES}/${NAMES[type]}${branch}`;
}

/** The document an address names, or undefined for anything else it might say. */
export const documentTypeOf = (name: string): DocumentType | undefined =>
  DOCUMENT_TYPES.find((type) => NAMES[type] === name);
