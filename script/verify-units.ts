// Dropped-row counts and 13F value units. Usage: npx tsx script/verify-units.ts
// SEC: reports filed on or after 2023-01-03 state value in whole dollars; earlier reports used thousands.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import type { FilingDoc, FilingSet } from "@shared/schema";
import { parseFiling, valueScaleFor } from "../server/ingest";
import { loadResearch } from "../server/research";
import { floorInvestors } from "../shared/follows";

const row = (cusip: string, value: number, shares: number, unit = "SH", option = "") =>
  `<infoTable><nameOfIssuer>CO ${cusip}</nameOfIssuer><titleOfClass>COM</titleOfClass><cusip>${cusip}</cusip><value>${value}</value><sshPrnamt>${shares}</sshPrnamt><sshPrnamtType>${unit}</sshPrnamtType>${option ? `<putCall>${option}</putCall>` : ""}</infoTable>`;
const table = (rows: string[], total = rows.length) => `<tableEntryTotal>${total}</tableEntryTotal>${rows.join("")}`;
const meta = (period: string, filed: string) => ({ accession: `u-${period}-${filed}`, period, filed, url: `https://www.sec.gov/units/${period}` });

// 1. Row breakdown: SH shares, SH options, PRN bonds and PRN options all counted
const mixed = parseFiling(table([row("AAA000001", 100, 10), row("AAA000001", 5, 10, "SH", "Call"), row("BND000001", 900, 1000, "PRN"), row("CNV000001", 50, 100, "PRN", "Put")]), meta("2026-09-30", "2026-11-14"));
assert.deepEqual(mixed.rowCounts, { shares: 1, options: 1, other: 2 });
assert.equal(mixed.rows.length + (mixed.optionRows || []).length + mixed.rowCounts!.other, mixed.reportedCount);
// still fails on count mismatch and invalid fields
assert.throws(() => parseFiling(table([row("AAA000001", 100, 10)], 2), meta("2026-09-30", "2026-11-14")));
assert.throws(() => parseFiling(table([row("", 100, 10)]), meta("2026-09-30", "2026-11-14")));
assert.throws(() => parseFiling(table([row("AAA000001", Number.NaN, 10)]), meta("2026-09-30", "2026-11-14")));

// 2. Value scale follows the filing date, not the period (Q4 2022 reports filed in Feb 2023 are in dollars)
assert.equal(valueScaleFor("2022-11-14"), 1000);
assert.equal(valueScaleFor("2023-01-02"), 1000);
assert.equal(valueScaleFor("2023-01-03"), 1);
assert.equal(parseFiling(table([row("AAA000001", 1, 1)]), meta("2022-09-30", "2022-11-14")).valueScale, 1000);
assert.equal(parseFiling(table([row("AAA000001", 1, 1)]), meta("2022-12-31", "2023-02-14")).valueScale, 1);

// 3. Pre-2023 fixture: thousands converted to dollars; a mixed Q3 2022 (thousands) vs Q4 2022 (dollars) pair compares correctly
const doc = (period: string, filed: string, rows: string[]): FilingDoc => { const d = parseFiling(table(rows), meta(period, filed)); delete d.valueScale; return d; }; // stored without valueScale, like older files
const set: FilingSet = { id: "old", cik: "9", name: "Pre-2023 fixture", observed_at: "2023-02-20T00:00:00Z", docs: [
  doc("2022-06-30", "2022-08-15", [row("FILLER001", 9_000, 1_000_000), row("AAA000001", 1_000, 10_000)]),
  // $1,000k = $1,000,000 at $100/share -> same price next quarter
  doc("2022-09-30", "2022-11-14", [row("FILLER001", 9_000, 1_000_000), row("AAA000001", 2_000, 20_000)]),
  doc("2022-12-31", "2023-02-14", [row("FILLER001", 9_000_000, 1_000_000), row("AAA000001", 3_000_000, 30_000), row("NEW000001", 500_000, 5_000)]),
] };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-units-"));
fs.writeFileSync(path.join(dir, "old.json"), JSON.stringify(set));
const d = loadResearch(undefined, dir);
const aaa = d.moves.find((m) => m.cusip === "AAA000001")!;
assert.equal(d.period, "2022-12-31");
assert.ok(aaa, "AAA move");
assert.equal(aaa.kind, "Addition");
// weights: 2,000k/(11,000k) before; 3,000,000/12,500,000 after
assert.equal(Number(aaa.weightBefore.toFixed(2)), Number((2_000 / 11_000 * 100).toFixed(2)));
assert.equal(Number(aaa.weightAfter.toFixed(2)), 24);
const nw = d.moves.find((m) => m.cusip === "NEW000001")!;
assert.equal(nw.kind, "New position");
const cov = d.coverage.find((c) => c.investorId === "old")!;
assert.deepEqual(cov.filings.map((f) => f.valueScale), [1000, 1000, 1]);
assert.deepEqual(cov.filings[0].rows, { shares: 2, options: 0, other: 0 });
assert.equal(aaa.sources.find((s) => s.url.endsWith("2022-09-30"))!.valueScale, 1000);
// selecting Q3 2022 compares two thousands-denominated filings with no 1000x jump in weights
const q3 = loadResearch(undefined, dir, { period: "2022-09-30" });
const aaaQ3 = q3.moves.find((m) => m.cusip === "AAA000001")!;
assert.equal(Number(aaaQ3.weightBefore.toFixed(2)), 10);
assert.equal(Number(aaaQ3.weightAfter.toFixed(2)), Number((2_000 / 11_000 * 100).toFixed(2)));

// 4. Duquesne and Baupost resolve to thousands. Every other starter stays in dollars.
const live = loadResearch(undefined, "data");
const starterIds = new Set(floorInvestors().filter((i) => i.category === "13F").map((i) => i.id));
const thousandsIds = new Set(["druckenmiller", "klarman"]);
for (const c of live.coverage.filter((c) => starterIds.has(c.investorId))) {
  for (const f of c.filings) {
    assert.equal(f.valueScale, thousandsIds.has(c.investorId) ? 1000 : 1, `${c.investorId} ${f.period}`);
  }
}
const raw = JSON.parse(fs.readFileSync("data/buffett.json", "utf8")) as FilingSet;
const latest = raw.docs.filter((x) => !x.amendmentType).sort((a, b) => b.period.localeCompare(a.period))[0];
const total = latest.rows.reduce((t, r) => t + r.value, 0);
const bm = live.moves.find((m) => m.investorId === "buffett" && m.weightAfter > 0 && m.period === latest.period);
assert.ok(bm, "need a Buffett move with a current weight");
const r = latest.rows.filter((x) => x.cusip === bm!.cusip).reduce((t, x) => t + x.value, 0);
assert.ok(Math.abs(bm!.weightAfter - r / total * 100) < 1e-9, "2026 weight must equal raw dollars / raw total");
console.log("verify-units: PASS (row breakdown, validation failures, filing-date value scale, pre-2023 thousands fixture, mixed Q3/Q4 2022 pair, 2026 not rescaled)");
