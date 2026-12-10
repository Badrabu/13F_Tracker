// Precompute the read-only 13F API from data/*.json so the Cloudflare Worker
// serves the desk without parsing the large filings on a request.
// Usage: tsx script/build-cloudflare.ts (after the client build, which creates dist/public).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadResearch, loadSets, prepareBooks, selectPeriod, type Prepared } from "../server/research";
import { labelIssuer } from "../server/issuers";
import { dossier, nameCheck, nameHistory, namePair, nameSector } from "../server/pages";
import type { NameCheckData, NameCheckRow } from "../shared/schema";
import { filerInput, rotation, sectorNames } from "../server/rotation";
import { sectors } from "../server/sectors";
import { aggregateConstituents, aggregateRotation, historyColumn } from "../shared/rotation";
import { buildHome } from "../server/home";
import { tallyFilings } from "../shared/filingCheck";
import { crowdRank, statsFromLines, type StockLine } from "../shared/stockStats";
import { floorInvestors } from "../shared/follows";
import { readStatus, readTracked } from "../server/tracked";
import { compactHoldings, withTickers } from "../server/holdings";

const outDir = path.resolve("dist/public/cf");
type Book = NonNullable<Prepared["books"]>[number];

function pick(x: Prepared, selected: string) {
  if (!x.books || !x.periods) return undefined;
  const i = x.periods.indexOf(selected);
  const compared = i >= 0 && i < x.books.length - 1;
  const at = compared ? i : 0;
  return { compared, current: x.books[at]!, previous: x.books[at + 1] as Book | undefined };
}
const weight = (v: number, total: number) => (total ? (v / total) * 100 : 0);
const roundTrip = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

/** Every Name Check for one period, in one pass. Checked against nameCheck() below. */
function nameIndex(prepared: Prepared[], period: string): Map<string, NameCheckData> {
  const { selected } = selectPeriod(prepared, period);
  const issuer = new Map<string, Map<string, { cusip: string; company: string; securityClass: string; funds: Set<string> }>>();
  const addIssuer = (cusip: string, company: string, securityClass: string, filer: string) => {
    const key = cusip.slice(0, 6);
    let group = issuer.get(key);
    if (!group) issuer.set(key, (group = new Map()));
    let row = group.get(cusip);
    if (!row) group.set(cusip, (row = { cusip, company, securityClass, funds: new Set() }));
    row.funds.add(filer);
  };
  for (const x of prepared) {
    const b = pick(x, selected);
    if (!b) continue;
    for (const q of [b.current, b.previous]) for (const h of q?.holdings.values() || []) addIssuer(h.cusip, labelIssuer(h.name, h.cusip, h.class), h.class, x.s.id);
  }
  const rows = new Map<string, NameCheckRow[]>();
  const meta = new Map<string, { company: string; securityClass: string }>();
  for (const x of prepared) {
    const b = pick(x, selected);
    if (!b) continue;
    const { current, previous } = b;
    const seen = new Set<string>();
    const consider = (cusip: string) => {
      if (seen.has(cusip)) return;
      seen.add(cusip);
      const now = current.holdings.get(cusip), before = previous?.holdings.get(cusip);
      const opt = (q: Book | undefined, t: "Call" | "Put") => q?.optionAgg.get(`${cusip}|${t}`);
      const oc = opt(current, "Call"), op = opt(current, "Put"), pc = opt(previous, "Call"), pp = opt(previous, "Put");
      const historyHas = x.books!.some((q) => q.holdings.has(cusip));
      if (!now && !before && !oc && !op && !pc && !pp && !historyHas) return;
      const src = now || before || x.books!.map((q) => q.holdings.get(cusip)).find(Boolean);
      let company = "", securityClass = "";
      if (src) { company = labelIssuer(src.name, cusip, src.class); securityClass = src.class; }
      else { const o = oc || op || pc || pp; if (o) company = labelIssuer(o.name, cusip, ""); }
      if (company && !meta.has(cusip)) meta.set(cusip, { company, securityClass });
      const list = rows.get(cusip) || [];
      list.push({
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
      rows.set(cusip, list);
    };
    for (const cusip of current.holdings.keys()) consider(cusip);
    for (const cusip of previous?.holdings.keys() || []) consider(cusip);
    for (const key of current.optionAgg.keys()) consider(key.split("|")[0]!);
    for (const key of previous?.optionAgg.keys() || []) consider(key.split("|")[0]!);
    for (const q of x.books!) for (const cusip of q.holdings.keys()) consider(cusip);
  }
  const out = new Map<string, NameCheckData>();
  for (const [cusip, list] of rows) {
    list.sort((a, z) => Math.max(z.value, z.previousValue) - Math.max(a.value, a.previousValue));
    const related = [...(issuer.get(cusip.slice(0, 6))?.values() || [])]
      .filter((r) => r.cusip !== cusip)
      .map((r) => ({ cusip: r.cusip, company: r.company, securityClass: r.securityClass, funds: r.funds.size }))
      .sort((a, z) => z.funds - a.funds);
    const named = meta.get(cusip);
    const company = named?.company || "", securityClass = named?.securityClass || "";
    out.set(cusip, { cusip, company, securityClass, period: selected, sector: nameSector("data", cusip, company, securityClass), rows: list, related });
  }
  return out;
}

const prepared = prepareBooks(loadSets(undefined, "data", {}).sets);
const { periodsAvailable, defaultPeriod } = selectPeriod(prepared);
assert.ok(defaultPeriod && periodsAvailable.includes(defaultPeriod), "built-in filings need a comparison period");
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const statusByCik = new Map(readStatus().filers.map((s) => [s.cik, s]));
const trackedView = readTracked().filers.map((t) => {
  const s = statusByCik.get(t.cik);
  const ready = prepared.some((p) => p.s.id === t.id);
  return { id: t.id, cik: t.cik, name: t.name, state: s?.state === "failed" || s?.state === "insufficient" ? s.state : ready ? "ready" : "scheduled", reason: s?.reason || "" };
});
fs.writeFileSync(path.join(outDir, "tracked.json"), JSON.stringify({ filers: trackedView }));

const sample = ["594918104", ...[...nameIndex(prepared, defaultPeriod).keys()].filter((_, i) => i % 400 === 0)].slice(0, 24);
const starterIds = new Set(floorInvestors().filter((i) => i.category === "13F").map((i) => i.id));

for (const period of periodsAvailable) {
  const research = loadResearch(undefined, "data", { period });
  assert.equal(research.period, period);
  assert.ok(research.moves.length > 1000, `${period} should include the starter-fund moves`);
  const body = JSON.stringify(research);
  fs.writeFileSync(path.join(outDir, `research-${period}.json`), body);
  if (period === defaultPeriod) fs.writeFileSync(path.join(outDir, "research-default.json"), body);

  for (const filer of prepared) {
    const page = dossier(undefined, filer.s.id, "data", { period });
    assert.ok(page, filer.s.id);
    const dir = path.join(outDir, "dossier", filer.s.id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${period}.json`), JSON.stringify(page));
  }

  const names = nameIndex(prepared, period);
  const shards = new Map<string, Record<string, NameCheckData>>();
  for (const [cusip, page] of names) {
    const prefix = cusip.slice(0, 2);
    const shard = shards.get(prefix) || {};
    shard[cusip] = page;
    shards.set(prefix, shard);
  }
  const dir = path.join(outDir, "name", period);
  fs.mkdirSync(dir, { recursive: true });
  for (const [prefix, shard] of shards) fs.writeFileSync(path.join(dir, `${prefix}.json`), JSON.stringify(shard));
  for (const cusip of sample) {
    const built = names.get(cusip);
    const live = roundTrip(nameCheck(undefined, cusip, "data", { period }));
    if (!built) {
      assert.equal(live.rows.length, 0, cusip);
      continue;
    }
    assert.deepEqual(roundTrip(built), live, `${cusip} ${period}`);
  }
  const lines: StockLine[] = [];
  const moved = new Set<string>();
  for (const m of research.moves) {
    const key = `${m.investorId}|${m.cusip}`;
    moved.add(key);
    lines.push({ cusip: m.cusip, company: m.company, investorId: m.investorId, shares: m.current, flow: m.flow || 0, kind: m.kind });
  }
  for (const [cusip, page] of names) {
    for (const row of page.rows) {
      if (!(row.shares > 0) || moved.has(`${row.investorId}|${cusip}`)) continue;
      lines.push({ cusip, company: page.company, investorId: row.investorId, shares: row.shares, flow: 0, kind: "Hold" });
    }
  }
  fs.writeFileSync(path.join(outDir, `stocks-lines-${period}.json`), JSON.stringify(lines));
  const floorStats = statsFromLines(lines, starterIds, starterIds.size).slice(0, 500);
  fs.writeFileSync(path.join(outDir, `stocks-${period}-floor.json`), JSON.stringify(floorStats));
  const ranked = crowdRank(floorStats);
  const crowd = { in: ranked.filter((r) => r.bought >= r.sold && r.bought > 0).slice(0, 50), out: ranked.filter((r) => r.sold > r.bought).slice(0, 50) };
  fs.writeFileSync(path.join(outDir, `crowd-${period}-floor.json`), JSON.stringify(crowd));
  if (period === defaultPeriod) {
    fs.writeFileSync(path.join(outDir, "stocks-index.json"), JSON.stringify(floorStats.map((r) => ({ cusip: r.cusip, company: r.company, holders: r.holders }))));
  }
  const byFund = new Map<string, unknown[]>();
  for (const m of research.moves) {
    const list = byFund.get(m.investorId) || [];
    list.push(m);
    byFund.set(m.investorId, list);
  }
  for (const [id, moves] of byFund) {
    const dir = path.join(outDir, "research", period);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(moves));
  }
  console.log(`cloudflare ${period}: ${research.moves.length} moves, ${names.size} names, ${shards.size} shards, research ${body.length} bytes`);
}

// Sector map: one small summary per filer and period, plus its changed positions per sector for the drill-down.
const ctx = sectors("data");
const floorIds = floorInvestors().filter((i) => i.category === "13F").map((i) => i.id);
// A quarter only a newly added fund can compare must not be published as a Floor page.
// The Floor funds have no Q1 2026 pair, so asking for that quarter falls back to September and the check disagrees.
const floorPeriods = selectPeriod(prepared.filter((x) => floorIds.includes(x.s.id))).periodsAvailable;
for (const x of prepared) {
  for (const period of periodsAvailable) {
    const { rows, ...input } = filerInput(x, period, ctx);
    const dir = path.join(outDir, "rotation", x.s.id);
    fs.mkdirSync(path.join(dir, period), { recursive: true });
    fs.writeFileSync(path.join(dir, `${period}.json`), JSON.stringify(input));
    for (const [sector, list] of Object.entries(rows || {})) fs.writeFileSync(path.join(dir, period, `${sector}.json`), JSON.stringify(list));
  }
}
for (const period of periodsAvailable) {
  const inputs = prepared.map((x) => { const { rows: _rows, ...input } = filerInput(x, period, ctx); return input; });
  fs.writeFileSync(path.join(outDir, `rotation-inputs-${period}.json`), JSON.stringify(inputs));
  const bySector = new Map<string, { investorId: string; rows: unknown[] }[]>();
  for (const x of prepared) {
    for (const [sector, list] of Object.entries(filerInput(x, period, ctx).rows || {})) {
      const a = bySector.get(sector) || [];
      a.push({ investorId: x.s.id, rows: list });
      bySector.set(sector, a);
    }
  }
  for (const [sector, lists] of bySector) fs.writeFileSync(path.join(outDir, `rotation-sector-${period}-${sector}.json`), JSON.stringify(lists));
}
const readInput = (id: string, period: string) => {
  const file = path.join(outDir, "rotation", id, `${period}.json`);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { investorId: id, reason: "No filings on file for this fund." };
};
for (const period of floorPeriods) {
  const live = roundTrip(rotation(undefined, "data", { period, scope: "floor", ids: floorIds }));
  const inputs = floorIds.map((id) => readInput(id, period));
  const built = roundTrip(aggregateRotation("floor", live.period, live.periods, inputs, sectorNames(ctx)));
  const history = live.periods.map((p) => historyColumn(p, floorIds.map((id) => readInput(id, p)))).filter((h) => !!h);
  const same = (r: typeof live) => ({ scope: r.scope, period: r.period, periods: r.periods, filers: r.filers, notCompared: r.notCompared, sectors: r.sectors, totals: r.totals, coverage: r.coverage, lowCoverage: r.lowCoverage });
  assert.deepEqual(same(live), same(built), `rotation ${period}`);
  assert.deepEqual(live.history, history, `rotation history ${period}`);
  const top = live.sectors[0];
  if (top) {
    const drilled = roundTrip(rotation(undefined, "data", { period, scope: "floor", ids: floorIds, sector: top.id }));
    const lists = drilled.filers.map((f) => {
      const file = path.join(outDir, "rotation", f.investorId, period, `${top.id}.json`);
      return { investorId: f.investorId, rows: fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [] };
    });
    assert.deepEqual(drilled.constituents, aggregateConstituents(top.id, lists), `rotation constituents ${period}`);
  }
  const { constituents: _drop, ...floorPage } = live;
  fs.writeFileSync(path.join(outDir, `rotation-floor-${period}.json`), JSON.stringify(floorPage));
  const sectorSum = live.sectors.reduce((sum, s) => sum + s.flow, 0);
  assert.ok(Math.abs(sectorSum - live.totals.flow) < 1, `sector flows must sum to the fund total for ${period}`);
  console.log(`cloudflare ${period}: sector map ${live.sectors.length} sectors, ${live.coverage.percent.toFixed(1)}% of share-book value classified`);
}

for (const period of floorPeriods) {
  const home = buildHome(period, "floor");
  const body = JSON.stringify(home);
  fs.writeFileSync(path.join(outDir, `home-${period}.json`), body);
  if (period === defaultPeriod) fs.writeFileSync(path.join(outDir, "home-default.json"), body);
  assert.ok(home.cards.length >= 3 && home.cards.length <= 5, `${period} home cards`);
  console.log(`cloudflare ${period}: home ${home.cards.length} cards, ${body.length} bytes`);
}
const allPeriods = selectPeriod(prepared).periodsAvailable;
for (const period of allPeriods) {
  const body = JSON.stringify(withTickers(compactHoldings(prepared, period, allPeriods)));
  fs.writeFileSync(path.join(outDir, `holdings-${period}.json`), body);
  console.log(`cloudflare ${period}: holdings ${body.length} bytes`);
}
fs.copyFileSync(path.resolve("data/registry/top50.json"), path.join(outDir, "registry.json"));
const bakedMeta = fs.existsSync("data/meta.json") ? JSON.parse(fs.readFileSync("data/meta.json", "utf8")) : {};
const filingTally = tallyFilings(prepared.map((x) => x.s));
fs.writeFileSync(path.join(outDir, "meta.json"), JSON.stringify({
  defaultPeriod,
  periods: periodsAvailable,
  filers: prepared.map((x) => x.s.id),
  sectorNames: sectorNames(ctx),
  ...bakedMeta,
  valueCheck: { valueMatch: filingTally.check.valueMatch, valueMismatch: filingTally.check.valueMismatch, valueNotReported: filingTally.check.valueNotReported },
  valueMismatches: filingTally.valueMismatches,
}));
const files = walk(outDir);
const largest = files.reduce((a, b) => (a.bytes > b.bytes ? a : b));
console.log(`cloudflare files ${files.length}, largest ${largest.bytes} bytes (${largest.file})`);
assert.ok(files.length <= 15000, `too many built files: ${files.length}`);
assert.ok(largest.bytes <= 20 * 1024 * 1024, `built file over 20 MiB: ${largest.file}`);
console.log(`cloudflare data ready in ${outDir}`);

function walk(dir: string): { file: string; bytes: number }[] {
  const out: { file: string; bytes: number }[] = [];
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) out.push(...walk(p));
    else out.push({ file: p, bytes: st.size });
  }
  return out;
}
