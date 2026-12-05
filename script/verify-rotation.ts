// Sector map (T3): sector flows equal the sum of holdings-delta flows (not reported value changes),
// Unclassified counts, options stay out, My Desk is the viewer's follows, The Floor is the starter set.
// Offline fixtures. Usage: npx tsx script/verify-rotation.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { FilingDoc, FilingSet } from "@shared/schema";
import { tradingFlow } from "@shared/delta";
import { LOW_COVERAGE, UNCLASSIFIED } from "@shared/sectors";
import { MOBILE_MORE, MOBILE_PRIMARY } from "../client/src/lib/nav";
import { coverageLine, heatColumnsOldestFirst, quadrantPoints, rotationIds } from "../shared/rotation";
import { formatMoneyTriplet } from "../shared/charts";
import { FUNDS } from "../shared/sectors";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fw-rotation-"));
process.env.FILING_WATCH_RUNTIME = path.join(tmp, "runtime");
for (const k of ["SUPABASE_URL", "SUPABASE_ANON_KEY", "FILING_WATCH_DB_TOKEN"]) process.env[k] = "";

const { parseFiling } = await import("../server/ingest");
const { scopePath } = await import("../server/ingest");
const { prepareBooks } = await import("../server/research");
const { buildDelta } = await import("../server/delta");
const { rotation, filerInput, sectorNames, clearRotationMemo } = await import("../server/rotation");
const { clearPageCache } = await import("../server/pages");
const { clearSectorMemo } = await import("../server/sectors");
const { classify } = await import("../shared/sectors");
const { sectors } = await import("../server/sectors");

const row = (cusip: string, value: number, shares: number, option = "", name = `CO ${cusip}`, cls = "COM") =>
  `<infoTable><nameOfIssuer>${name}</nameOfIssuer><titleOfClass>${cls}</titleOfClass><cusip>${cusip}</cusip><value>${value}</value><sshPrnamt>${shares}</sshPrnamt><sshPrnamtType>SH</sshPrnamtType>${option ? `<putCall>${option}</putCall>` : ""}</infoTable>`;
const doc = (id: string, period: string, filed: string, rows: string[]): FilingDoc =>
  parseFiling(`<tableEntryTotal>${rows.length}</tableEntryTotal>${rows.join("")}`, { accession: `r-${id}-${period}-${filed}`, period, filed, url: `https://www.sec.gov/Archives/edgar/data/${id}/${period}` });

const TECH = "TECH00001", ENER = "ENER00001", UNKN = "UNKN00001", OPT = "OPT000001";
function fixtureDir(name: string, sets: FilingSet[], cache: Record<string, { sic?: string; sicDescription?: string }>) {
  const dir = path.join(tmp, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync("data/sector-taxonomy.json", path.join(dir, "sector-taxonomy.json"));
  fs.copyFileSync("data/sector-overrides.json", path.join(dir, "sector-overrides.json"));
  fs.writeFileSync(path.join(dir, "sector-cache.json"), JSON.stringify({
    version: 1, updatedAt: "2026-12-01", method: "fixture",
    cusips: Object.fromEntries(Object.entries(cache).map(([cusip, e]) => [cusip, { ...e, checked: "2026-12-01" }])),
    issuers: {},
  }));
  for (const s of sets) fs.writeFileSync(path.join(dir, `${s.id}.json`), JSON.stringify(s));
  return dir;
}
const set = (id: string, name: string, docs: FilingDoc[], cik = id.length.toString().padStart(4, "1")): FilingSet =>
  ({ id, cik, name, observed_at: "2026-11-20T00:00:00Z", docs });

const q1 = "2026-03-31", q2 = "2026-06-30", q3 = "2026-09-30";
const fundA = set("fund-a", "Fund A", [
  doc("a", q1, "2026-05-15", [row(TECH, 8_000, 80), row(ENER, 10_000, 100)]),
  doc("a", q2, "2026-08-14", [row(TECH, 10_000, 100), row(ENER, 10_000, 100), row(UNKN, 1_000, 10), row(OPT, 500, 100, "Call")]),
  doc("a", q3, "2026-11-14", [row(TECH, 18_000, 150), row(ENER, 6_600, 60), row(UNKN, 2_000, 10), row(OPT, 900, 200, "Call", "OPTION CO")]),
], "100001");
const fundB = set("fund-b", "Fund B", [
  doc("b", q2, "2026-08-14", [row(ENER, 3_000, 30), row(UNKN, 500, 5)]),
  doc("b", q3, "2026-11-14", [row(TECH, 4_000, 20, "", "TECH CO"), row(UNKN, 1_600, 8)]),
], "100002");
const cache = {
  [TECH]: { sic: "7372", sicDescription: "Prepackaged software" },
  [ENER]: { sic: "1311", sicDescription: "Crude petroleum and natural gas" },
};
const dir = fixtureDir("books", [fundA, fundB], cache);
clearSectorMemo(); clearPageCache(); clearRotationMemo();

const both = rotation(undefined, dir, { scope: "desk", ids: ["fund-a", "fund-b"], period: q3 });
const techFlow = tradingFlow(100, 150, 10_000, 18_000) + tradingFlow(0, 20, 0, 4_000);
const techValue = (18_000 - 10_000) + (4_000 - 0);
const enerFlow = tradingFlow(100, 60, 10_000, 6_600) + tradingFlow(30, 0, 3_000, 0);
const unknFlow = tradingFlow(10, 10, 1_000, 2_000) + tradingFlow(5, 8, 500, 1_600);
const sector = (id: string) => both.sectors.find((s) => s.id === id)!;

// 1. Two funds, two sectors: net flow is the sum of T1 flows, not the sum of value changes.
{
  assert.equal(sector("technology").flow, techFlow);
  assert.equal(sector("technology").valueChange, techValue);
  assert.notEqual(sector("technology").flow, sector("technology").valueChange);
  assert.equal(sector("energy").flow, enerFlow);
  assert.equal(sector("energy").fundsSelling, 2);
  assert.equal(sector("technology").fundsBuying, 2);
  const ctx = sectors(dir);
  let deltaFlow = 0, deltaValue = 0;
  for (const s of [fundA, fundB]) {
    const pair = buildDelta(prepareBooks([s])[0]!).pairs.find((p) => p.period === q3 && !p.skipped)!;
    for (const r of pair.rows) {
      deltaFlow += r.flow; deltaValue += r.valueChange;
      assert.notEqual(r.cusip, OPT, "option rows never enter the share-book delta");
    }
    for (const r of pair.rows) {
      const hit = classify(ctx, { cusip: r.cusip, name: r.company, securityClass: r.securityClass }).sector;
      const bucket = sector(hit);
      assert.ok(bucket, hit);
    }
  }
  assert.equal(both.sectors.reduce((n, s) => n + s.flow, 0), deltaFlow);
  assert.equal(both.totals.flow, deltaFlow);
  assert.equal(both.totals.valueChange, deltaValue);
  assert.equal(both.totals.flow, techFlow + enerFlow + unknFlow);
}

// 2. Unclassified is present, included in the sum, and counted in coverage.
{
  const u = sector(UNCLASSIFIED);
  assert.ok(u, "Unclassified is a bucket");
  assert.equal(u.flow, unknFlow);
  assert.equal(both.sectors.reduce((n, s) => n + s.flow, 0), both.totals.flow);
  assert.ok(both.coverage.total > both.coverage.classified, "Unclassified value stays in the denominator");
  assert.ok(both.coverage.percent > LOW_COVERAGE && !both.lowCoverage);
  assert.equal(coverageLine(both.coverage.percent), `${both.coverage.percent.toFixed(1)}% of share-book value is classified; the rest is Unclassified.`);
  const drilled = rotation(undefined, dir, { scope: "desk", ids: ["fund-a", "fund-b"], period: q3, sector: UNCLASSIFIED });
  const rowU = drilled.constituents!.rows.find((r) => r.cusip === UNKN)!;
  assert.equal(rowU.flow, unknFlow);
  assert.equal(rowU.added, 1);
  assert.equal(rowU.cut, 0);
  assert.ok(!drilled.constituents!.rows.some((r) => r.cusip === OPT));
}

// 3. A viewer who does not follow a filer does not see that filer's flow. Paused and muted stay off My Desk.
{
  const desk = [{ id: "fund-a", category: "13F" }, { id: "fund-b", category: "13F", paused: true }, { id: "fund-c", category: "13F", muted: true }, { id: "rep", category: "Congress" }];
  assert.deepEqual(rotationIds("desk", desk), ["fund-a"]);
  const onlyA = rotation(undefined, dir, { scope: "desk", ids: rotationIds("desk", desk), period: q3 });
  assert.deepEqual(onlyA.filers.map((f) => f.investorId), ["fund-a"]);
  assert.equal(onlyA.totals.flow, tradingFlow(100, 150, 10_000, 18_000) + tradingFlow(100, 60, 10_000, 6_600));
  const outsider = set("outsider", "Outsider", [
    doc("o", q2, "2026-08-14", [row(TECH, 1_000, 10)]),
    doc("o", q3, "2026-11-14", [row(TECH, 2_000, 20)]),
  ], "100003");
  const file = path.join(scopePath("viewer-a"), "filings", "outsider.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(outsider));
  clearPageCache();
  const custom = [{ id: "outsider", cik: "100003" }];
  const seen = rotation("viewer-a", dir, { scope: "desk", ids: ["outsider"], custom, period: q3 });
  const hidden = rotation("viewer-b", dir, { scope: "desk", ids: ["outsider"], custom, period: q3 });
  assert.equal(seen.totals.flow, tradingFlow(10, 20, 1_000, 2_000));
  assert.equal(hidden.totals.flow, 0);
  assert.equal(hidden.filers.length, 0);
  assert.equal(hidden.notCompared[0]?.reason, "No filings on file for this fund.");
}

// 4. The Floor is the starter 13F set only.
{
  const floorIds = rotationIds("floor", [{ id: "fund-a", category: "13F" }, { id: "outsider", category: "13F" }]);
  assert.ok(!floorIds.includes("fund-a") && !floorIds.includes("outsider"));
  assert.ok(floorIds.length > 0 && floorIds.every((id) => id !== "fund-b"));
  const floor = rotation(undefined, dir, { scope: "floor", ids: floorIds, period: q3 });
  assert.equal(floor.totals.flow, 0, "fixture funds are not part of The Floor");
  assert.ok(floor.filers.every((f) => floorIds.includes(f.investorId)));
  assert.ok(!floor.notCompared.some((n) => n.investorId === "fund-a" || n.investorId === "outsider"));
}

// 5. No compared quarter, and a skipped pair, are explained. Low coverage is a fixture flag.
{
  const mixed = rotation(undefined, dir, { scope: "desk", ids: ["fund-a", "fund-b"], period: q2 });
  assert.deepEqual(mixed.filers.map((f) => f.investorId), ["fund-a"]);
  assert.equal(mixed.totals.flow, tradingFlow(80, 100, 8_000, 10_000) + tradingFlow(0, 10, 0, 1_000));
  assert.equal(mixed.notCompared[0]!.investorId, "fund-b");
  assert.match(mixed.notCompared[0]!.reason, /isn't in yet|older than what's on disk/);
  const q2tech = mixed.history.find((h) => h.period === q2)!;
  assert.equal(q2tech.sectors.technology, tradingFlow(80, 100, 8_000, 10_000));
  assert.equal(q2tech.funds, 1);
  const ackDir = fixtureDir("ack", [JSON.parse(fs.readFileSync("data/ackman.json", "utf8"))], {});
  clearSectorMemo();
  const prepared = prepareBooks([JSON.parse(fs.readFileSync(path.join(ackDir, "ackman.json"), "utf8"))])[0]!;
  const skipped = buildDelta(prepared).pairs.find((p) => p.skipped)!;
  const input = filerInput(prepared, skipped.period, sectors(ackDir), ackDir);
  assert.equal(input.summary, undefined);
  assert.equal(input.reason, skipped.skipped);
  const lowDir = fixtureDir("low", [set("low", "Low coverage", [
    doc("l", q2, "2026-08-14", [row(TECH, 1_000, 10), row(UNKN, 100_000, 100)]),
    doc("l", q3, "2026-11-14", [row(TECH, 1_000, 10), row(UNKN, 100_000, 100)]),
  ], "100004")], cache);
  clearSectorMemo(); clearPageCache();
  const low = rotation(undefined, lowDir, { scope: "desk", ids: ["low"], period: q3 });
  assert.ok(low.lowCoverage, "under 60% of share-book value classified");
  assert.ok(low.coverage.percent < LOW_COVERAGE);
  assert.ok(low.sectors.some((s) => s.id === UNCLASSIFIED));
  const none = rotation(undefined, dir, { scope: "desk", ids: [], period: q3 });
  assert.equal(none.filers.length, 0);
  assert.equal(none.notCompared.length, 0);
  assert.equal(none.totals.flow, 0);
}

// 6. The page exposes the states, and phones keep Sector map under More.
{
  const ui = fs.readFileSync("client/src/components/RotationView.tsx", "utf8");
  for (const id of ["rotation-low-coverage", "rotation-not-compared", "rotation-empty", "rotation-coverage", "rotation-chart", "rotation-constituents"]) {
    assert.ok(ui.includes(id), `missing test id ${id}`);
  }
  assert.equal(ui.includes("live") || ui.includes("real-time") || ui.includes("smart money"), false);
  assert.ok(MOBILE_PRIMARY.includes("Rotation"), "Sectors is a primary phone tab");
  assert.equal(MOBILE_MORE.includes("Rotation" as never), false);
  assert.deepEqual([...MOBILE_PRIMARY], ["Home", "Changes", "Rotation", "Dossiers"]);
  assert.equal(MOBILE_PRIMARY.length, 4, "no extra primary tab");
  const app = fs.readFileSync("client/src/App.tsx", "utf8");
  assert.ok(app.includes('["Rotation", LayoutGrid]'), "desktop rail entry");
  assert.equal(sectorNames(sectors(dir)).technology, "Technology");
}

// 7. Integer-dollar identities, the flow split, and rounding that does not subtract.
{
  assert.equal(both.sectors.reduce((n, s) => n + s.flow, 0), both.totals.flow);
  assert.equal(both.sectors.reduce((n, s) => n + s.buys, 0), both.totals.buys);
  assert.equal(both.sectors.reduce((n, s) => n + s.sells, 0), both.totals.sells);
  assert.equal(both.totals.buys - both.totals.sells, both.totals.flow);
  for (const s of both.sectors) {
    assert.equal(s.opened + s.added + s.exited + s.trimmed, s.flow, `${s.id} split sums to net`);
    assert.equal(s.buys - s.sells, s.flow, `${s.id} buys - sells`);
  }
  const clean = formatMoneyTriplet(104.4e9, 111.6e9);
  assert.equal(clean.footnote, false);
  assert.equal(clean.buys, "$104.4B");
  assert.equal(clean.sells, "$111.6B");
  const messy = formatMoneyTriplet(1.96e9, 0.04e9);
  assert.equal(messy.footnote, true, "one-decimal figures that do not subtract ask for the footnote");
  const quad = quadrantPoints(both.sectors);
  assert.ok(quad.aside.some((s) => s.id === UNCLASSIFIED));
  assert.ok(quad.plotted.every((s) => s.id !== UNCLASSIFIED && s.id !== FUNDS));
  const cols = heatColumnsOldestFirst([
    { period: "2026-09-30" }, { period: "2024-12-31" }, { period: "2025-03-31" }, { period: "2025-06-30" },
    { period: "2025-09-30" }, { period: "2025-12-31" }, { period: "2026-03-31" }, { period: "2026-06-30" },
  ]);
  assert.deepEqual(cols.map((c) => c.period), [...cols.map((c) => c.period)].sort());
  assert.equal(cols.length, 8);
  assert.equal(cols[0]!.period < cols[7]!.period, true);
}

console.log("verify-rotation: PASS (sector flows match the holdings delta, Unclassified included, desk isolation, Floor is the starter set, options excluded, low coverage and no compared quarter, split sums, triplet footnote, 8-column order)");
