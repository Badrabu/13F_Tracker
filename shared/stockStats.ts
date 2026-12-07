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

export type StockLine = { cusip: string; company: string; investorId: string; shares: number; flow: number; kind: string };

/** One row per fund and CUSIP, including holdings that did not change. Holders are funds with shares > 0. */
export function statsFromLines(lines: StockLine[], ids: Set<string>, inScope: number): StockStat[] {
  const by = new Map<string, StockStat & { who: Set<string> }>();
  for (const line of lines) {
    if (!ids.has(line.investorId)) continue;
    const row = by.get(line.cusip) || {
      cusip: line.cusip, company: line.company, holders: 0, inScope, bought: 0, sold: 0, opened: 0, exited: 0, flow: 0, who: new Set<string>(),
    };
    if (!row.company) row.company = line.company;
    row.flow += line.flow || 0;
    if (line.shares > 0) row.who.add(line.investorId);
    if (line.kind === "New position" || line.kind === "Addition") row.bought++;
    if (line.kind === "Full exit" || line.kind === "Reduction") row.sold++;
    if (line.kind === "New position") row.opened++;
    if (line.kind === "Full exit") row.exited++;
    by.set(line.cusip, row);
  }
  return [...by.values()].map(({ who, ...row }) => ({ ...row, holders: who.size }))
    .sort((a, b) => Math.abs(b.flow) - Math.abs(a.flow) || a.cusip.localeCompare(b.cusip));
}

/** Crowd rank: more funds on the larger side, then larger absolute flow, then CUSIP. */
export function crowdRank(rows: StockStat[]): StockStat[] {
  return [...rows].sort((a, b) => Math.max(b.bought, b.sold) - Math.max(a.bought, a.sold) || Math.abs(b.flow) - Math.abs(a.flow) || a.cusip.localeCompare(b.cusip));
}
