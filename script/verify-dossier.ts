// v1.12 Dossier: one 13F filer's top holdings, weights, retained quarters. Offline (stored data, temp runtime).
// Usage: npx tsx script/verify-dossier.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fw-dossier-"));
process.env.FILING_WATCH_RUNTIME = path.join(tmp, "runtime");
for (const k of ["SUPABASE_URL", "SUPABASE_ANON_KEY", "FILING_WATCH_DB_TOKEN"]) process.env[k] = "";
const { dossier, clearPageCache } = await import("../server/pages");
const { scopePath } = await import("../server/ingest");

const d = dossier(undefined, "leopold")!;
assert.ok(d, "Leopold has a Dossier");
assert.equal(d.cik, "2045724");
assert.ok(d.top.length > 0 && d.top.length <= 10, "at most ten holdings");
for (let i = 1; i < d.top.length; i++) assert.ok(d.top[i - 1].value >= d.top[i].value, "top holdings sorted by value");
const sum = d.top.reduce((a, t) => a + t.value, 0);
assert.ok(sum <= d.totalValue + 1, "top values fit inside the share book");
for (const t of d.top) assert.ok(Math.abs(t.weight - (t.value / d.totalValue) * 100) < 1e-9, `weight is value over share book (${t.cusip})`);
assert.equal(d.top[0].company, "Sharonai Holdings Inc");
assert.equal(d.top[0].weight.toFixed(2), "82.73");
assert.equal(d.top[0].previousWeight.toFixed(2), "2.27");
assert.equal(d.positions, 5);
// Options are not in the share book: CUSIPs held only as calls or puts never appear in the top holdings.
const raw = JSON.parse(fs.readFileSync("data/leopold.json", "utf8"));
const latest = raw.docs.find((x: any) => x.period === d.shownPeriod);
const shareCusips = new Set(latest.rows.map((r: any) => r.cusip));
const optionOnly = (latest.optionRows || []).map((r: any) => r.cusip).filter((c: string) => !shareCusips.has(c));
assert.ok(optionOnly.length > 0, "Leopold has option-only CUSIPs this quarter");
for (const c of optionOnly) assert.ok(!d.top.some((t) => t.cusip === c), `option-only ${c} is not a holding`);
for (const t of d.top) assert.ok(shareCusips.has(t.cusip), `${t.cusip} comes from a share row`);
// Quarters: newest first, at most three retained, with filing links.
assert.ok(d.quarters.length >= 2 && d.quarters.length <= 3, "two to three retained quarters");
for (let i = 1; i < d.quarters.length; i++) assert.ok(d.quarters[i - 1].period > d.quarters[i].period, "quarters newest first");
for (const q of d.quarters) assert.match(q.url, /^https:\/\/www\.sec\.gov\//);
assert.equal(d.shownPeriod, d.quarters[0].period);
assert.equal(d.previousPeriod, d.quarters[1].period);
assert.equal(d.compared, true);
// An earlier selected quarter moves the comparison back one step.
const q2 = dossier(undefined, "leopold", "data", { period: d.quarters[1].period })!;
assert.equal(q2.shownPeriod, d.quarters[1].period);
assert.equal(q2.previousPeriod, d.quarters[2]?.period);
// Unknown filer: no Dossier.
assert.equal(dossier(undefined, "nobody-here"), undefined);
// Custom filers are private to the viewer who added them.
const lilu = JSON.parse(fs.readFileSync("data/lilu.json", "utf8"));
const dir = path.join(scopePath("viewer-a"), "filings");
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "qa-custom.json"), JSON.stringify({ ...lilu, id: "qa-custom", name: "QA Custom LP" }));
clearPageCache();
assert.equal(dossier("viewer-a", "qa-custom")?.name, "QA Custom LP", "the viewer who added it sees it");
assert.equal(dossier("viewer-b", "qa-custom"), undefined, "another viewer does not");

// Concentration matches the top holdings / share-book total. Options excluded.
{
  const c = d.concentration!;
  assert.ok(c);
  assert.equal(c.positions, d.positions);
  assert.equal(c.totalValue, d.totalValue);
  assert.ok(Math.abs(c.top1 - d.top[0]!.weight) < 1e-9);
  assert.ok(Math.abs(c.top10 - d.top.reduce((n, t) => n + t.weight, 0)) < 1e-6);
  assert.ok(c.hhi > 0 && c.hhi <= 1);
}
// Turnover uses flow, not valueChange. Change-row flows sum to the pair total. Unchanged rows contribute 0.
{
  assert.ok(d.turnover && d.pair && d.changes && d.held);
  const flowSum = d.changes.reduce((n, r) => n + r.flow, 0) + d.held.reduce((n, r) => n + r.flow, 0);
  assert.equal(flowSum, d.pair.flow);
  assert.equal(d.held.every((r) => r.flow === 0), true);
  assert.equal(d.turnover.buys, d.pair.buys);
  assert.equal(d.turnover.sells, d.pair.sells);
  const avg = (d.turnover.valueBefore + d.turnover.valueAfter) / 2;
  assert.ok(Math.abs(d.turnover.oneWay - (0.5 * (d.pair.buys + d.pair.sells)) / avg) < 1e-12);
  assert.notEqual(d.pair.flow, d.pair.valueChange);
  for (const r of d.changes) assert.ok(shareCusips.has(r.cusip) || r.sharesBefore > 0, `${r.cusip} is a share-book change`);
}
// A book with unchanged shares and a price move has ~0 turnover.
{
  const { parseFiling } = await import("../server/ingest");
  const { clearSectorMemo } = await import("../server/sectors");
  const row = (cusip: string, value: number, shares: number) =>
    `<infoTable><nameOfIssuer>CO ${cusip}</nameOfIssuer><titleOfClass>COM</titleOfClass><cusip>${cusip}</cusip><value>${value}</value><sshPrnamt>${shares}</sshPrnamt><sshPrnamtType>SH</sshPrnamtType></infoTable>`;
  const doc = (period: string, filed: string, value: number) => parseFiling(`<tableEntryTotal>1</tableEntryTotal>${row("AAA000001", value, 100)}`, { accession: `p-${period}`, period, filed, url: `https://www.sec.gov/${period}` });
  const dir = path.join(tmp, "price");
  fs.mkdirSync(dir, { recursive: true });
  for (const f of ["sector-taxonomy.json", "sector-overrides.json"]) fs.copyFileSync(path.join("data", f), path.join(dir, f));
  fs.writeFileSync(path.join(dir, "sector-cache.json"), JSON.stringify({ version: 1, updatedAt: "2026-12-01", method: "f", cusips: {}, issuers: {} }));
  fs.writeFileSync(path.join(dir, "price.json"), JSON.stringify({
    id: "price", cik: "900001", name: "Price Only", observed_at: "2026-11-20T00:00:00Z",
    docs: [doc("2026-06-30", "2026-08-14", 10_000), doc("2026-09-30", "2026-11-14", 12_000)],
  }));
  clearPageCache(); clearSectorMemo();
  const p = dossier(undefined, "price", dir)!;
  assert.equal(p.pair?.flow, 0);
  assert.equal(p.turnover?.oneWay, 0);
  assert.equal(p.changes?.length, 0);
  assert.equal(p.held?.length, 1);
  assert.equal(p.held![0]!.flow, 0);
  assert.equal(p.held![0]!.valueChange, 2_000);
}
// Ackman Q1 skip does not invent turnover or a buys-vs-sells chart.
{
  const { buildDelta } = await import("../server/delta");
  const { prepareBooks, loadSets } = await import("../server/research");
  const x = prepareBooks(loadSets(undefined, "data").sets).find((p) => p.s.id === "ackman")!;
  const skipped = buildDelta(x).pairs.find((p) => p.skipped)!;
  const a = dossier(undefined, "ackman", "data", { period: skipped.period })!;
  assert.ok(a.pair?.skipped);
  assert.equal(a.turnover, undefined);
  assert.equal(a.changes, undefined);
  assert.equal(a.concentration?.positions, a.positions);
}
const ui = fs.readFileSync("client/src/components/Pages.tsx", "utf8");
for (const id of ["dossier-flow-chart", "dossier-changes", "dossier-held", "dossier-concentration", "dossier-turnover", "dossier-sectors", "dossier-open-rotation"]) assert.ok(ui.includes(id), id);

import { dossierSummary, summaryHasBannedWord } from "../shared/dossierSummary";
import { portfolioOverlap, sectorGaps } from "../shared/compare";
{
  const full = dossierSummary({
    fund: "Third Point LLC", quarter: "Q3 2026", positions: 33, value: 5_000_000_000, positionsBefore: 30, valueBefore: 4_000_000_000,
    opened: 4, exited: 2, largestBuy: { name: "Example", flow: 100_000_000 }, largestSale: { name: "Other", flow: -80_000_000 },
    top10: 62.5, top10Before: 60, largestPosition: { name: "Example", weight: 12.2 }, turnoverPct: 18.4,
    sectorShift: { sector: "Technology", flow: 50_000_000 }, sectorCoverage: 90, outlier: { name: "Example", weight: 26 },
  });
  assert.equal(full.length, 6);
  assert.equal(summaryHasBannedWord(full), undefined);
  const thin = dossierSummary({ fund: "Third Point LLC", quarter: "Q3 2026" });
  assert.equal(thin.length, 0);
  const low = dossierSummary({ fund: "X", quarter: "Q3", sectorShift: { sector: "Energy", flow: -1 }, sectorCoverage: 40 });
  assert.equal(low.length, 0, "sector sentence omitted below 60% coverage");
}
{
  const book = [{ cusip: "AAA", name: "A", weight: 60 }, { cusip: "BBB", name: "B", weight: 40 }];
  const same = portfolioOverlap(book, book);
  assert.equal(same.overlapPct, 100);
  assert.equal(same.jaccard, 1);
  const none = portfolioOverlap(book, [{ cusip: "CCC", name: "C", weight: 100 }]);
  assert.equal(none.overlapPct, 0);
  assert.equal(none.jaccard, 0);
  const flip = portfolioOverlap([{ cusip: "CCC", name: "C", weight: 100 }], book);
  assert.equal(flip.overlapPct, none.overlapPct);
  const sectors = sectorGaps([{ id: "t", name: "Technology", weight: 70 }, { id: "e", name: "Energy", weight: 30 }], [{ id: "t", name: "Technology", weight: 40 }, { id: "e", name: "Energy", weight: 60 }]);
  assert.ok(Math.abs(sectors.reduce((n, s) => n + s.weightA, 0) - 100) < 1e-9);
  assert.ok(Math.abs(sectors.reduce((n, s) => n + s.weightB, 0) - 100) < 1e-9);
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log("verify-dossier: PASS (top 10 by value, weights over share book, previous weight, options excluded, retained quarters, period selection, unknown filer, viewer isolation, concentration, turnover from flow, Ackman skip, summary, overlap)");
