// Precompute the read-only 13F API from data/*.json so the Cloudflare Worker
// serves the desk without parsing the large filings on a request.
// Usage: tsx script/build-cloudflare.ts (after the client build, which creates dist/public).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadResearch, loadSets, prepareBooks, selectPeriod, cleanName, type Prepared } from "../server/research";
import { dossier, nameCheck } from "../server/pages";
import type { NameCheckData, NameCheckRow } from "../shared/schema";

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
    for (const q of [b.current, b.previous]) for (const h of q?.holdings.values() || []) addIssuer(h.cusip, cleanName(h.name), h.class, x.s.id);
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
      if (src) { company = cleanName(src.name); securityClass = src.class; }
      else { const o = oc || op || pc || pp; if (o) company = cleanName(o.name); }
      if (company && !meta.has(cusip)) meta.set(cusip, { company, securityClass });
      const list = rows.get(cusip) || [];
      list.push({
        investorId: x.s.id, compared: b.compared, period: current.period, previousPeriod: previous?.period,
        shares: now?.shares || 0, previousShares: before?.shares || 0, value: now?.value || 0, previousValue: before?.value || 0,
        weight: weight(now?.value || 0, current.total), previousWeight: previous ? weight(before?.value || 0, previous.total) : 0,
        rank: current.rank.get(cusip),
        calls: oc?.shares || 0, previousCalls: pc?.shares || 0, puts: op?.shares || 0, previousPuts: pp?.shares || 0,
        callValue: oc?.value || 0, putValue: op?.value || 0,
        history: [...x.books!].reverse().map((q) => ({ period: q.period, shares: q.holdings.get(cusip)?.shares || 0 })),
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
    out.set(cusip, { cusip, company: named?.company || "", securityClass: named?.securityClass || "", period: selected, rows: list, related });
  }
  return out;
}

const prepared = prepareBooks(loadSets(undefined, "data", {}).sets);
const { periodsAvailable, defaultPeriod } = selectPeriod(prepared);
assert.ok(defaultPeriod && periodsAvailable.includes(defaultPeriod), "built-in filings need a comparison period");
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const sample = ["594918104", ...[...nameIndex(prepared, defaultPeriod).keys()].filter((_, i) => i % 400 === 0)].slice(0, 24);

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
  console.log(`cloudflare ${period}: ${research.moves.length} moves, ${names.size} names, ${shards.size} shards, research ${body.length} bytes`);
}

fs.writeFileSync(path.join(outDir, "meta.json"), JSON.stringify({
  defaultPeriod,
  periods: periodsAvailable,
  filers: prepared.map((x) => x.s.id),
}));
console.log(`cloudflare data ready in ${outDir}`);
