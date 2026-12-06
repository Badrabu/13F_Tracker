// A filing whose median implied price is below $1 looks like values were reported in thousands.
// This flags the filing. It does not change the stored numbers.

export type PricedRow = { shares: number; value: number };

export function medianImpliedPrice(rows: PricedRow[]): number | null {
  const prices = rows.filter((r) => r.shares > 0 && Number.isFinite(r.value) && r.value >= 0).map((r) => r.value / r.shares).sort((a, b) => a - b);
  if (!prices.length) return null;
  const mid = Math.floor(prices.length / 2);
  return prices.length % 2 ? prices[mid]! : (prices[mid - 1]! + prices[mid]!) / 2;
}

/** True when the median implied 13F price is under one dollar. */
export function looksLikeThousands(rows: PricedRow[]): boolean {
  const median = medianImpliedPrice(rows);
  return median != null && median < 1;
}
