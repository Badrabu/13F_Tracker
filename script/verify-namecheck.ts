// v1.12 Name Check: every fund's shares and options at one exact CUSIP. Offline (stored data, temp runtime).
// Usage: npx tsx script/verify-namecheck.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fw-name-"));
process.env.FILING_WATCH_RUNTIME = path.join(tmp, "runtime");
for (const k of ["SUPABASE_URL", "SUPABASE_ANON_KEY", "FILING_WATCH_DB_TOKEN"]) process.env[k] = "";
const { nameCheck, CUSIP_RE } = await import("../server/pages");
const { tradingFlow } = await import("../shared/delta");
const { loadResearch } = await import("../server/research");
const { nameStatus, moveId, qualifies } = await import("../shared/pages");
const { initialState } = await import("../shared/seed");
const { floorInvestors } = await import("../shared/follows");
const settings = initialState.settings;
const research = loadResearch(undefined);
const moveFor = (id: string, cusip: string) => research.moves.find((m) => m.id === moveId(id, cusip, research.period));
const starter = new Set(floorInvestors().filter((i) => i.category === "13F").map((i) => i.id));

// Microsoft: a mix of statuses across the six starter funds. Added funds may hold it too.
const all = nameCheck(undefined, "594918104");
assert.equal(all.company, "Microsoft Corp");
assert.equal(all.securityClass, "COM");
const n = { ...all, rows: all.rows.filter((r) => starter.has(r.investorId)) };
assert.deepEqual(n.rows.map((r) => r.investorId).sort(), ["ackman", "cohen", "griffin", "loeb", "tepper", "wood"]);
for (let i = 1; i < n.rows.length; i++) assert.ok(Math.max(n.rows[i - 1].value, n.rows[i - 1].previousValue) >= Math.max(n.rows[i].value, n.rows[i].previousValue), "rows sorted by size");
const status = Object.fromEntries(n.rows.map((r) => [r.investorId, nameStatus(r, moveFor(r.investorId, n.cusip), settings)]));
assert.equal(status.griffin.key, "added");
assert.equal(status.ackman.key, "cut");
assert.equal(status.loeb.key, "new");
assert.equal(status.tepper.key, "none");
assert.equal(status.wood.key, "held", "a change under the thresholds shows as HELD");
assert.match(status.wood.detail!, /shares, below your thresholds$/);
// The chip agrees with the move in The Moves whenever one qualifies.
for (const r of n.rows) {
  const m = moveFor(r.investorId, n.cusip);
  if (m && qualifies(m, settings) && r.previousShares && r.shares) assert.ok(["added", "cut"].includes(status[r.investorId].key), `${r.investorId} matches its move`);
}
// History: one point per retained quarter, oldest first, matching the shown quarter's shares.
for (const r of n.rows) {
  assert.ok(r.history.length >= 2 && r.history.length <= 3, `${r.investorId} history length`);
  for (let i = 1; i < r.history.length; i++) assert.ok(r.history[i - 1].period < r.history[i].period, "history oldest first");
  if (r.compared) assert.equal(r.history.find((h) => h.period === r.period)!.shares, r.shares);
  assert.match(r.url, /^https:\/\/www\.sec\.gov\//);
}
// Options sit apart from shares.
const griffin = n.rows.find((r) => r.investorId === "griffin")!;
assert.ok(griffin.calls > 0 && griffin.puts > 0, "Griffin has calls and puts at Microsoft");
assert.ok(griffin.shares !== griffin.calls, "share count isn't mixed with option count");
// Synthetic statuses: below-threshold NEW and EXITED still show, with a note.
const base = { ...griffin, compared: true, calls: 0, puts: 0, previousCalls: 0, previousPuts: 0 };
const weak = { relevance: 0.1, kind: "New position", change: 0 } as any;
assert.deepEqual([nameStatus({ ...base, previousShares: 0, shares: 10 }, weak, settings).key, nameStatus({ ...base, previousShares: 0, shares: 10 }, weak, settings).detail], ["new", "below your thresholds"]);
assert.equal(nameStatus({ ...base, previousShares: 10, shares: 0 }, { ...weak, kind: "Full exit" }, settings).key, "exited");
assert.equal(nameStatus({ ...base, previousShares: 10, shares: 10 }, undefined, settings).key, "held");
assert.equal(nameStatus({ ...base, compared: false }, undefined, settings).key, "not-compared");
assert.equal(nameStatus({ ...base, previousShares: 0, shares: 0, calls: 5 }, undefined, settings).detail, "options only, see below");
// Exact CUSIP: Alphabet's classes stay separate and are listed as related.
const a = nameCheck(undefined, "02079k305");
assert.equal(a.cusip, "02079K305", "CUSIP uppercased");
assert.ok(a.related.length > 0, "Alphabet has related classes");
for (const x of a.related) { assert.notEqual(x.cusip, a.cusip); assert.equal(x.cusip.slice(0, 6), "02079K"); }
const other = nameCheck(undefined, a.related[0].cusip);
assert.ok(other.related.some((x) => x.cusip === a.cusip), "relation is two-way");
// Unknown CUSIP: empty, not an error. Format check.
const none = nameCheck(undefined, "000000000");
assert.equal(none.rows.length, 0);
assert.equal(none.company, "");
assert.equal(none.sector.id, "unclassified", "an unmapped CUSIP is Unclassified, not a guessed sector");
assert.equal(Object.hasOwn(none, "ticker"), false, "no ticker is attached when nothing maps this CUSIP");
// Flow on every compared row is the holdings-delta rule, and the chart's selected quarter sums those flows.
{
  let chart = 0;
  for (const r of n.rows) {
    assert.equal(typeof r.history[0]?.value, "number", "history carries reported value so flow can be rebuilt");
    if (!r.compared) { assert.equal(r.flow, null); continue; }
    assert.equal(r.flow, tradingFlow(r.previousShares, r.shares, r.previousValue, r.value));
    assert.equal(r.valueChange, r.value - r.previousValue);
    const before = r.history.find((h) => h.period === r.previousPeriod), after = r.history.find((h) => h.period === r.period);
    chart += tradingFlow(before!.shares, after!.shares, before!.value, after!.value);
  }
  assert.equal(chart, n.rows.reduce((s, r) => s + (r.flow || 0), 0), "net-flow chart total equals the sum of visible funds' flows");
  const changed = n.rows.find((r) => r.compared && r.shares !== r.previousShares);
  assert.ok(changed && changed.flow !== changed.valueChange, "a share change is not reported as the value change");
}
const ui = fs.readFileSync("client/src/components/Pages.tsx", "utf8");
for (const id of ["name-check", "name-heat", "name-evidence", "name-sector", "name-flow-chart", "name-shares-chart", "name-timeline"]) assert.ok(ui.includes(id), id);
assert.ok(!ui.includes("No ticker is shown"));
assert.ok(fs.readFileSync("client/src/App.tsx", "utf8").includes("Ticker not available for this security"));
assert.equal(/ticker badge|Ticker</i.test(ui), false);
for (const ok of ["594918104", "02079K305", "G11448100"]) assert.ok(CUSIP_RE.test(ok));
for (const bad of ["59491810", "5949181045", "59491810-", "594918104 "]) assert.ok(!CUSIP_RE.test(bad));
import { aggregateSharesByQuarter, buyerSellerByQuarter, holderConcentration, holdersByQuarter, nameKpis, type NameHolderSeries } from "../shared/nameHistory";
{
  const rows: NameHolderSeries[] = [
    { investorId: "a", compared: true, shares: 10, previousShares: 0, value: 100, previousValue: 0, flow: 100, history: [{ period: "2026-06-30", shares: 0, value: 0 }, { period: "2026-09-30", shares: 10, value: 100 }] },
    { investorId: "b", compared: true, shares: 8, previousShares: 5, value: 80, previousValue: 40, flow: 30, history: [{ period: "2026-06-30", shares: 5, value: 40 }, { period: "2026-09-30", shares: 8, value: 80 }] },
    { investorId: "c", compared: true, shares: 0, previousShares: 4, value: 0, previousValue: 20, flow: -20, history: [{ period: "2026-06-30", shares: 4, value: 20 }, { period: "2026-09-30", shares: 0, value: 0 }] },
    { investorId: "d", compared: true, shares: 2, previousShares: 6, value: 20, previousValue: 60, flow: -40, history: [{ period: "2026-06-30", shares: 6, value: 60 }, { period: "2026-09-30", shares: 2, value: 20 }] },
  ];
  assert.deepEqual(holdersByQuarter(rows).map((h) => h.holders), [3, 3]);
  const counts = buyerSellerByQuarter(rows)[0]!;
  assert.equal(counts.new + counts.added + counts.trimmed + counts.exited, 4);
  assert.equal(aggregateSharesByQuarter(rows)[1]!.shares, 20);
  const conc = holderConcentration([100, 80, 20]);
  assert.ok(conc.holders < 10);
  assert.ok(conc.top1 > 0 && conc.top5 === 100);
  const k = nameKpis(rows);
  assert.equal(k.holders, 3);
  assert.equal(k.netFlow, 100 + 30 - 20 - 40);
  const optionsOnly: NameHolderSeries[] = [{ investorId: "o", compared: true, shares: 0, previousShares: 0, value: 0, previousValue: 0, flow: 0, history: [{ period: "2026-09-30", shares: 0, value: 0 }] }];
  assert.equal(nameKpis(optionsOnly).holders, 0);
  assert.equal(name("02079K305").related.some((r) => r.cusip !== "02079K305"), true);
}
function name(cusip: string) { return nameCheck(undefined, cusip, "data"); }

fs.rmSync(tmp, { recursive: true, force: true });
console.log("verify-namecheck: PASS (statuses incl. below-threshold, matches The Moves, history, options separate, exact CUSIP, related classes, unknown CUSIP, CUSIP format, holder series)");
