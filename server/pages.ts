// v1.12 Dossier (one 13F filer) and Name Check (one CUSIP). Read-only views over the holdings already stored
// for research: same loader, same retained quarters, same period selection. No SEC requests, no new storage.
import type { DossierData, NameCheckData, NameCheckRow, NameSector } from "@shared/schema";
import { tradingFlow } from "@shared/delta";
import { changeRows, concentration, sectorMix, turnover, type DossierPairSummary } from "@shared/dossier-metrics";
import { classify, sectorName } from "@shared/sectors";
import { loadSets, prepareBooks, selectPeriod, type Prepared } from "./research";
import { labelIssuer } from "./issuers";
import { deltaFor } from "./delta";
import { sectors } from "./sectors";
import { looksLikeThousands } from "@shared/valueScale";

type Opts = { period?: string; active?: string[]; custom?: { id: string; cik: string }[] };
const cache = new Map<string, { at: number; prepared: Prepared[] }>();
/** Built books per viewer, kept briefly so a Dossier then a Name Check doesn't re-read every filing. */
export function booksFor(visitor: string | undefined, dataDir: string, opts: Opts): Prepared[] {
  const key = `${visitor}|${dataDir}|${JSON.stringify(opts.custom || [])}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 15000) return hit.prepared;
  const prepared = prepareBooks(loadSets(visitor, dataDir, opts).sets);
  if (cache.size > 50) cache.clear();
  cache.set(key, { at: Date.now(), prepared });
  return prepared;
}
export const clearPageCache = () => cache.clear();
const cikOf = (x: Prepared) => String(Number(x.s.cik) || x.s.cik);
/** The books to show for one filer: the selected comparison if it has it, otherwise its latest two quarters. */
function pick(x: Prepared, selected: string) {
  if (!x.books) return undefined;
  const i = x.periods!.indexOf(selected);
  const compared = i >= 0 && i < x.books.length - 1;
  const at = compared ? i : 0;
  return { compared, current: x.books[at], previous: x.books[at + 1] as (typeof x.books)[number] | undefined, idx: at };
}
const weight = (v: number, total: number) => (total ? (v / total) * 100 : 0);

export function dossier(visitor: string | undefined, id: string, dataDir = "data", opts: Opts = {}): DossierData | undefined {
  const prepared = booksFor(visitor, dataDir, opts);
  const x = prepared.find((p) => p.s.id === id);
  if (!x) return undefined;
  const { selected } = selectPeriod(prepared, opts.period, opts.active);
  const base = { id, name: x.s.name, cik: cikOf(x), period: selected, filings: x.sourceRows };
  const b = pick(x, selected);
  if (!b) return { ...base, compared: false, error: x.error, top: [], quarters: [], positions: 0, totalValue: 0 };
  const { current, previous } = b;
  const holdings = [...current.holdings.values()];
  const top = [...holdings].sort((a, z) => z.value - a.value).slice(0, 10).map((h) => {
    const before = previous?.holdings.get(h.cusip);
    return {
      cusip: h.cusip, company: labelIssuer(h.name, h.cusip, h.class, dataDir), securityClass: h.class, shares: h.shares, value: h.value,
      weight: weight(h.value, current.total), rank: current.rank.get(h.cusip) || 0,
      previousShares: before?.shares || 0, previousWeight: previous ? weight(before?.value || 0, previous.total) : 0,
      previousRank: previous?.rank.get(h.cusip),
    };
  });
  const conc = concentration(holdings);
  const ctx = sectors(dataDir);
  const delta = deltaFor(x, dataDir);
  const history: DossierPairSummary[] = delta.pairs.map((p) => ({
    period: p.period, previousPeriod: p.previousPeriod, filed: p.filed, url: p.url,
    buys: p.totals.buys, sells: p.totals.sells, flow: p.totals.flow, valueChange: p.totals.valueChange, skipped: p.skipped,
  }));
  const pair = delta.pairs.find((p) => p.period === current.period);
  const out: DossierData = {
    ...base, compared: b.compared, shownPeriod: current.period, previousPeriod: previous?.period,
    filed: current.base.filed, url: current.base.url, positions: current.holdings.size, totalValue: current.total, top,
    quarters: x.books!.map((q) => ({ period: q.period, filed: q.base.filed, url: q.base.url, positions: q.holdings.size, totalValue: q.total, optionLines: q.optionLines, amended: q.docs.length > 1 })),
    concentration: conc, history,
    valueNote: looksLikeThousands(holdings.map((h) => ({ shares: h.shares, value: h.value }))),
    positionsBefore: previous?.holdings.size, valueBefore: previous?.total,
    book: holdings.map((h) => ({ cusip: h.cusip, company: labelIssuer(h.name, h.cusip, h.class, dataDir), weight: weight(h.value, current.total) })),
  };
  // A skipped pair (Ackman Q2 vs Q1) keeps the reason and does not invent turnover or a buys/sells chart.
  if (pair?.skipped) {
    out.pair = history.find((h) => h.period === current.period);
    out.error = out.error || pair.skipped;
    return out;
  }
  if (b.compared && pair) {
    const { changed, held } = changeRows(pair.rows, pair.totals.valueBefore, pair.totals.valueAfter);
    const mix = sectorMix(ctx, holdings.map((h) => ({ cusip: h.cusip, name: h.name, class: h.class, value: h.value })), pair.rows);
    out.changes = changed;
    out.held = held;
    out.pair = history.find((h) => h.period === current.period);
    out.turnover = turnover(pair.totals, current.holdings.size);
    out.sectors = mix.sectors;
    out.sectorCoverage = mix.coverage;
  } else if (!b.compared) {
    const mix = sectorMix(ctx, holdings.map((h) => ({ cusip: h.cusip, name: h.name, class: h.class, value: h.value })), []);
    out.sectors = mix.sectors;
    out.sectorCoverage = mix.coverage;
  }
  return out;
}

export const CUSIP_RE = /^[0-9A-Z]{9}$/;
/** Quarter-end shares and reported value for one CUSIP, oldest first. Value is 0 in a quarter the fund didn't hold it. */
export function nameHistory(x: Prepared, cusip: string): NameCheckRow["history"] {
  return [...x.books!].reverse().map((q) => {
    const h = q.holdings.get(cusip);
    return { period: q.period, shares: h?.shares || 0, value: h?.value || 0 };
  });
}
/** Implied-13F-price flow for the shown pair. Null when that filer isn't compared. */
export function namePair(compared: boolean, shares: number, previousShares: number, value: number, previousValue: number): { flow: number | null; valueChange: number | null } {
  return compared
    ? { flow: tradingFlow(previousShares, shares, previousValue, value), valueChange: value - previousValue }
    : { flow: null, valueChange: null };
}
export function nameSector(dataDir: string, cusip: string, company: string, securityClass: string): NameSector {
  const ctx = sectors(dataDir);
  const hit = classify(ctx, { cusip, name: company, securityClass });
  return { id: hit.sector, name: sectorName(ctx.taxonomy, hit.sector), source: hit.source, sic: hit.sic, sicDescription: hit.sicDescription, note: hit.note };
}
export function nameCheck(visitor: string | undefined, cusipRaw: string, dataDir = "data", opts: Opts = {}): NameCheckData {
  const cusip = cusipRaw.toUpperCase();
  const prepared = booksFor(visitor, dataDir, opts);
  const { selected } = selectPeriod(prepared, opts.period, opts.active);
  const rows: NameCheckRow[] = [];
  let company = "", securityClass = "";
  const related = new Map<string, { cusip: string; company: string; securityClass: string; funds: Set<string> }>();
  const issuer = cusip.slice(0, 6);
  for (const x of prepared) {
    const b = pick(x, selected);
    if (!b) continue;
    const { current, previous } = b;
    // Other issues of the same issuer (CUSIP's first six characters), so share classes stay visibly separate.
    for (const q of [current, previous]) for (const h of q?.holdings.values() || []) {
      if (h.cusip !== cusip && h.cusip.slice(0, 6) === issuer) {
        const r = related.get(h.cusip) || { cusip: h.cusip, company: labelIssuer(h.name, h.cusip, h.class, dataDir), securityClass: h.class, funds: new Set<string>() };
        r.funds.add(x.s.id); related.set(h.cusip, r);
      }
    }
    const now = current.holdings.get(cusip), before = previous?.holdings.get(cusip);
    const opt = (q: typeof current | undefined, t: "Call" | "Put") => q?.optionAgg.get(`${cusip}|${t}`);
    const oc = opt(current, "Call"), op = opt(current, "Put"), pc = opt(previous, "Call"), pp = opt(previous, "Put");
    const historyHas = x.books!.some((q) => q.holdings.has(cusip));
    if (!now && !before && !oc && !op && !pc && !pp && !historyHas) continue;
    const src = now || before || x.books!.map((q) => q.holdings.get(cusip)).find(Boolean);
    if (src && !company) { company = labelIssuer(src.name, cusip, src.class, dataDir); securityClass = src.class; }
    if (!src && !company) { const o = oc || op || pc || pp; if (o) company = labelIssuer(o.name, cusip, "", dataDir); }
    rows.push({
      investorId: x.s.id, compared: b.compared, period: current.period, previousPeriod: previous?.period,
      shares: now?.shares || 0, previousShares: before?.shares || 0, value: now?.value || 0, previousValue: before?.value || 0,
      weight: weight(now?.value || 0, current.total), previousWeight: previous ? weight(before?.value || 0, previous.total) : 0,
      rank: current.rank.get(cusip),
      calls: oc?.shares || 0, previousCalls: pc?.shares || 0, puts: op?.shares || 0, previousPuts: pp?.shares || 0,
      callValue: oc?.value || 0, putValue: op?.value || 0,
      history: nameHistory(x, cusip),
      ...namePair(b.compared, now?.shares || 0, before?.shares || 0, now?.value || 0, before?.value || 0),
      filed: current.base.filed, url: current.base.url,
    });
  }
  rows.sort((a, z) => Math.max(z.value, z.previousValue) - Math.max(a.value, a.previousValue));
  return {
    cusip, company, securityClass, period: selected, sector: nameSector(dataDir, cusip, company, securityClass), rows,
    related: [...related.values()].map((r) => ({ cusip: r.cusip, company: r.company, securityClass: r.securityClass, funds: r.funds.size })).sort((a, z) => z.funds - a.funds),
  };
}
