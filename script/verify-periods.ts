// Mixed-period fixture: one filer has reported the newest quarter, another hasn't yet.
// Checks the default period, the "Awaiting filing" status, the quarter picker list,
// selecting an older quarter, and the 8-quarter retention cap. Usage: npx tsx script/verify-periods.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import type { FilingDoc, FilingSet, Holding } from "@shared/schema";
import { loadResearch, RETAINED_QUARTERS } from "../server/research";

const h = (cusip: string, shares: number): Holding => ({ name: `CO ${cusip}`, class: "COM", cusip, shares, value: shares * 10, option: "", unit: "SH" });
const doc = (period: string, rows: Holding[]): FilingDoc => ({ accession: `fx-${period}`, period, filed: period, url: `https://www.sec.gov/fixture/${period}`, amendmentType: "", reportedCount: rows.length, parsedCount: rows.length, rows, optionRows: [] });
const filler = h("FILLER001", 1_000_000);
// Each quarter adds a brand-new position so every pair produces a "New position" move we can track.
const set = (id: string, periods: string[]): FilingSet => ({ id, cik: id, name: id, observed_at: "2026-12-01T00:00:00Z",
  docs: periods.map((p, i) => doc(p, [filler, ...periods.slice(0, i + 1).map((q) => h(`${id.toUpperCase()}${q.slice(0, 4)}${q.slice(5, 7)}`.padEnd(9, "0"), 100_000))])) });
const sets = [
  set("a", ["2026-06-30", "2026-09-30", "2026-12-31"]),
  set("b", ["2026-03-31", "2026-06-30", "2026-09-30"]),
  set("c", ["2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"]),
  set("e", ["2024-09-30", "2024-12-31", "2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"]),
];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-periods-"));
for (const s of sets) fs.writeFileSync(path.join(dir, `${s.id}.json`), JSON.stringify(s));
const cov = (d: ReturnType<typeof loadResearch>, id: string) => d.coverage.find((c) => c.investorId === id)!;

// 1. Default = newest quarter any filer has compared (Q4 2026)
const d = loadResearch(undefined, dir);
assert.equal(d.period, "2026-12-31");
assert.equal(d.previousPeriod, "2026-09-30");
assert.equal(cov(d, "a").status, "Compared");
assert.equal(cov(d, "b").status, "Awaiting filing");
assert.equal(cov(d, "b").comparedThrough, "2026-09-30");
assert.match(cov(d, "b").reason, /45 days/);
assert.equal(d.moves.some((m) => m.investorId === "b" || m.investorId === "c"), false, "filers awaiting a filing must not leak older moves");
assert.ok(d.moves.every((m) => m.period === "2026-12-31"));

// 2. Picker lists comparable periods. Eight quarters are kept, so E's oldest filing is outside the window.
assert.equal(RETAINED_QUARTERS, 8);
assert.deepEqual(d.periods!.slice(0, 4), ["2026-12-31", "2026-09-30", "2026-06-30", "2026-03-31"]);
assert.ok(d.periods!.includes("2026-03-31"));
assert.ok(!d.periods!.includes("2024-09-30"), "the ninth quarter on disk is not kept");
assert.ok(!d.moves.some((m) => m.previousPeriod === "2024-09-30"));

// 3. Selecting Q3 compares all three filers against Q2
const q3 = loadResearch(undefined, dir, { period: "2026-09-30" });
assert.equal(q3.period, "2026-09-30");
assert.equal(q3.previousPeriod, "2026-06-30");
for (const id of ["a", "b", "c"]) assert.equal(cov(q3, id).status, "Compared", id);
assert.ok(q3.moves.every((m) => m.period === "2026-09-30" && m.previousPeriod === "2026-06-30"));

// 4. Q2: A has no older quarter -> Not retained; B and C compare
const q2 = loadResearch(undefined, dir, { period: "2026-06-30" });
assert.equal(cov(q2, "a").status, "Not retained");
assert.equal(cov(q2, "b").status, "Compared");
assert.equal(cov(q2, "c").status, "Compared");
// C's retained window is Q1..Q3, so the Q4 2025 filing is never used as a baseline
assert.ok(!q2.moves.some((m) => m.previousPeriod === "2025-12-31"));

// 5. Unknown or invalid period falls back to the default
assert.equal(loadResearch(undefined, dir, { period: "2019-12-31" }).period, "2026-12-31");

// 6. Active list: if only B and C are being watched, the default is Q3 (no one awaits a filing)
const bc = loadResearch(undefined, dir, { active: ["b", "c"] });
assert.equal(bc.period, "2026-09-30");
assert.equal(cov(bc, "b").status, "Compared");

console.log("verify-periods: PASS (default period, Awaiting filing, picker list, older quarter, retention window, active filter)");
