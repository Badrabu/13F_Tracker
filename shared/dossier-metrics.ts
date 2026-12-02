// Dossier metrics built from a share book and its holdings delta. Pure: Node and the Cloudflare build both use these.
// Concentration and turnover are share-book figures at implied 13F prices, not AUM.
import type { DeltaKind, DeltaRow, DeltaTotals } from "./delta";
import { classify, sectorCoverage, sectorName, type SectorContext } from "./sectors";

/** A book with more than this many share positions gets a note that high turnover can mean activity, not a single view. */
export const LARGE_BOOK = 500;

export type DossierChange = {
  cusip: string; company: string; securityClass: string; kind: DeltaKind;
  sharesBefore: number; sharesAfter: number; valueBefore: number; valueAfter: number;
  weightBefore: number; weightAfter: number; flow: number; valueChange: number; reviewReasons?: string[];
};
export type DossierConcentration = { top1: number; top5: number; top10: number; hhi: number; positions: number; totalValue: number };
export type DossierTurnover = {
  oneWay: number; buys: number; sells: number; flowAbs: number; averageBook: number;
  valueBefore: number; valueAfter: number; largeBook: boolean;
};
export type DossierSectorMix = {
  id: string; name: string; weight: number; value: number; flow: number; buys: number; sells: number; positions: number;
};
export type DossierPairSummary = {
  period: string; previousPeriod: string; filed: string; url: string;
  buys: number; sells: number; flow: number; valueChange: number; skipped?: string;
};

const weight = (v: number, total: number) => (total ? (v / total) * 100 : 0);

/** Top 1 / 5 / 10 share-book weights and HHI = Σ (weight fraction)² over every position. Options excluded. */
export function concentration(holdings: { value: number }[]): DossierConcentration {
  const values = holdings.map((h) => h.value).sort((a, z) => z - a);
  const totalValue = values.reduce((n, v) => n + v, 0);
  const w = (n: number) => weight(values.slice(0, n).reduce((s, v) => s + v, 0), totalValue);
  let hhi = 0;
  if (totalValue) for (const v of values) { const f = v / totalValue; hhi += f * f; }
  return { top1: w(1), top5: w(5), top10: w(10), hhi, positions: values.length, totalValue };
}

/** One-way share-book turnover at implied 13F prices: 0.5 × Σ|flow| / average of the two books. */
export function turnover(totals: DeltaTotals, positionsAfter: number): DossierTurnover {
  const averageBook = (totals.valueBefore + totals.valueAfter) / 2;
  const flowAbs = totals.buys + totals.sells;
  return {
    oneWay: averageBook ? (0.5 * flowAbs) / averageBook : 0,
    buys: totals.buys, sells: totals.sells, flowAbs, averageBook,
    valueBefore: totals.valueBefore, valueAfter: totals.valueAfter,
    largeBook: positionsAfter > LARGE_BOOK,
  };
}

export function changeRows(rows: DeltaRow[], valueBefore: number, valueAfter: number): { changed: DossierChange[]; held: DossierChange[] } {
  const map = (r: DeltaRow): DossierChange => ({
    cusip: r.cusip, company: r.company, securityClass: r.securityClass, kind: r.kind,
    sharesBefore: r.sharesBefore, sharesAfter: r.sharesAfter, valueBefore: r.valueBefore, valueAfter: r.valueAfter,
    weightBefore: weight(r.valueBefore, valueBefore), weightAfter: weight(r.valueAfter, valueAfter),
    flow: r.flow, valueChange: r.valueChange, reviewReasons: r.reviewReasons,
  });
  const changed: DossierChange[] = [], held: DossierChange[] = [];
  for (const r of rows) (r.kind === "Unchanged" ? held : changed).push(map(r));
  changed.sort((a, z) => Math.abs(z.flow) - Math.abs(a.flow) || a.company.localeCompare(z.company));
  held.sort((a, z) => z.valueAfter - a.valueAfter || a.company.localeCompare(z.company));
  return { changed, held };
}

/** Current share-book weight and this pair's flow by SIC-derived sector for one filer. */
export function sectorMix(ctx: SectorContext, holdings: { cusip: string; name: string; class: string; value: number }[], rows: DeltaRow[]): {
  sectors: DossierSectorMix[]; coverage: { percent: number; classified: number; total: number };
} {
  const by = new Map<string, DossierSectorMix>();
  const cov: { value: number; sector: string }[] = [];
  for (const h of holdings) {
    const { sector } = classify(ctx, { cusip: h.cusip, name: h.name, securityClass: h.class });
    const x = by.get(sector) || { id: sector, name: sectorName(ctx.taxonomy, sector), weight: 0, value: 0, flow: 0, buys: 0, sells: 0, positions: 0 };
    x.value += h.value; x.positions++; by.set(sector, x); cov.push({ value: h.value, sector });
  }
  for (const r of rows) {
    const { sector } = classify(ctx, { cusip: r.cusip, name: r.company, securityClass: r.securityClass });
    const x = by.get(sector) || { id: sector, name: sectorName(ctx.taxonomy, sector), weight: 0, value: 0, flow: 0, buys: 0, sells: 0, positions: 0 };
    x.flow += r.flow; if (r.flow > 0) x.buys += r.flow; else x.sells -= r.flow; by.set(sector, x);
  }
  const total = cov.reduce((n, r) => n + r.value, 0);
  const sectors = [...by.values()].map((s) => ({ ...s, weight: weight(s.value, total) }))
    .sort((a, z) => z.weight - a.weight || Math.abs(z.flow) - Math.abs(a.flow));
  return { sectors, coverage: sectorCoverage(cov) };
}
