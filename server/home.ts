// Home summary. Numbers come from the same research, sector and dossier helpers as the other pages.
import fs from "node:fs";
import path from "node:path";
import { loadResearch } from "./research";
import { filerInput, rotation } from "./rotation";
import { booksFor, dossier } from "./pages";
import { sectors } from "./sectors";
import { floorInvestors } from "@shared/follows";
import { homeCards, homeDesk, homeSentence, homeTitle, type HomeFund, type HomeInput, type HomeName, type SectorDetail, type ValueNote } from "@shared/home";
import { looksLikeThousands, medianImpliedPrice } from "@shared/valueScale";
import type { Move } from "@shared/schema";

const floorIds = () => floorInvestors().filter((i) => i.category === "13F").map((i) => i.id);
const floorName = new Map(floorInvestors().map((i) => [i.id, i.name]));
const SKIP = new Set(["issuer-names.json", "sec-tickers.json", "filing-index.json", "meta.json", "ticker-map.json", "commentary.json", "congress.json"]);

function namesFrom(moves: Move[]): HomeName[] {
  const by = new Map<string, HomeName>();
  for (const m of moves) {
    const row = by.get(m.cusip) || { cusip: m.cusip, company: m.company, flow: 0, added: 0, opened: 0, cut: 0, exited: 0 };
    row.flow += m.flow || 0;
    if (m.kind === "New position") row.opened++;
    else if (m.kind === "Addition") row.added++;
    else if (m.kind === "Reduction") row.cut++;
    else if (m.kind === "Full exit") row.exited++;
    by.set(m.cusip, row);
  }
  return [...by.values()];
}

type StoredDoc = { period: string; valueScale?: 1 | 1000; rows?: { shares: number; value: number }[] };
type StoredSet = { id: string; name: string; docs?: StoredDoc[] };

/** Funds whose filings report values that look like thousands. The stored numbers are not changed. */
export function valueNotes(dataDir = "data"): ValueNote[] {
  const notes: ValueNote[] = [];
  if (!fs.existsSync(dataDir)) return notes;
  for (const name of fs.readdirSync(dataDir)) {
    if (!name.endsWith(".json") || SKIP.has(name) || name.startsWith("sector-")) continue;
    const set = JSON.parse(fs.readFileSync(path.join(dataDir, name), "utf8")) as StoredSet;
    if (!set.docs) continue;
    const periods: string[] = [];
    let median = Number.POSITIVE_INFINITY;
    for (const doc of set.docs) {
      const scale = doc.valueScale === 1000 ? 1000 : 1;
      const rows = (doc.rows || []).map((r) => ({ ...r, value: r.value * scale }));
      if (!looksLikeThousands(rows)) continue;
      periods.push(doc.period);
      const m = medianImpliedPrice(rows);
      if (m != null && m < median) median = m;
    }
    if (periods.length) notes.push({ id: set.id, name: set.name, periods: periods.sort(), median });
  }
  return notes.sort((a, b) => a.name.localeCompare(b.name));
}

export function buildHome(period: string | undefined, scope: "desk" | "floor", active?: string[]) {
  const ids = scope === "desk" && active?.length ? active : floorIds();
  const research = loadResearch(undefined, "data", { period, active: ids });
  const rot = rotation(undefined, "data", { period: research.period, scope, ids });
  const moves = research.moves.filter((m) => ids.includes(m.investorId));
  const notes = valueNotes("data").filter((n) => ids.includes(n.id));
  const suspect = new Set(notes.map((n) => n.id));
  const ctx = sectors("data");
  const prepared = booksFor(undefined, "data", {}).filter((x) => ids.includes(x.s.id));
  const byFiler = new Map(prepared.map((x) => [x.s.id, x]));
  const filers = ids.flatMap((id) => {
    const x = byFiler.get(id);
    if (!x) return [];
    const row = filerInput(x, research.period, ctx);
    return row.summary ? [{ id, name: x.s.name, summary: row.summary }] : [];
  });
  const previousBySector = new Map<string, number>();
  const prior = rot.history.find((h) => h.period === research.previousPeriod);
  if (prior) for (const [id, flow] of Object.entries(prior.sectors)) previousBySector.set(id, flow);
  const sectorsDetail: SectorDetail[] = rot.sectors.map((s) => ({
    id: s.id, name: s.name, flow: s.flow, funds: s.fundsBuying + s.fundsSelling,
    opened: s.opened, added: s.added, trimmed: s.trimmed, exited: s.exited,
    previous: previousBySector.get(s.id),
    byFund: filers.flatMap((f) => {
      const part = f.summary.sectors[s.id];
      return part ? [{ id: f.id, name: f.name, flow: part.flow, valueBefore: part.valueBefore, valueAfter: part.valueAfter }] : [];
    }),
  }));
  const bookByPeriod = new Map<string, number>();
  const fundRows = ids.map((id) => {
    const page = dossier(undefined, id, "data", { period: research.period });
    const priorPage = page?.previousPeriod ? dossier(undefined, id, "data", { period: page.previousPeriod }) : undefined;
    for (const q of page?.quarters || []) bookByPeriod.set(q.period, (bookByPeriod.get(q.period) || 0) + q.totalValue);
    return {
      id,
      name: page?.name || id,
      manager: floorName.get(id) && floorName.get(id) !== (page?.name || id) ? floorName.get(id) : undefined,
      turnover: page?.turnover?.oneWay || 0,
      priorTurnover: priorPage?.turnover?.oneWay,
      net: page?.pair?.flow || 0,
      traded: page?.turnover?.flowAbs || 0,
      positions: page?.positions || 0,
      suspect: false,
    };
  });
  const moveByCusip = new Map<string, { cusip: string; company: string; flow: number; up: number; down: number }>();
  for (const m of moves) {
    const row = moveByCusip.get(m.cusip) || { cusip: m.cusip, company: m.company, flow: 0, up: 0, down: 0 };
    row.flow += m.flow || 0;
    if ((m.flow || 0) > 0) row.up++;
    else if ((m.flow || 0) < 0) row.down++;
    moveByCusip.set(m.cusip, row);
  }
  const input: HomeInput = {
    period: research.period,
    previousPeriod: research.previousPeriod,
    fundCount: ids.length,
    sectors: rot.sectors.map((s) => ({ id: s.id, name: s.name, flow: s.flow, funds: s.fundsBuying + s.fundsSelling })),
    names: namesFrom(moves),
    funds: fundRows.map((f): HomeFund => ({ id: f.id, name: f.name, turnover: f.turnover, traded: f.traded, positions: f.positions })),
  };
  const books = [...bookByPeriod.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([p, value]) => ({ period: p, value }));
  return {
    scope,
    period: input.period,
    previousPeriod: input.previousPeriod,
    fundCount: input.fundCount,
    title: homeTitle(input.period),
    sentence: homeSentence(input),
    cards: homeCards(input),
    desk: homeDesk({ ...input, sectorsDetail, books, boughtTotal: rot.totals.buys, soldTotal: rot.totals.sells, moves: [...moveByCusip.values()], fundRows, notes }),
    filingCheck: research.filingCheck,
    observedAt: research.observedAt,
    notes,
  };
}
