const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** 1300 -> "₹1,300" */
export function formatInr(rupees: number): string {
  return inr.format(rupees);
}

/** 0.6 -> "0.60" */
export function formatConfidence(value: number): string {
  return value.toFixed(2);
}

export interface Ratio {
  numerator: number;
  denominator: number;
}

/** The ratio as a number, or null when the denominator is zero. */
export function ratioValue(ratio: Ratio): number | null {
  return ratio.denominator === 0 ? null : ratio.numerator / ratio.denominator;
}

/** 0.125 -> "12.5%", 0.5 -> "50%", 1/3 -> "33.3%" */
export function formatPercent(value: number): string {
  const tenths = Math.round(value * 1000) / 10;
  return `${Number.isInteger(tenths) ? tenths.toFixed(0) : tenths.toFixed(1)}%`;
}

/** Parts for display: { fraction: "4/8", percent: "50%" }, or null for N/A. */
export function describeRatio(ratio: Ratio): { fraction: string; percent: string } | null {
  const value = ratioValue(ratio);
  if (value === null) return null;
  return { fraction: `${ratio.numerator}/${ratio.denominator}`, percent: formatPercent(value) };
}

/** "4/8 (50%)", or "N/A" when the denominator is zero. */
export function formatRatio(ratio: Ratio): string {
  const parts = describeRatio(ratio);
  return parts ? `${parts.fraction} (${parts.percent})` : "N/A";
}
