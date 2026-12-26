/** Where a money axis ends and is marked. For drawing only, never for a total. */
export function niceScale(largest: number, steps = 4): { top: number; ticks: number[] } {
  if (largest <= 0) return { top: 1, ticks: [0] };
  const rough = largest / steps;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = power * ([1, 2, 2.5, 5, 10].find((nice) => nice * power >= rough) ?? 10);
  const count = Math.ceil(largest / step);
  return { top: step * count, ticks: Array.from({ length: count + 1 }, (_, i) => i * step) };
}

const short = (value: number): string => String(Math.round(value * 100) / 100);

/** `₹2.5L`: an axis label, in the units people here say aloud. */
export function shortRupees(value: number): string {
  if (value >= 10_000_000) return `₹${short(value / 10_000_000)}Cr`;
  if (value >= 100_000) return `₹${short(value / 100_000)}L`;
  if (value >= 1_000) return `₹${short(value / 1_000)}K`;
  return `₹${short(value)}`;
}
