import type { Move } from "./schema";

export type StockStat = {
  cusip: string; company: string; holders: number; inScope: number;
  bought: number; sold: number; opened: number; exited: number; flow: number;
};

/** Unfiltered counts for one scope. Holders come from the name shards (shares > 0), never from these moves:
 *  a move list has no Unchanged rows, so it cannot say who still holds. */
export function stockStats(moves: Move[], holders: Map<string, number>, inScope: number): StockStat[] {
  const by = new Map<string, StockStat>();
  for (const m of moves) {
    const row = by.get(m.cusip) || {
      cusip: m.cusip, company: m.company, holders: holders.get(m.cusip) || 0, inScope,
      bought: 0, sold: 0, opened: 0, exited: 0, flow: 0,
    };
    const flow = m.flow || 0;
    row.flow += flow;
    if (m.kind === "New position" || m.kind === "Addition") row.bought++;
    if (m.kind === "Full exit" || m.kind === "Reduction") row.sold++;
    if (m.kind === "New position") row.opened++;
    if (m.kind === "Full exit") row.exited++;
    if (!row.company) row.company = m.company;
    by.set(m.cusip, row);
  }
  for (const [cusip, n] of holders) {
    if (!by.has(cusip)) by.set(cusip, { cusip, company: "", holders: n, inScope, bought: 0, sold: 0, opened: 0, exited: 0, flow: 0 });
    else by.get(cusip)!.holders = n;
  }
  return [...by.values()].sort((a, b) => Math.abs(b.flow) - Math.abs(a.flow) || a.cusip.localeCompare(b.cusip));
}

/** Crowd rank: more funds on the larger side, then larger absolute flow, then CUSIP. */
export function crowdRank(rows: StockStat[]): StockStat[] {
  return [...rows].sort((a, b) => Math.max(b.bought, b.sold) - Math.max(a.bought, a.sold) || Math.abs(b.flow) - Math.abs(a.flow) || a.cusip.localeCompare(b.cusip));
}
