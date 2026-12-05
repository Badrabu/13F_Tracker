// Multi-quarter Name Check series, built only from retained filing rows already on the page.
// Charts read oldest → newest. Missing inputs stay null; nothing is filled in.

export type NameQuarterPoint = { period: string; shares: number; value: number };
export type NameHolderSeries = {
  investorId: string;
  compared: boolean;
  shares: number;
  previousShares: number;
  value: number;
  previousValue: number;
  flow: number | null;
  history: NameQuarterPoint[];
};

export type BuyerSellerCounts = { period: string; previous?: string; new: number; added: number; trimmed: number; exited: number; netFunds: number; flow: number };

const finite = (n: number) => (Number.isFinite(n) ? n : 0);

/** Periods that appear on any holder, oldest first. */
export function historyPeriods(rows: { history: NameQuarterPoint[] }[]): string[] {
  return [...new Set(rows.flatMap((r) => r.history.map((h) => h.period)))].sort();
}

export function holdersByQuarter(rows: NameHolderSeries[]): { period: string; holders: number }[] {
  return historyPeriods(rows).map((period) => ({
    period,
    holders: rows.filter((r) => (r.history.find((h) => h.period === period)?.shares || 0) > 0).length,
  }));
}

export function aggregateSharesByQuarter(rows: NameHolderSeries[]): { period: string; shares: number }[] {
  return historyPeriods(rows).map((period) => ({
    period,
    shares: rows.reduce((n, r) => n + finite(r.history.find((h) => h.period === period)?.shares || 0), 0),
  }));
}

export function buyerSellerByQuarter(rows: NameHolderSeries[]): BuyerSellerCounts[] {
  const periods = historyPeriods(rows);
  const out: BuyerSellerCounts[] = [];
  for (let i = 1; i < periods.length; i++) {
    const period = periods[i]!, previous = periods[i - 1]!;
    const counts = { period, previous, new: 0, added: 0, trimmed: 0, exited: 0, netFunds: 0, flow: 0 };
    for (const r of rows) {
      const a = r.history.find((h) => h.period === previous);
      const b = r.history.find((h) => h.period === period);
      if (!a || !b) continue;
      const before = a.shares, after = b.shares;
      if (before === after) continue;
      if (!before && after) counts.new++;
      else if (before && !after) counts.exited++;
      else if (after > before) counts.added++;
      else counts.trimmed++;
      if (r.flow != null && r.history[r.history.length - 1]?.period === period) counts.flow += r.flow;
    }
    counts.netFunds = counts.new + counts.added - counts.trimmed - counts.exited;
    out.push(counts);
  }
  return out;
}

/** Share of reported value held by the top 1 / 5 / 10 holders this quarter. Among funds in view only. */
export function holderConcentration(values: number[]): { top1: number; top5: number; top10: number; holders: number } {
  const sorted = values.filter((v) => v > 0).sort((a, b) => b - a);
  const total = sorted.reduce((n, v) => n + v, 0);
  const take = (k: number) => (total ? (sorted.slice(0, k).reduce((n, v) => n + v, 0) / total) * 100 : 0);
  return { top1: take(1), top5: take(Math.min(5, sorted.length)), top10: take(Math.min(10, sorted.length)), holders: sorted.length };
}

export type NameKpis = {
  holders: number;
  holdersBefore: number;
  holdersChange: number | null;
  totalValue: number;
  netFlow: number | null;
  shares: number;
  sharesChange: number | null;
};

export function nameKpis(rows: NameHolderSeries[]): NameKpis {
  const holders = rows.filter((r) => r.shares > 0).length;
  const holdersBefore = rows.filter((r) => r.previousShares > 0).length;
  const totalValue = rows.reduce((n, r) => n + finite(r.value), 0);
  const compared = rows.filter((r) => r.compared);
  const netFlow = compared.length && compared.every((r) => r.flow != null) ? compared.reduce((n, r) => n + (r.flow || 0), 0) : null;
  const shares = rows.reduce((n, r) => n + finite(r.shares), 0);
  const sharesBefore = rows.reduce((n, r) => n + finite(r.previousShares), 0);
  return {
    holders, holdersBefore,
    holdersChange: holdersBefore ? ((holders - holdersBefore) / holdersBefore) * 100 : null,
    totalValue, netFlow, shares,
    sharesChange: sharesBefore ? ((shares - sharesBefore) / sharesBefore) * 100 : null,
  };
}
