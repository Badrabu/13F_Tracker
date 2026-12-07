// Sector map on the Node server. Per filer and quarter pair, the holdings delta (server/delta.ts) is summarized by
// sector once and kept in memory; a request only aggregates the funds in view. No SEC requests.
import { aggregateConstituents, aggregateRotation, historyColumn, summarizePair, type FilerInput, type PairSummary, type RotationData } from "@shared/rotation";
import { sectorName, type SectorContext } from "@shared/sectors";
import { deltaFor } from "./delta";
import { RETAINED_QUARTERS, selectPeriod, type Prepared } from "./research";
import { booksFor } from "./pages";
import { sectors } from "./sectors";

const q = (p: string) => `Q${Math.ceil(Number(p.slice(5, 7)) / 3)} ${p.slice(0, 4)}`;
const memo = new Map<string, PairSummary>();
export const clearRotationMemo = () => memo.clear();
const ctxStamp = (ctx: SectorContext) => `${ctx.cache.updatedAt}|${Object.keys(ctx.cache.cusips).length}|${Object.keys(ctx.overrides.overrides).length}`;

/** One filer in view for one period: its sector summary, or the reason it isn't compared (same wording as The Moves). */
export function filerInput(x: Prepared, period: string, ctx: SectorContext, dataDir = "data"): FilerInput & { rows?: PairSummary["rows"] } {
  const investorId = x.s.id;
  const name = x.s.name;
  if (!x.books || !x.periods) return { investorId, name, reason: x.error || "No complete filings on file." };
  const delta = deltaFor(x, dataDir);
  const pair = delta.pairs.find((p) => p.period === period);
  if (pair?.skipped) return { investorId, name, reason: pair.skipped };
  if (!pair) {
    const latest = x.periods[0]!;
    return { investorId, name, reason: latest < period
      ? `Latest complete 13F covers ${q(latest)}. The ${q(period)} filing isn't in yet; 13Fs are due 45 days after quarter end.`
      : `Only the latest ${RETAINED_QUARTERS} quarters are kept. ${q(period)} for this filer is older than what's on disk.` };
  }
  const key = `${investorId}|${delta.fingerprint}|${period}|${ctxStamp(ctx)}`;
  let s = memo.get(key);
  if (!s) {
    s = summarizePair(pair, ctx);
    if (memo.size > 400) memo.clear();
    memo.set(key, s);
  }
  const { rows, ...summary } = s;
  return { investorId, name, summary, rows };
}
export const sectorNames = (ctx: SectorContext) => Object.fromEntries(ctx.taxonomy.sectors.map((s) => [s.id, sectorName(ctx.taxonomy, s.id)]));

type Opts = { period?: string; scope: "desk" | "floor"; ids: string[]; custom?: { id: string; cik: string }[]; sector?: string };
/** GET /api/rotation: aggregates only the filers in view (followed 13F filers, or the starter set). */
export function rotation(visitor: string | undefined, dataDir = "data", opts: Opts): RotationData {
  const ctx = sectors(dataDir);
  const prepared = booksFor(visitor, dataDir, { custom: opts.custom }).filter((x) => opts.ids.includes(x.s.id));
  const have = new Map(prepared.map((x) => [x.s.id, x]));
  const missing = { reason: "No filings on file for this fund." };
  const { periodsAvailable, selected } = selectPeriod(prepared, opts.period, opts.ids);
  const inputs = opts.ids.map((id) => (have.has(id) ? filerInput(have.get(id)!, selected, ctx, dataDir) : { investorId: id, ...missing }));
  const names = sectorNames(ctx);
  const base = aggregateRotation(opts.scope, selected, periodsAvailable, inputs, names);
  const history = periodsAvailable.map((p) => historyColumn(p, opts.ids.map((id) => (have.has(id) ? filerInput(have.get(id)!, p, ctx, dataDir) : { investorId: id })))).filter((h): h is NonNullable<typeof h> => !!h);
  const constituents = opts.sector && names[opts.sector]
    ? aggregateConstituents(opts.sector, inputs.filter((i) => i.summary).map((i) => ({ investorId: i.investorId, rows: i.rows?.[opts.sector!] || [] })))
    : undefined;
  return { ...base, history, constituents };
}
