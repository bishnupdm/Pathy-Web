import type { CSSProperties } from "react";

/**
 * The confetti on a new laboratory's welcome — docs/DESIGN.md §25.
 *
 * It falls once, when the card arrives, and stays where it lands. Decoration
 * only, so it says nothing to a screen reader. It is thickest at the right and
 * thins out towards the greeting, which it never covers.
 */

const WIDTH = 640;
const HEIGHT = 300;
/** Written out in full: Tailwind drops a token it cannot find by name. */
const COLOURS = [
  "var(--color-confetti-gold)",
  "var(--color-confetti-coral)",
  "var(--color-confetti-sky)",
  "var(--color-confetti-mint)",
  "var(--color-confetti-paper)",
];
/** Curled paper: two bends of a streamer. */
const RIBBON = "M-11 4c3-10 8-10 10-3s7 7 11-4";

interface Piece {
  x: number;
  y: number;
  turn: number;
  size: number;
  shape: "strip" | "dot" | "ribbon";
  colour: string;
  delay: number;
}

/** The same scatter every time, so the server and the browser draw one picture. */
function scatter(count: number): Piece[] {
  let seed = 11;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pieces: Piece[] = [];

  while (pieces.length < count) {
    const x = Math.round(next() * WIDTH);
    const y = Math.round(next() * HEIGHT);
    const kind = next();
    const piece: Piece = {
      x,
      y,
      turn: Math.round(next() * 360),
      size: Math.round(85 + next() * 50) / 100,
      shape: kind < 0.6 ? "strip" : kind < 0.8 ? "dot" : "ribbon",
      colour: COLOURS[pieces.length % COLOURS.length] ?? "",
      delay: Math.round(next() * 600),
    };
    const wanted = next() < (x / WIDTH) ** 1.8;
    const crowded = pieces.some((other) => Math.hypot(other.x - x, other.y - y) < 25);
    if (wanted && !crowded) pieces.push(piece);
  }
  return pieces;
}

const PIECES = scatter(84);

export function Confetti({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
      preserveAspectRatio="xMaxYMin slice"
      className={className}
    >
      {PIECES.map(({ x, y, turn, size, shape, colour, delay }) => (
        <g
          key={`${String(x)}-${String(y)}`}
          className="confetti-piece"
          style={{ "--confetti-delay": `${String(delay)}ms` } as CSSProperties}
        >
          <g
            transform={`translate(${String(x)} ${String(y)}) rotate(${String(turn)}) scale(${String(size)})`}
          >
            {shape === "strip" ? (
              <rect x="-6" y="-3" width="12" height="6" rx="1" fill={colour} />
            ) : shape === "dot" ? (
              <circle r="3.5" fill={colour} />
            ) : (
              <path d={RIBBON} fill="none" stroke={colour} strokeWidth="3" strokeLinecap="round" />
            )}
          </g>
        </g>
      ))}
    </svg>
  );
}
