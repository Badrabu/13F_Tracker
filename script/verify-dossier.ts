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
fs.rmSync(tmp, { recursive: true, force: true });
console.log("verify-dossier: PASS (top 10 by value, weights over share book, previous weight, options excluded, retained quarters, period selection, unknown filer, viewer isolation)");
