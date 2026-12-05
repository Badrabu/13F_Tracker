// Holdings delta: per-CUSIP share-book changes between two quarter-end 13F books, with an estimated trading flow.
// Trading flow is not price movement. A position whose share count did not change has flow 0 even when its reported
// value moved. Flow uses the 13F's own implied price (reported value / shares), never a market-price feed.
//   New position: +value_t     Full exit: -value_{t-1}     Unchanged shares: 0
//   Continuing:   (shares_t - shares_{t-1}) x (value_t / shares_t)
// Option rows are not in the share book, so they never appear here. Values are dollars (already scaled).

export type DeltaKind = "New position" | "Full exit" | "Addition" | "Reduction" | "Unchanged";
export type DeltaRow = {
  cusip: string; company: string; securityClass: string;
  sharesBefore: number; sharesAfter: number; valueBefore: number; valueAfter: number;
  impliedPriceBefore: number | null; impliedPriceAfter: number | null;
  /** Estimated trading flow in dollars at the 13F implied price. */
  flow: number;
  /** Reported value change. Includes price movement. */
  valueChange: number;
  kind: DeltaKind;
  reviewReasons?: string[];
};
/** flow is net; buys and sells are gross magnitudes (both >= 0). */
export type DeltaTotals = {
  flow: number; buys: number; sells: number; valueBefore: number; valueAfter: number; valueChange: number;
  positionsBefore: number; positionsAfter: number;
};
export type DeltaPair = {
  period: string; previousPeriod: string; filed: string; previousFiled: string; url: string; previousUrl: string;
  /** Set when the comparison is refused (same rule as The Moves); rows are then empty. */
  skipped?: string;
  totals: DeltaTotals;
  rows: DeltaRow[];
};
export type DeltaFile = { version: number; id: string; cik: string; name: string; fingerprint: string; builtAt: string; error?: string; pairs: DeltaPair[] };
export type DeltaHolding = { name: string; class: string; shares: number; value: number };

export const DELTA_VERSION = 1;
export const FLOW_RULE =
  "Estimated trading flow uses the 13F's implied price (reported value ÷ shares): a new position counts its full value, a full exit counts minus its prior value, and a continuing position counts the share change × this quarter's implied price. Unchanged share counts are 0, even if the value moved. It is not a trade record and excludes options.";

export const impliedPrice = (value: number, shares: number) => (shares > 0 ? value / shares : null);

export function tradingFlow(sharesBefore: number, sharesAfter: number, valueBefore: number, valueAfter: number): number {
  if (sharesAfter === sharesBefore) return 0;
  if (!sharesBefore) return valueAfter;
  if (!sharesAfter) return -valueBefore;
  return (sharesAfter - sharesBefore) * (valueAfter / sharesAfter);
}

export function deltaKind(sharesBefore: number, sharesAfter: number): DeltaKind {
  if (sharesAfter === sharesBefore) return "Unchanged";
  if (!sharesBefore) return "New position";
  if (!sharesAfter) return "Full exit";
  return sharesAfter > sharesBefore ? "Addition" : "Reduction";
}

/** Every share-book CUSIP in either quarter, including unchanged holdings (flow 0). */
export function holdingsDelta(
  current: Map<string, DeltaHolding>, previous: Map<string, DeltaHolding>,
  clean: (name: string, cusip?: string, securityClass?: string) => string = (n) => n, review?: (cusip: string) => string[],
): DeltaRow[] {
  const rows: DeltaRow[] = [];
  for (const cusip of new Set([...current.keys(), ...previous.keys()])) {
    const now = current.get(cusip), before = previous.get(cusip);
    const sharesBefore = before?.shares || 0, sharesAfter = now?.shares || 0;
    const valueBefore = before?.value || 0, valueAfter = now?.value || 0;
    const security = (now || before)!;
    const row: DeltaRow = {
      cusip, company: clean(security.name, cusip, security.class), securityClass: security.class,
      sharesBefore, sharesAfter, valueBefore, valueAfter,
      impliedPriceBefore: impliedPrice(valueBefore, sharesBefore), impliedPriceAfter: impliedPrice(valueAfter, sharesAfter),
      flow: tradingFlow(sharesBefore, sharesAfter, valueBefore, valueAfter),
      valueChange: valueAfter - valueBefore,
      kind: deltaKind(sharesBefore, sharesAfter),
    };
    const reasons = sharesBefore !== sharesAfter ? review?.(cusip) : undefined;
    if (reasons?.length) row.reviewReasons = reasons;
    rows.push(row);
  }
  return rows.sort((a, z) => Math.abs(z.flow) - Math.abs(a.flow) || z.valueAfter - a.valueAfter);
}

export function deltaTotals(rows: DeltaRow[]): DeltaTotals {
  const t: DeltaTotals = { flow: 0, buys: 0, sells: 0, valueBefore: 0, valueAfter: 0, valueChange: 0, positionsBefore: 0, positionsAfter: 0 };
  for (const r of rows) {
    t.flow += r.flow;
    if (r.flow > 0) t.buys += r.flow; else t.sells -= r.flow;
    t.valueBefore += r.valueBefore; t.valueAfter += r.valueAfter; t.valueChange += r.valueChange;
    if (r.sharesBefore > 0) t.positionsBefore++;
    if (r.sharesAfter > 0) t.positionsAfter++;
  }
  return t;
}
