// v1.13 Hot Tape: ranking, 2-fund minimum, thresholds, mutes, desk vs Floor, shares only, quarter. Offline.
// Usage: npx tsx script/verify-tape.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fw-tape-"));
process.env.FILING_WATCH_RUNTIME = path.join(tmp, "runtime");
for (const k of ["SUPABASE_URL", "SUPABASE_ANON_KEY", "FILING_WATCH_DB_TOKEN"]) process.env[k] = "";
const { loadResearch } = await import("../server/research");
const { hotTape, tapeEligible, tapeLabel, isUp, TAPE_SIZE, TAPE_MIN_FUNDS } = await import("../shared/tape");
const { initialState } = await import("../shared/seed");
const { floorInvestors } = await import("../shared/follows");
type Inv = (typeof initialState.investors)[number];
const map = (xs: Inv[]) => Object.fromEntries(xs.map((i) => [i.id, i]));
const settings = initialState.settings;
const r = loadResearch(undefined);
const desk = map(initialState.investors.filter((i) => !i.removed));

// The stored Q3 2026 vs Q2 2026 desk, default thresholds.
const t = hotTape(r.moves, desk, settings, []);
assert.equal(r.period, "2026-09-30");
assert.equal(t.length, TAPE_SIZE);
// Company strings are the issuer normalizer's output (SEC registrant name when the filing truncated it).
assert.deepEqual(t.map((x) => [x.company, x.funds, x.up, x.down]), [
  ["Microsoft Corp", 4, 3, 1],
  ["Nvidia Corporation", 3, 3, 0],
  ["Space Exploration Technologies Corp", 3, 3, 0],
  ["Amazon Com Inc", 3, 1, 2],
  ["ASML Holding NV", 3, 1, 2],
  ["Advanced Micro Devices Inc", 3, 0, 3],
  ["Taiwan Semiconductor Manufacturing CO LTD", 3, 0, 3],
  ["Meta Platforms Inc", 2, 2, 0],
]);
// Ranking rule holds for every neighbour pair; nobody under the minimum.
for (let i = 1; i < t.length; i++) {
  const [a, b] = [t[i - 1], t[i]];
  assert.ok(a.funds > b.funds || (a.funds === b.funds && (a.up > b.up || (a.up === b.up && a.company.localeCompare(b.company) <= 0))), `order ${a.company} before ${b.company}`);
}
for (const x of t) {
  assert.ok(x.funds >= TAPE_MIN_FUNDS);
  assert.equal(x.up + x.down, x.funds);
  assert.equal(new Set([...x.upIds, ...x.downIds]).size, x.funds, "a fund counts once");
}
// Every counted move is one The Moves feed would show, and its direction matches.
for (const x of t) for (const id of [...x.upIds, ...x.downIds]) {
  const m = r.moves.find((m) => m.investorId === id && m.cusip === x.cusip)!;
  assert.ok(tapeEligible(m, desk, settings, []));
  assert.equal(isUp(m), x.upIds.includes(id));
}
// Shares only: research moves never carry option rows, and option-only CUSIPs can't appear.
const optionOnly = new Set((r.options || []).flatMap((b) => b.moves.map((m) => m.cusip)).filter((c) => !r.moves.some((m) => m.cusip === c)));
for (const x of t) assert.ok(!optionOnly.has(x.cusip), `${x.company} isn't option-only`);
// Thresholds: raising the size bar drops names; hiding new positions removes Dan Loeb's new Microsoft stake.
const strict = hotTape(r.moves, desk, { ...settings, minChange: 90 }, []);
assert.ok(strict.reduce((a, x) => a + x.funds, 0) < t.reduce((a, x) => a + x.funds, 0), "a higher threshold counts fewer moves");
const noNew = hotTape(r.moves, desk, { ...settings, includeNew: false }, []);
assert.ok(!noNew.find((x) => x.cusip === "594918104")?.upIds.includes("loeb"), "new positions follow the setting");
// Muted security disappears; muted, paused or removed funds stop counting.
assert.ok(!hotTape(r.moves, desk, settings, ["594918104"]).some((x) => x.cusip === "594918104"));
const pausedGriffin = map(initialState.investors.map((i) => (i.id === "griffin" ? { ...i, paused: true } : i)));
assert.equal(hotTape(r.moves, pausedGriffin, settings, []).find((x) => x.cusip === "594918104")?.funds, 3, "a paused fund isn't counted");
// Desk vs Floor: a desk with two funds only counts their overlaps; The Floor ignores the viewer's pauses.
const small = map(initialState.investors.filter((i) => ["griffin", "ackman"].includes(i.id)));
const st = hotTape(r.moves, small, settings, []);
for (const x of st) assert.deepEqual([...x.upIds, ...x.downIds].sort(), ["ackman", "griffin"]);
assert.ok(st.some((x) => x.cusip === "594918104"));
assert.equal(hotTape(r.moves, map(floorInvestors()), settings, [])[0].funds, 4, "The Floor counts the starter set");
// Congress names never count.
const congress = r.moves.filter((m) => desk[m.investorId]?.category === "Congress");
for (const m of congress) assert.ok(!tapeEligible(m, desk, settings, []));
// Nothing qualifies: empty tape (the strip shows its note instead).
assert.deepEqual(hotTape(r.moves, map(initialState.investors.filter((i) => i.id === "leopold")), settings, []), [], "one fund has no overlaps");
// An earlier quarter gives its own tape.
const q2 = loadResearch(undefined, "data", { period: "2026-06-30" });
assert.equal(q2.period, "2026-06-30");
const t2 = hotTape(q2.moves, desk, settings, []);
assert.ok(t2.length > 0);
for (const x of t2) for (const id of [...x.upIds, ...x.downIds]) assert.ok(q2.moves.some((m) => m.investorId === id && m.cusip === x.cusip && m.period === "2026-06-30"));
// Wording
assert.equal(tapeLabel(t[0]), "Microsoft Corp: 4 funds, 3 added or new, 1 cut or exited. Open Name Check.");
assert.equal(tapeLabel(t[1]), "Nvidia Corporation: 3 funds, 3 added or new. Open Name Check.");
fs.rmSync(tmp, { recursive: true, force: true });
console.log("verify-tape: PASS (stored Q3 2026 tape, ranking and tie-breaks, 2-fund minimum, matches The Moves, shares only, thresholds, mutes and pauses, desk vs Floor, Congress excluded, empty tape, earlier quarter, wording)");
