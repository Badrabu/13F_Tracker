// Holdings delta (T1): trading flow vs reported value change, options excluded, value scale, the Ackman Q1 skip,
// review reasons, and the per-filer cache. Offline: stored data and fixtures in a temp runtime.
// Usage: npx tsx script/verify-delta.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { FilingDoc, FilingSet } from "@shared/schema";
import { holdingsDelta, tradingFlow, deltaTotals, type DeltaHolding } from "@shared/delta";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fw-delta-"));
process.env.FILING_WATCH_RUNTIME = path.join(tmp, "runtime");
for (const k of ["SUPABASE_URL", "SUPABASE_ANON_KEY", "FILING_WATCH_DB_TOKEN"]) process.env[k] = "";
const { parseFiling } = await import("../server/ingest");
const { loadResearch, loadSets, prepareBooks } = await import("../server/research");
const { buildDelta, deltaFor, deltaFile, sharedDeltaFile, clearDeltaMemo } = await import("../server/delta");
const { sweepCold, syncFollows, writeShared, readRegistry } = await import("../server/follows");

const book = (rows: [string, number, number][]) => new Map<string, DeltaHolding>(rows.map(([c, shares, value]) => [c, { name: `CO ${c}`, class: "COM", shares, value }]));
const close = (a: number, b: number) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b));

// 1. Unchanged shares, different reported value: flow 0, value change not 0.
{
  const [r] = holdingsDelta(book([["AAA000001", 100, 12_000]]), book([["AAA000001", 100, 10_000]]));
  assert.equal(r!.kind, "Unchanged");
  assert.equal(r!.flow, 0);
  assert.equal(r!.valueChange, 2_000);
}
// 2. Shares up and implied price up: flow is the share change at this quarter's implied price, not the value change.
{
  const [r] = holdingsDelta(book([["AAA000001", 150, 18_000]]), book([["AAA000001", 100, 10_000]]));
  assert.equal(r!.kind, "Addition");
  assert.equal(r!.impliedPriceBefore, 100);
  assert.equal(r!.impliedPriceAfter, 120);
  assert.equal(r!.flow, 50 * 120);
  assert.equal(r!.valueChange, 8_000);
  assert.notEqual(r!.flow, r!.valueChange);
  const [cut] = holdingsDelta(book([["AAA000001", 60, 6_600]]), book([["AAA000001", 100, 10_000]]));
  assert.equal(cut!.kind, "Reduction");
  assert.ok(close(cut!.flow, -40 * 110));
}
// 3. New position and full exit.
{
  const rows = holdingsDelta(book([["NEW000001", 10, 5_000]]), book([["OUT000001", 20, 7_000]]));
  const nw = rows.find((r) => r.cusip === "NEW000001")!, out = rows.find((r) => r.cusip === "OUT000001")!;
  assert.equal(nw.kind, "New position"); assert.equal(nw.flow, 5_000); assert.equal(nw.impliedPriceBefore, null);
  assert.equal(out.kind, "Full exit"); assert.equal(out.flow, -7_000); assert.equal(out.impliedPriceAfter, null);
  assert.equal(tradingFlow(0, 0, 0, 0), 0);
  const t = deltaTotals(rows);
  assert.equal(t.flow, -2_000); assert.equal(t.buys, 5_000); assert.equal(t.sells, 7_000);
}

// Fixture filings through the real parser and book builder.
const row = (cusip: string, value: number, shares: number, option = "", name = `CO ${cusip}`) =>
  `<infoTable><nameOfIssuer>${name}</nameOfIssuer><titleOfClass>COM</titleOfClass><cusip>${cusip}</cusip><value>${value}</value><sshPrnamt>${shares}</sshPrnamt><sshPrnamtType>SH</sshPrnamtType>${option ? `<putCall>${option}</putCall>` : ""}</infoTable>`;
const doc = (period: string, filed: string, rows: string[], extra: Partial<FilingDoc> = {}): FilingDoc =>
  ({ ...parseFiling(`<tableEntryTotal>${rows.length}</tableEntryTotal>${rows.join("")}`, { accession: `d-${period}-${filed}`, period, filed, url: `https://www.sec.gov/delta/${period}` }), ...extra });

// 4. Option-only CUSIPs are not in the share-book delta.
{
  const set: FilingSet = { id: "opt", cik: "11", name: "Options fixture", observed_at: "2026-11-20T00:00:00Z", docs: [
    doc("2026-06-30", "2026-08-14", [row("AAA000001", 1_000, 10), row("OPT000001", 500, 100, "Call")]),
    doc("2026-09-30", "2026-11-14", [row("AAA000001", 1_200, 10), row("OPT000001", 900, 200, "Call"), row("PUT000001", 300, 50, "Put")]),
  ] };
  const d = buildDelta(prepareBooks([set])[0]!);
  assert.equal(d.pairs.length, 1);
  assert.deepEqual(d.pairs[0]!.rows.map((r) => r.cusip), ["AAA000001"]);
  assert.equal(d.pairs[0]!.totals.flow, 0, "unchanged shares, no option flow");
}
// 5. Pre-2023 thousands: delta dollars match research weights (same valueScale / inDollars path).
{
  const strip = (d: FilingDoc) => { delete d.valueScale; return d; };
  const set: FilingSet = { id: "old", cik: "9", name: "Pre-2023 fixture", observed_at: "2023-02-20T00:00:00Z", docs: [
    strip(doc("2022-09-30", "2022-11-14", [row("FILLER001", 9_000, 1_000_000), row("AAA000001", 2_000, 20_000)])),
    strip(doc("2022-12-31", "2023-02-14", [row("FILLER001", 9_000_000, 1_000_000), row("AAA000001", 3_000_000, 30_000), row("NEW000001", 500_000, 5_000)])),
  ] };
  const dir = fs.mkdtempSync(path.join(tmp, "old-"));
  fs.writeFileSync(path.join(dir, "old.json"), JSON.stringify(set));
  const pair = buildDelta(prepareBooks(loadSets(undefined, dir).sets)[0]!).pairs[0]!;
  const aaa = pair.rows.find((r) => r.cusip === "AAA000001")!;
  assert.equal(aaa.valueBefore, 2_000_000, "thousands scaled to dollars");
  assert.equal(aaa.valueAfter, 3_000_000);
  assert.equal(aaa.impliedPriceBefore, 100);
  assert.equal(aaa.flow, 10_000 * 100);
  const filler = pair.rows.find((r) => r.cusip === "FILLER001")!;
  assert.equal(filler.flow, 0); assert.equal(filler.valueChange, 0);
  const m = loadResearch(undefined, dir).moves.find((x) => x.cusip === "AAA000001")!;
  assert.ok(close(m.weightBefore, (aaa.valueBefore / pair.totals.valueBefore) * 100));
  assert.ok(close(m.weightAfter, (aaa.valueAfter / pair.totals.valueAfter) * 100));
}
// 6. The Ackman Q1-scope pair is skipped exactly like The Moves; the later pair is compared.
{
  const x = prepareBooks(loadSets(undefined, "data").sets).find((p) => p.s.id === "ackman")!;
  const d = buildDelta(x);
  const q1 = d.pairs.find((p) => p.previousPeriod.endsWith("-03-31"))!;
  assert.ok(q1?.skipped, "Q2 vs Q1 is skipped");
  assert.equal(q1.rows.length, 0); assert.equal(q1.totals.flow, 0);
  const research = loadResearch(undefined, "data", { period: q1.period });
  assert.equal(research.coverage.find((c) => c.investorId === "ackman")?.reason, q1.skipped);
  assert.ok(!research.moves.some((m) => m.investorId === "ackman"));
  const later = d.pairs.find((p) => !p.skipped)!;
  assert.ok(later.rows.length > 0, "later Ackman pair compared");
}
// 7. Review reasons copied from The Moves (split and identifier change), never invented.
{
  const set: FilingSet = { id: "split", cik: "12", name: "Split fixture", observed_at: "2026-11-20T00:00:00Z", docs: [
    doc("2026-06-30", "2026-08-14", [row("SPL000001", 10_000, 100), row("OLD000001", 5_000, 50, "", "SAME CO")]),
    doc("2026-09-30", "2026-11-14", [row("SPL000001", 10_100, 400), row("NEW000009", 5_000, 50, "", "SAME CO")]),
  ] };
  const dir = fs.mkdtempSync(path.join(tmp, "split-"));
  fs.writeFileSync(path.join(dir, "split.json"), JSON.stringify(set));
  const pair = buildDelta(prepareBooks(loadSets(undefined, dir).sets)[0]!).pairs[0]!;
  const moves = loadResearch(undefined, dir).moves;
  for (const c of ["SPL000001", "OLD000001", "NEW000009"]) {
    const r = pair.rows.find((x) => x.cusip === c)!, m = moves.find((x) => x.cusip === c)!;
    assert.ok(r.reviewReasons?.length, `${c} flagged`);
    assert.deepEqual(r.reviewReasons, m.reviewReasons, `${c} same reasons as The Moves`);
  }
  assert.equal(pair.rows.find((x) => x.cusip === "SPL000001")!.flow, 300 * (10_100 / 400), "flow stays the documented rule, no split adjustment");
}
// 8. Real books: share-book totals reconcile with prepareBooks for every compared pair.
{
  const prepared = prepareBooks(loadSets(undefined, "data").sets);
  for (const x of prepared) {
    if (!x.books) continue;
    const d = buildDelta(x);
    assert.equal(d.pairs.length, x.books.length - 1, `${x.s.id} pairs`);
    for (const [i, p] of d.pairs.entries()) {
      if (p.skipped) continue;
      assert.ok(close(p.totals.valueAfter, x.books[i]!.total), `${x.s.id} ${p.period} valueAfter = book total`);
      assert.ok(close(p.totals.valueBefore, x.books[i + 1]!.total), `${x.s.id} ${p.period} valueBefore = prior book total`);
      assert.ok(close(p.totals.flow, p.rows.reduce((t, r) => t + r.flow, 0)));
      for (const r of p.rows) if (r.sharesBefore === r.sharesAfter) assert.equal(r.flow, 0);
    }
  }
}
// 9. Cache: built-in beside data/<id>.json, custom per CIK beside the shared cache, rebuilt on change, dropped when cold.
{
  const dataDir = fs.mkdtempSync(path.join(tmp, "data-"));
  fs.copyFileSync("data/leopold.json", path.join(dataDir, "leopold.json"));
  clearDeltaMemo();
  const x = prepareBooks(loadSets(undefined, dataDir).sets)[0]!;
  const first = deltaFor(x, dataDir);
  assert.equal(deltaFile(x.s, dataDir), path.resolve(dataDir, "deltas", "leopold.json"));
  assert.ok(fs.existsSync(path.resolve(dataDir, "deltas", "leopold.json")));
  clearDeltaMemo();
  assert.equal(deltaFor(x, dataDir).builtAt, first.builtAt, "read back from disk, not rebuilt");
  const amended: FilingSet = { ...x.s, docs: x.s.docs.map((d, i) => (i === 0 ? { ...d, filed: "2099-01-01" } : d)) };
  const rebuilt = deltaFor(prepareBooks([amended])[0]!, dataDir);
  assert.notEqual(rebuilt.fingerprint, first.fingerprint, "changed filings, new fingerprint");

  const lilu = JSON.parse(fs.readFileSync("data/lilu.json", "utf8")) as FilingSet;
  const custom: FilingSet = { ...lilu, id: "cik-777", cik: "777", name: "QA Custom LP" };
  await writeShared("777", custom);
  const viewer = prepareBooks([{ ...custom, id: "custom-1" }])[0]!;
  deltaFor(viewer, dataDir);
  assert.ok(fs.existsSync(sharedDeltaFile("777")), "one shared delta per CIK");
  const visitors = fs.existsSync(path.join(tmp, "runtime", "visitors")) ? fs.readdirSync(path.join(tmp, "runtime", "visitors")) : [];
  assert.equal(visitors.length, 0, "no per-viewer delta copies");
  await syncFollows("viewer-a", { investors: [{ id: "custom-1", name: "QA", firm: "QA", category: "13F", url: "https://www.sec.gov/cgi-bin/browse-edgar?CIK=777", priority: false, paused: false, muted: false, removed: false }], settings: { minChange: 0, minWeight: 0, includeNew: true, includeExits: true }, saved: [], mutedSecurities: [] });
  await syncFollows("viewer-a", { investors: [], settings: { minChange: 0, minWeight: 0, includeNew: true, includeExits: true }, saved: [], mutedSecurities: [] }, new Date("2026-01-01T00:00:00Z"));
  assert.ok(readRegistry().filers["777"]?.zeroSince);
  const cleared = await sweepCold(new Date("2027-06-01T00:00:00Z"));
  assert.deepEqual(cleared, ["777"]);
  assert.ok(!fs.existsSync(sharedDeltaFile("777")), "cold sweep deletes the delta");
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log("verify-delta: PASS (unchanged shares = 0 flow, implied-price flow, new/exit, options excluded, pre-2023 scale, Ackman Q1 skip, review reasons, book totals reconcile, cache per filer, cold sweep)");
