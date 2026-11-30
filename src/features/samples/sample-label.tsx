import { code128bBars, code128bModuleCount } from "@/lib/barcode";
import { formatDate } from "@/lib/format";
import { patientName } from "@/features/patients/types";
import type { Sample } from "./types";

/**
 * The A4 label sheet this prints onto.
 *
 * Defaults to the 3 × 7 grid of 63.5 × 38.1 mm labels — Avery L7160 / J8160
 * and every generic equivalent. Changing stock is these numbers and nothing
 * else; the layout is driven entirely from them.
 *
 * A4 is 210 × 297 mm, and the margins below are the manufacturer's, not a
 * design choice: a printer that shifts the page by a millimetre puts a
 * barcode across a label edge, so nothing here is "roughly" positioned.
 */
export const SHEET = {
  columns: 3,
  rows: 7,
  labelWidthMm: 63.5,
  labelHeightMm: 38.1,
  marginTopMm: 15.1,
  marginLeftMm: 7.2,
  horizontalGapMm: 2.5,
  verticalGapMm: 0,
} as const;

export const LABELS_PER_SHEET = SHEET.columns * SHEET.rows;

/**
 * Barcode height as a fraction of the label. The rest is text.
 *
 * Roughly a third: tall enough that a scanner tolerates being held at an
 * angle, short enough to leave room for the four lines a technician reads
 * when the scanner is not to hand.
 */
const BARCODE_HEIGHT_MM = 11;

/**
 * Printed width of one barcode module.
 *
 * 0.25mm is a hair over the 0.19mm minimum most scanners quote, and it is
 * what keeps `S-2026-000001` inside a 63.5mm label with its quiet zones
 * intact. Going narrower to fit a longer code is the wrong trade — widen
 * the label instead.
 */
const MODULE_WIDTH_MM = 0.25;

/**
 * Every line on a label is one line.
 *
 * A label is die-cut: text that wraps does not push the label taller, it
 * runs off the bottom edge and prints onto the backing sheet. Truncation is
 * the lesser failure — a clipped name is still a name.
 */
const LINE = {
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
  lineHeight: 1.15,
} as const;

/**
 * A Code 128-B barcode as an SVG.
 *
 * Drawn as one rectangle per bar rather than a single path. A printer
 * rounds each shape to its own device pixel grid, and rounding bars
 * independently keeps the *edges* crisp — flattening them into one path
 * lets a thin bar round away entirely at low resolution, which is the
 * classic reason a label reads on screen and not on paper.
 *
 * `shapeRendering="crispEdges"` stops the browser antialiasing bar edges
 * into grey, which a scanner reads as neither bar nor space.
 */
export function Barcode({
  value,
  heightMm = BARCODE_HEIGHT_MM,
}: {
  value: string;
  heightMm?: number;
}) {
  const modules = code128bModuleCount(value);
  const widthMm = modules * MODULE_WIDTH_MM;

  return (
    <svg
      width={`${String(widthMm)}mm`}
      height={`${String(heightMm)}mm`}
      viewBox={`0 0 ${String(modules)} 100`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      role="img"
      aria-label={`Barcode ${value}`}
    >
      {/* An explicit white ground: the quiet zones have to be white on
          paper, and a transparent SVG over a tinted element is not. */}
      <rect x={0} y={0} width={modules} height={100} fill="#ffffff" />
      {code128bBars(value).map((bar) => (
        <rect key={bar.offset} x={bar.offset} y={0} width={bar.width} height={100} fill="#000000" />
      ))}
    </svg>
  );
}

/**
 * One sample label.
 *
 * What is on it is what a technician needs while holding the tube and
 * looking at a rack, in the order they need it: the barcode to scan, the
 * patient to confirm they have the right person, the specimen and container
 * to confirm the right tube, and the order to trace it back.
 *
 * Everything is black on white. A label goes through a thermal or laser
 * printer and comes out on a tube that lives in a fridge — colour survives
 * none of that, and the design system's tokens are screen colours
 * (docs/DESIGN.md §6).
 */
export function SampleLabel({ sample }: { sample: Sample }) {
  const patient = sample.order?.patient;

  return (
    <div
      className="flex flex-col justify-between overflow-hidden bg-white text-black"
      style={{
        width: `${String(SHEET.labelWidthMm)}mm`,
        height: `${String(SHEET.labelHeightMm)}mm`,
        padding: "2mm 3mm",
        // `border-box`, so the padding above sits inside the label's
        // physical size rather than pushing it over the die-cut edge.
        boxSizing: "border-box",
      }}
    >
      <div className="flex items-start justify-between gap-2" style={LINE}>
        <span className="font-mono" style={{ fontSize: "7.5pt", fontWeight: 700 }}>
          {patient ? patient.patientCode : "—"}
        </span>
        {/* Only the exception is marked. A flag on every label would make
            the urgent ones invisible — the same rule the order list uses. */}
        {sample.order?.priority && sample.order.priority !== "ROUTINE" ? (
          <span
            style={{
              fontSize: "7pt",
              fontWeight: 700,
              border: "1px solid #000",
              padding: "0 1mm",
            }}
          >
            {sample.order.priority}
          </span>
        ) : null}
      </div>

      <div style={{ ...LINE, fontSize: "9pt", fontWeight: 700 }}>
        {patient ? patientName(patient) : "Unknown patient"}
      </div>

      <div style={{ ...LINE, fontSize: "7pt" }}>
        {sample.sampleType?.name ?? "Specimen"}
        {sample.container ? ` · ${sample.container.name}` : ""}
      </div>

      <Barcode value={sample.barcode} />

      {/* The human-readable code sits directly under its bars, which is
          where a technician checking a scan expects to find it. The order
          and date go on their own line — crowding them onto one row wraps
          at label width, and wrapped text on a die-cut label overflows the
          bottom edge. */}
      <div className="font-mono" style={{ ...LINE, fontSize: "7.5pt", fontWeight: 700 }}>
        {sample.barcode}
      </div>

      <div style={{ ...LINE, fontSize: "6.5pt" }}>
        {sample.order?.orderNumber ?? ""} · {formatDate(sample.createdAt)}
      </div>
    </div>
  );
}
