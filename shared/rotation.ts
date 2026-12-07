// Sector map (T3): estimated trading flow by SIC-derived sector among the funds in view (My Desk or The Floor).
// Pure: the Node server and the Cloudflare Worker both aggregate per-filer summaries with these functions.
// Flow comes from the holdings delta (shared/delta.ts); sectors from shared/sectors.ts. Unclassified is a bucket.
import { pct1 } from "./charts";
import type { DeltaKind, DeltaPair } from "./delta";
import { floorInvestors } from "./follows";
import { classify, sectorCoverage, LOW_COVERAGE, UNCLASSIFIED, FUNDS, type SectorContext } from "./sectors";

export type RotationInvestor = { id: string; category: string; removed?: boolean; paused?: boolean; muted?: boolean };
/** My Desk: followed 13F filers that are not paused or muted. The Floor: the starter 13F set, nothing else. */
export function rotationIds(scope: "desk" | "floor", investors: RotationInvestor[], fundId?: string): string[] {
  const ids = scope === "floor"
    ? floorInvestors().filter((i) => i.category === "13F").map((i) => i.id)
    : investors.filter((i) => i.category === "13F" && !i.removed && !i.paused && !i.muted).map((i) => i.id);
  return fundId ? ids.filter((id) => id === fundId) : ids;
}

export const ROTATION_CONSTITUENTS = 100;
export const coverageLine = (percent: number) => `${pct1(percent)} of share-book value is classified; the rest is Unclassified.`;
export const coverageBoth = (after: number, before: number) =>
  `${pct1(after)} of this quarter's value is classified; ${pct1(before)} of last quarter's value is classified. The rest is Unclassified.`;
/** Flow split from DeltaKind. Net = opened + added + exited + trimmed, in integer dollars. */
export type FlowParts = { opened: number; exited: number; added: number; trimmed: number };
export type SectorAgg = FlowParts & { flow: number; buys: number; sells: number; valueBefore: number; valueAfter: number; valueChange: number; positions: number };
export type ConstituentRow = { cusip: string; company: string; securityClass: string; flow: number; valueChange: number; sharesBefore: number; sharesAfter: number; kind: DeltaKind };
/** One filer's quarter pair, summarized by sector. rows: changed positions per sector (unchanged ones only count in values). */
export type PairSummary = {
  period: string; previousPeriod: string; filed: string; url: string;
  flow: number; valueBefore: number; valueAfter: number;   classifiedAfter: number;
  classifiedBefore: number;
  sectors: Record<string, SectorAgg>;
  rows: Record<string, ConstituentRow[]>;
};
/** A filer in view for one period: compared (summary) or not, with the reason shown to the reader. */
export type FilerInput = { investorId: string; name?: string; summary?: Omit<PairSummary, "rows">; reason?: string };

const emptyAgg = (): SectorAgg => ({ flow: 0, buys: 0, sells: 0, valueBefore: 0, valueAfter: 0, valueChange: 0, positions: 0, opened: 0, exited: 0, added: 0, trimmed: 0 });
export function addFlowPart(a: FlowParts, kind: DeltaKind, flow: number) {
  if (kind === "New position") a.opened += flow;
  else if (kind === "Full exit") a.exited += flow;
  else if (kind === "Addition") a.added += flow;
  else if (kind === "Reduction") a.trimmed += flow;
}
export function summarizePair(pair: DeltaPair, ctx: SectorContext): PairSummary {
  const sectors: Record<string, SectorAgg> = {}, rows: Record<string, ConstituentRow[]> = {};
  const cov: { value: number; sector: string }[] = [], covBefore: { value: number; sector: string }[] = [];
  for (const r of pair.rows) {
    const { sector } = classify(ctx, { cusip: r.cusip, name: r.company, securityClass: r.securityClass });
    const a = (sectors[sector] ??= emptyAgg());
    a.flow += r.flow; a.valueBefore += r.valueBefore; a.valueAfter += r.valueAfter; a.valueChange += r.valueChange;
    if (r.flow > 0) a.buys += r.flow; else if (r.flow < 0) a.sells -= r.flow;
    addFlowPart(a, r.kind, r.flow);
    if (r.sharesAfter > 0) a.positions++;
    cov.push({ value: r.valueAfter, sector });
    covBefore.push({ value: r.valueBefore, sector });
    if (r.kind !== "Unchanged") (rows[sector] ??= []).push({ cusip: r.cusip, company: r.company, securityClass: r.securityClass, flow: r.flow, valueChange: r.valueChange, sharesBefore: r.sharesBefore, sharesAfter: r.sharesAfter, kind: r.kind });
  }
  for (const list of Object.values(rows)) list.sort((a, z) => Math.abs(z.flow) - Math.abs(a.flow));
  const c = sectorCoverage(cov), b = sectorCoverage(covBefore);
  return {
    period: pair.period, previousPeriod: pair.previousPeriod, filed: pair.filed, url: pair.url,
    flow: pair.totals.flow, valueBefore: pair.totals.valueBefore, valueAfter: pair.totals.valueAfter, classifiedAfter: c.classified, classifiedBefore: b.classified,
    sectors, rows,
  };
}

export type RotationSector = SectorAgg & { id: string; name: string; fundsBuying: number; fundsSelling: number; weight: number; rate: number | null };
export type RotationFund = { investorId: string; flow: number; kind: DeltaKind; sharesBefore: number; sharesAfter: number };
export type RotationConstituent = { cusip: string; company: string; securityClass: string; flow: number; valueChange: number; added: number; cut: number; funds: RotationFund[] };
export type RotationData = {
  scope: "desk" | "floor"; period: string; previousPeriod: string; periods: string[];
  filers: { investorId: string; period: string; previousPeriod: string; filed: string; url: string }[];
  notCompared: { investorId: string; reason: string }[];
  sectors: RotationSector[];
  totals: { flow: number; buys: number; sells: number; valueBefore: number; valueAfter: number; valueChange: number };
  coverage: { percent: number; classified: number; total: number; priorPercent: number; priorClassified: number; priorTotal: number };
  lowCoverage: boolean;
  /** Net flow per sector for each retained quarter pair, same funds in view. */
  history: { period: string; previousPeriod: string; funds: number; sectors: Record<string, number> }[];
  constituents?: { sector: string; rows: RotationConstituent[]; more: number };
  /** Fund-level sector flows from the same pass as the sector totals. Optional so older payloads still match. */
  sectorFunds?: Record<string, { investorId: string; flow: number }[]>;
};

export function aggregateRotation(scope: "desk" | "floor", period: string, periods: string[], inputs: FilerInput[], names: Record<string, string>): Omit<RotationData, "history" | "constituents"> {
  const by = new Map<string, RotationSector>();
  const sectorFunds: Record<string, { investorId: string; flow: number }[]> = {};
  const filers: RotationData["filers"] = [], notCompared: RotationData["notCompared"] = [];
  const totals = { flow: 0, buys: 0, sells: 0, valueBefore: 0, valueAfter: 0, valueChange: 0 };
  let classified = 0, classifiedBefore = 0, previousPeriod = "";
  for (const f of inputs) {
    const s = f.summary;
    if (!s) { notCompared.push({ investorId: f.investorId, reason: f.reason || "Not compared for this quarter." }); continue; }
    previousPeriod ||= s.previousPeriod;
    filers.push({ investorId: f.investorId, period: s.period, previousPeriod: s.previousPeriod, filed: s.filed, url: s.url });
    classified += s.classifiedAfter; classifiedBefore += s.classifiedBefore || 0;
    for (const [id, a] of Object.entries(s.sectors)) {
      const x = by.get(id) || { id, name: names[id] || "Unclassified", ...emptyAgg(), fundsBuying: 0, fundsSelling: 0, weight: 0, rate: null };
      x.flow += a.flow; x.buys += a.buys; x.sells += a.sells; x.valueBefore += a.valueBefore; x.valueAfter += a.valueAfter; x.valueChange += a.valueChange; x.positions += a.positions;
      x.opened += a.opened || 0; x.exited += a.exited || 0; x.added += a.added || 0; x.trimmed += a.trimmed || 0;
      if (a.flow > 0) x.fundsBuying++; else if (a.flow < 0) x.fundsSelling++;
      by.set(id, x);
      if (a.flow) (sectorFunds[id] ??= []).push({ investorId: f.investorId, flow: a.flow });
      totals.flow += a.flow; totals.buys += a.buys; totals.sells += a.sells; totals.valueBefore += a.valueBefore; totals.valueAfter += a.valueAfter; totals.valueChange += a.valueChange;
    }
  }
  const tail = (id: string) => (id === FUNDS || id === UNCLASSIFIED ? 1 : 0);
  const sectors = [...by.values()].map((x) => ({
    ...x,
    weight: totals.valueAfter ? (x.valueAfter / totals.valueAfter) * 100 : 0,
    rate: x.valueBefore ? (x.flow / x.valueBefore) * 100 : null,
  })).sort((a, z) => tail(a.id) - tail(z.id) || Math.abs(z.flow) - Math.abs(a.flow) || a.name.localeCompare(z.name));
  const percent = totals.valueAfter ? (classified / totals.valueAfter) * 100 : 0;
  const priorPercent = totals.valueBefore ? (classifiedBefore / totals.valueBefore) * 100 : 0;
  return {
    scope, period, previousPeriod, periods, filers, notCompared, sectors, totals,
    coverage: { percent, classified, total: totals.valueAfter, priorPercent, priorClassified: classifiedBefore, priorTotal: totals.valueBefore },
    lowCoverage: filers.length > 0 && percent < LOW_COVERAGE,
    sectorFunds,
  };
}

/** Heat columns oldest on the left. History from the server is newest first. */
export function heatColumnsOldestFirst<T extends { period: string }>(history: T[]): T[] {
  return [...history].sort((a, b) => a.period.localeCompare(b.period));
}

export type QuadrantPoint = { id: string; name: string; weight: number; rate: number | null; gross: number };
/** Funds & ETPs and Unclassified stay in the totals and the table, and off the quadrant. */
export function quadrantPoints(sectors: RotationSector[]): { plotted: QuadrantPoint[]; aside: RotationSector[] } {
  const aside = sectors.filter((s) => s.id === FUNDS || s.id === UNCLASSIFIED);
  const plotted = sectors.filter((s) => s.id !== FUNDS && s.id !== UNCLASSIFIED).map((s) => ({
    id: s.id, name: s.name, weight: s.weight, rate: s.valueBefore ? (s.flow / s.valueBefore) * 100 : null, gross: s.buys + s.sells,
  }));
  return { plotted, aside };
}

/** Net sector flow for one period (a heat-map column). */
export function historyColumn(period: string, inputs: FilerInput[]): RotationData["history"][number] | undefined {
  const sectors: Record<string, number> = {};
  let previousPeriod = "", funds = 0;
  for (const f of inputs) {
    if (!f.summary) continue;
    funds++; previousPeriod ||= f.summary.previousPeriod;
    for (const [id, a] of Object.entries(f.summary.sectors)) sectors[id] = (sectors[id] || 0) + a.flow;
  }
  return funds ? { period, previousPeriod, funds, sectors } : undefined;
}

/** Changed positions in one sector across the funds in view, largest absolute flow first. */
export function aggregateConstituents(sector: string, lists: { investorId: string; rows: ConstituentRow[] }[], limit = ROTATION_CONSTITUENTS): NonNullable<RotationData["constituents"]> {
  const by = new Map<string, RotationConstituent>();
  for (const { investorId, rows } of lists) for (const r of rows) {
    const x = by.get(r.cusip) || { cusip: r.cusip, company: r.company, securityClass: r.securityClass, flow: 0, valueChange: 0, added: 0, cut: 0, funds: [] };
    x.flow += r.flow; x.valueChange += r.valueChange;
    if (r.sharesAfter > r.sharesBefore) x.added++; else if (r.sharesAfter < r.sharesBefore) x.cut++;
    x.funds.push({ investorId, flow: r.flow, kind: r.kind, sharesBefore: r.sharesBefore, sharesAfter: r.sharesAfter });
    by.set(r.cusip, x);
  }
  const all = [...by.values()].sort((a, z) => Math.abs(z.flow) - Math.abs(a.flow) || a.company.localeCompare(z.company));
  for (const c of all) c.funds.sort((a, z) => Math.abs(z.flow) - Math.abs(a.flow));
  return { sector, rows: all.slice(0, limit), more: Math.max(0, all.length - limit) };
}
