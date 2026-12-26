import type { DocumentChrome } from "@/features/document-templates/types";
import { code128bBars, code128bModuleCount } from "@/lib/barcode";

/**
 * What a bill and a receipt draw alike. The server's copies are in
 * `bill-html.service.ts` and `receipt-html.service.ts`, which print the PDF.
 */
export function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** `34 y · Female`, as the report prints it. */
export function ageAndSex(patient: { age: string; gender: string }): string {
  return `${patient.age} · ${patient.gender.charAt(0)}${patient.gender.slice(1).toLowerCase()}`;
}

/** The template's note and its disclaimer, where the laboratory wrote them. */
export function SheetNote({ body }: { body: DocumentChrome["body"] }) {
  return (
    <>
      {body.note === null ? null : <p className="bill-note">{body.note}</p>}
      {body.disclaimer === null ? null : (
        <p className="bill-note bill-disclaimer">{body.disclaimer}</p>
      )}
    </>
  );
}

/**
 * A document's number as Code 128-B, from the one encoder in this project.
 *
 * One rectangle per bar, so a device can snap each to its own pixel grid —
 * which is what stops thin bars vanishing at low print resolution. A number
 * subset B cannot encode draws nothing rather than a wrong barcode: the number
 * is always printed beside it.
 */
export function Barcode({ value, label }: { value: string; label: string }) {
  let modules: number;
  let bars: { offset: number; width: number }[];

  try {
    modules = code128bModuleCount(value);
    bars = code128bBars(value);
  } catch {
    return null;
  }

  return (
    <svg
      className="bill-barcode"
      viewBox={`0 0 ${String(modules)} 100`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      role="img"
      aria-label={label}
    >
      {/* An explicit white ground: the quiet zones have to be white on
          paper, and a transparent SVG over a tinted element is not. */}
      <rect x={0} y={0} width={modules} height={100} fill="#ffffff" />
      {bars.map((bar) => (
        <rect key={bar.offset} x={bar.offset} y={0} width={bar.width} height={100} fill="#000000" />
      ))}
    </svg>
  );
}
