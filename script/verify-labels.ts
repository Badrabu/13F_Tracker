// Fixture tests for move labels, option labels and the reported-long-underlying heuristic.
// Runs loadResearch end-to-end against a temporary data directory, so amendment handling
// (RESTATEMENT, NEW HOLDINGS) is exercised exactly as in production. Usage: npx tsx script/verify-labels.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import type { FilingDoc, FilingSet, Holding } from "@shared/schema";
import { loadResearch } from "../server/research";

const h = (cusip: string, shares: number, value = shares * 10, option = ""): Holding => ({ name: `CO ${cusip}`, class: "COM", cusip, shares, value, option, unit: "SH" });
const doc = (period: string, filed: string, rows: Holding[], optionRows: Holding[] = [], amendmentType = ""): FilingDoc => ({
  accession: `${period}-${filed}-${amendmentType || "orig"}`, period, filed, url: `https://www.sec.gov/fixture/${period}`, amendmentType,
  reportedCount: rows.length + optionRows.length, parsedCount: rows.length + optionRows.length, rows, optionRows,
});
const filler = h("FILLER001", 1_000_000);
const sets: FilingSet[] = [
  { id: "leo", cik: "1", name: "Leopold-style fixture", observed_at: "2026-11-30T00:00:00Z", docs: [
    doc("2026-03-31", "2026-05-15", [filler, h("BE0000001", 6_485_408), h("XYZ000001", 1000)]),
    doc("2026-06-30", "2026-08-14", [filler, h("BE0000001", 6_272_808), h("XYZ000001", 1000)], [h("BE0000001", 145_800, 1, "Call")]),
    doc("2026-09-30", "2026-11-14", [filler], [h("BE0000001", 1_405_000, 1, "Call"), h("XYZ000001", 800, 1, "Call")]),
  ] },
  { id: "cuts", cik: "2", name: "Reduction fixture", observed_at: "2026-11-30T00:00:00Z", docs: [
    doc("2026-06-30", "2026-08-14", [filler, h("AAA000001", 1000), h("BBB000001", 1000), h("QQQ000001", 500)]),
    doc("2026-09-30", "2026-11-14", [filler, h("AAA000001", 500), h("BBB000001", 800), h("QQQ000001", 500)], [h("PPP000001", 500, 1, "Put"), h("QQQ000001", 200, 1, "Put")]),
  ] },
  { id: "amend", cik: "3", name: "Amendment fixture", observed_at: "2026-11-30T00:00:00Z", docs: [
    doc("2026-06-30", "2026-08-14", [filler, h("CCC000001", 200)]),
    doc("2026-09-30", "2026-11-14", [filler, h("CCC000001", 100)]),
    doc("2026-09-30", "2026-11-20", [filler, h("CCC000001", 300)], [], "RESTATEMENT"),
    doc("2026-09-30", "2026-11-25", [h("DDD000001", 400)], [], "NEW HOLDINGS"),
  ] },
];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-labels-"));
for (const s of sets) fs.writeFileSync(path.join(dir, `${s.id}.json`), JSON.stringify(s));
const d = loadResearch(undefined, dir);
const move = (inv: string, cusip: string) => { const m = d.moves.find((x) => x.investorId === inv && x.cusip === cusip); assert.ok(m, `missing move ${inv}/${cusip}`); return m!; };
const opt = (inv: string, cusip: string) => { const m = d.options!.find((b) => b.investorId === inv)?.moves.find((x) => x.cusip === cusip); assert.ok(m, `missing option move ${inv}/${cusip}`); return m!; };

// 1. Leopold-style Bloom Energy: shares fully exited, calls grew but far less than shares sold
const be = move("leo", "BE0000001");
assert.equal(be.kind, "Full exit");
assert.equal(be.label, "Shares exited; calls still reported");
assert.deepEqual(be.exposure, { previous: { shares: 6_272_808, calls: 145_800, puts: 0, net: 6_418_608 }, current: { shares: 0, calls: 1_405_000, puts: 0, net: 1_405_000 } });
assert.equal(opt("leo", "BE0000001").label, "Calls increased; shares exited");
// comparable call increase (800 calls vs 1000 shares exited) gets its own wording; never "converted"
assert.equal(move("leo", "XYZ000001").label, "Shares exited; calls increased by a comparable amount");
assert.equal(opt("leo", "XYZ000001").label, "Calls added; shares exited");
assert.ok(!d.moves.some((m) => /→|convert/i.test(m.label || "")), "labels must not imply a conversion");

// 2. Large reduction vs trim (30% threshold)
assert.match(move("cuts", "AAA000001").label!, /^Reduction \(still [\d.]+% \/ #\d+\)$/);
assert.match(move("cuts", "BBB000001").label!, /^Trim \(still [\d.]+% \/ #\d+ holding\)$/);

// 3. Puts with no stock vs puts alongside shares
assert.equal(opt("cuts", "PPP000001").label, "Puts added");
assert.equal(opt("cuts", "QQQ000001").label, "Puts added (shares or calls also reported)");
assert.equal(d.moves.some((m) => m.cusip === "PPP000001"), false, "put-only line must not appear as a share move");
assert.equal(d.moves.some((m) => m.cusip === "QQQ000001"), false, "unchanged shares produce no share move");

// 4. RESTATEMENT replaces the original Q3 table: 200 -> 300 (not 200 -> 100)
const ccc = move("amend", "CCC000001");
assert.equal(ccc.kind, "Addition");
assert.equal(ccc.current, 300);
assert.equal(ccc.label, "Addition");
// 5. NEW HOLDINGS appends rows to the restated table
const ddd = move("amend", "DDD000001");
assert.equal(ddd.kind, "New position");
assert.equal(ddd.current, 400);
assert.equal(d.coverage.find((c) => c.investorId === "amend")?.status, "Compared");

fs.rmSync(dir, { recursive: true, force: true });
console.log("PASS: Bloom-style exit with calls, comparable calls, reduction vs trim, puts with/without stock, RESTATEMENT, NEW HOLDINGS, exposure math.");
