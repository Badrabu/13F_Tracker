// My Desk home from the precomputed rotation bundles. The Floor page stays a separate baked file.
import { homeCards, homeDesk, homeSentence, homeTitle, type HomeFund, type HomeMove, type HomeName, type SectorDetail, type ValueNote } from "./home";
import { aggregateRotation, historyColumn, type ConstituentRow, type FilerInput } from "./rotation";

export type DeskConstituent = { investorId: string; rows: ConstituentRow[] };

function metrics(input: FilerInput) {
  const s = input.summary;
  if (!s) return undefined;
  let buys = 0, sells = 0, positions = 0;
  for (const a of Object.values(s.sectors)) {
    buys += a.buys;
    sells += a.sells;
    positions += a.positions;
  }
  const average = (s.valueBefore + s.valueAfter) / 2;
  return { buys, sells, positions, net: s.flow, traded: buys + sells, turnover: average ? (0.5 * (buys + sells)) / average : 0 };
}

/** Home for the funds this viewer follows. Floor totals are not used here. */
export function assembleDeskHome(args: {
  period: string;
  ids: string[];
  names: Record<string, string>;
  sectorNames: Record<string, string>;
  current: FilerInput[];
  previous?: FilerInput[];
  books?: { period: string; inputs: FilerInput[] }[];
  constituents?: DeskConstituent[];
  notes?: ValueNote[];
}) {
  const idSet = new Set(args.ids);
  const current = args.current.filter((f) => idSet.has(f.investorId));
  const managerOf = (id: string, entity: string) => {
    const manager = args.names[id];
    return manager && manager !== entity ? manager : undefined;
  };
  const compared = current.filter((f) => f.summary);
  if (!compared.length) {
    return {
      scope: "desk" as const,
      period: args.period,
      previousPeriod: "",
      fundCount: args.ids.length,
      title: "My Desk",
      sentence: args.ids.length ? "None of the funds you follow have a comparison for this quarter yet." : "Follow a fund to see its filings on My Desk.",
      cards: [],
      desk: undefined,
      notes: [],
    };
  }
  const period = compared[0]?.summary?.period || args.period;
  const previousPeriod = compared[0]?.summary?.previousPeriod || args.previous?.find((f) => f.summary)?.summary?.previousPeriod || "";
  const rot = aggregateRotation("desk", period, previousPeriod ? [period, previousPeriod] : [period], current, args.sectorNames);
  const previousBySector = new Map<string, number>();
  const prior = historyColumn(previousPeriod, (args.previous || []).filter((f) => idSet.has(f.investorId)));
  if (prior) for (const [id, flow] of Object.entries(prior.sectors)) previousBySector.set(id, flow);
  const byFund = new Map<string, SectorDetail["byFund"]>();
  for (const f of compared) {
    for (const [sector, a] of Object.entries(f.summary!.sectors)) {
      if (!a.flow && !a.valueBefore && !a.valueAfter) continue;
      const list = byFund.get(sector) || [];
      list.push({ id: f.investorId, name: f.name || managerOf(f.investorId, f.investorId) || f.investorId, flow: a.flow, valueBefore: a.valueBefore, valueAfter: a.valueAfter });
      byFund.set(sector, list);
    }
  }
  const sectorsDetail: SectorDetail[] = rot.sectors.map((s) => ({
    id: s.id, name: s.name, flow: s.flow, funds: s.fundsBuying + s.fundsSelling,
    opened: s.opened, added: s.added, trimmed: s.trimmed, exited: s.exited,
    previous: previousBySector.get(s.id),
    byFund: byFund.get(s.id) || [],
  }));
  const names = new Map<string, HomeName>();
  const moveByCusip = new Map<string, HomeMove>();
  const seen = new Set<string>();
  for (const list of args.constituents || []) {
    if (!idSet.has(list.investorId)) continue;
    for (const row of list.rows) {
      const key = `${list.investorId}|${row.cusip}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const n = names.get(row.cusip) || { cusip: row.cusip, company: row.company, flow: 0, added: 0, opened: 0, cut: 0, exited: 0 };
      n.flow += row.flow;
      if (row.kind === "New position") n.opened++;
      else if (row.kind === "Addition") n.added++;
      else if (row.kind === "Reduction") n.cut++;
      else if (row.kind === "Full exit") n.exited++;
      names.set(row.cusip, n);
      const m = moveByCusip.get(row.cusip) || { cusip: row.cusip, company: row.company, flow: 0, up: 0, down: 0 };
      m.flow += row.flow;
      if (row.flow > 0) m.up++;
      else if (row.flow < 0) m.down++;
      moveByCusip.set(row.cusip, m);
    }
  }
  const fundRows = compared.flatMap((f) => {
    const m = metrics(f);
    const priorInput = (args.previous || []).find((p) => p.investorId === f.investorId);
    const priorMetrics = priorInput ? metrics(priorInput) : undefined;
    return m ? [{
      id: f.investorId,
      name: f.name || f.investorId,
      manager: managerOf(f.investorId, f.name || f.investorId),
      turnover: m.turnover,
      priorTurnover: priorMetrics?.turnover,
      net: m.net,
      traded: m.traded,
      positions: m.positions,
      suspect: false,
    }] : [];
  });
  const bookByPeriod = new Map<string, number>();
  for (const book of args.books || []) {
    let value = 0;
    for (const f of book.inputs) if (idSet.has(f.investorId) && f.summary) value += f.summary.valueAfter;
    if (value) bookByPeriod.set(book.period, value);
  }
  const books = [...bookByPeriod.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([p, value]) => ({ period: p, value }));
  const input = {
    period,
    previousPeriod,
    fundCount: compared.length,
    sectors: rot.sectors.map((s) => ({ id: s.id, name: s.name, flow: s.flow, funds: s.fundsBuying + s.fundsSelling })),
    names: [...names.values()],
    funds: fundRows.map((f): HomeFund => ({ id: f.id, name: f.name, turnover: f.turnover, traded: f.traded, positions: f.positions })),
  };
  const notes = (args.notes || []).filter((n) => idSet.has(n.id));
  return {
    scope: "desk" as const,
    period: input.period,
    previousPeriod: input.previousPeriod,
    fundCount: input.fundCount,
    title: homeTitle(input.period),
    sentence: homeSentence(input),
    cards: homeCards(input),
    desk: homeDesk({
      ...input,
      sectorsDetail,
      books,
      boughtTotal: rot.totals.buys,
      soldTotal: rot.totals.sells,
      moves: [...moveByCusip.values()],
      fundRows,
      notes,
    }),
    notes,
  };
}
