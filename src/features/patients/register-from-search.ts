import type { PatientFields } from "./patient-form";

/** `asha rao` is a name typed in a hurry; `McDonald` is one typed as meant. */
function capitalised(name: string): string {
  return name === name.toLowerCase()
    ? name.replace(/(^|\s)\S/g, (first) => first.toUpperCase())
    : name;
}

/**
 * What a search that found nobody already says about the new patient, so it
 * is not typed twice. Everything it fills in stays editable.
 *
 * A patient ID says nothing: the server assigns those.
 */
export function registerFromSearch(search: string, dateOfBirth: string): PatientFields {
  const fields: PatientFields = dateOfBirth === "" ? {} : { dateOfBirth };
  const text = search.trim().replace(/\s+/g, " ");

  if (text === "" || /^P-?\d/i.test(text)) return fields;
  if (text.includes("@")) return { ...fields, email: text };
  if (/^[\d\s+()-]+$/.test(text)) return { ...fields, phone: text };

  const [firstName = "", ...rest] = capitalised(text).split(" ");
  return { ...fields, firstName, ...(rest.length > 0 ? { lastName: rest.join(" ") } : {}) };
}
