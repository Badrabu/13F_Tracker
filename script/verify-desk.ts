// v1.9 follow logic: Follow button states, follow-from-search, The Floor, export/import. Offline, no SEC.
// Usage: npx tsx script/verify-desk.ts
import assert from "node:assert/strict";
import { initialState, initialInvestors } from "../shared/seed";
import type { Coverage, WorkspaceState } from "../shared/schema";
import type { TrackedView } from "../shared/tracked";
import { workspaceStateSchema } from "../shared/schema";
import {
  buildFollowExport, cikFromUrl, floorInvestors, followCik, followId, followStatus, isStale13F, mergeFollowImport, niceName,
  FOLLOW_EXPORT_FORMAT, SUGGESTED_FOLLOWS,
} from "../shared/follows";

const clone = (s: WorkspaceState): WorkspaceState => JSON.parse(JSON.stringify(s));
const base = clone(initialState);
const cov = (investorId: string, status: Coverage["status"]): Coverage => ({ investorId, status, reason: "", filings: [] });
const trackedOf = (state: TrackedView["state"], reason = ""): TrackedView => ({ id: "cik-0001549575", cik: "0001549575", name: "Dalal Street", state, reason });

// 1. Button states
const buffett = base.investors.find((i) => i.id === "buffett")!;
assert.equal(followStatus(undefined), "Follow");
assert.equal(followStatus({ ...buffett, removed: true }), "Follow", "removed = not followed");
assert.equal(followStatus(buffett, { coverage: cov("buffett", "Compared") }), "Following");
assert.equal(followStatus({ ...buffett, paused: true }, { coverage: cov("buffett", "Compared") }), "Following", "paused still follows");
assert.equal(followStatus(buffett, { pending: true, coverage: cov("buffett", "Compared") }), "Loading", "save in flight");
const custom = { ...buffett, id: "custom-1", url: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=1549575&type=13F-HR" };
assert.equal(followStatus(custom), "Queued", "no data and not tracked is queued, never loading");
assert.equal(followStatus(custom, { tracked: trackedOf("failed", "unit") }), "Failed");
assert.equal(followStatus(custom, { tracked: trackedOf("insufficient", "one quarter") }), "Failed");
assert.equal(followStatus(custom, { tracked: trackedOf("ready") }), "Following");
assert.equal(followStatus(custom, { tracked: trackedOf("scheduled") }), "Scheduled");
assert.equal(followStatus(custom, { coverage: cov("custom-1", "Import failed") }), "Failed");
assert.equal(followStatus(custom, { coverage: cov("custom-1", "Cold") }), "Following", "cold is shown on Sources, still followed");
const pelosi = base.investors.find((i) => i.id === "pelosi")!;
assert.equal(followStatus(pelosi), "Following", "Congress follows don't wait on a 13F import");

// 2. Follow from search: built-in CIK restores the built-in; known CIK restores; new CIK adds one custom entry
const noBuffett = clone(base); noBuffett.investors.find((i) => i.id === "buffett")!.removed = true;
let r = followCik(noBuffett, { cik: "0001067983", entity: "BERKSHIRE HATHAWAY INC" });
assert.equal(r.action, "restored"); assert.equal(r.id, "buffett");
assert.equal(r.state.investors.length, base.investors.length, "no duplicate entry");
assert.equal(followCik(base, { cik: "1067983", entity: "BERKSHIRE HATHAWAY INC" }).action, "already");
r = followCik(base, { cik: "1549575", entity: "DALAL STREET, LLC" }, 1700000000000);
assert.equal(r.action, "added"); assert.equal(r.id, "cik-0001549575");
const added = r.state.investors.find((i) => i.id === r.id)!;
assert.equal(cikFromUrl(added.url), "1549575"); assert.equal(added.name, "Dalal Street, LLC"); assert.equal(added.category, "13F");
assert.ok(workspaceStateSchema.safeParse(r.state).success, "result passes the server's schema");
const removedCustom = clone(r.state); removedCustom.investors.find((i) => i.id === r.id)!.removed = true;
const again = followCik(removedCustom, { cik: "1549575", entity: "DALAL STREET, LLC" }, 1800000000000);
assert.equal(again.action, "restored"); assert.equal(again.id, r.id, "re-follow reuses the earlier entry");
assert.equal(followId(base, "pelosi").action, "already");
const missingSeed = clone(base); missingSeed.investors = missingSeed.investors.filter((i) => i.id !== "lilu");
assert.equal(followId(missingSeed, "lilu").action, "added", "a starter name missing from an old workspace is added");
assert.throws(() => followId(base, "nope"));
assert.equal(niceName("SITUATIONAL AWARENESS LP"), "Situational Awareness LP");

// 3. The Floor and suggestions
const fl = floorInvestors();
assert.equal(fl.length, initialInvestors.length);
assert.ok(fl.every((i) => !i.removed && !i.paused && !i.muted), "The Floor ignores the viewer's pauses, mutes and removals");
assert.equal(SUGGESTED_FOLLOWS.length, 6);
assert.ok(SUGGESTED_FOLLOWS.every((id) => fl.some((i) => i.id === id)), "suggestions are starter names");
assert.ok(SUGGESTED_FOLLOWS.some((id) => fl.find((i) => i.id === id)!.category === "Congress"), "includes a member of Congress");
assert.equal(isStale13F("2026-11-14", Date.parse("2026-12-01")), false);
assert.equal(isStale13F("2026-02-14", Date.parse("2026-12-01")), true);
assert.equal(isStale13F(undefined), true);

// 4. Export: links and display choices only
const ws = clone(r.state); ws.investors.find((i) => i.id === "khanna")!.removed = true; ws.investors.find((i) => i.id === "ackman")!.priority = true;
const exp = buildFollowExport(ws, new Date("2026-12-01T00:00:00Z"));
assert.equal(exp.format, FOLLOW_EXPORT_FORMAT);
assert.equal(exp.follows.length, ws.investors.length - 1, "removed names aren't exported");
assert.ok(!exp.follows.some((f) => f.id === "khanna"));
assert.deepEqual(Object.keys(exp.follows[0]).sort(), ["category", "firm", "id", "muted", "name", "paused", "priority", "url"]);
assert.ok(JSON.stringify(exp).length < 10000, "small file");

// 5. Import into a fresh device: follows everything, keeps flags, never duplicates
const fresh = clone(base); for (const i of fresh.investors) i.removed = true;
const imp = mergeFollowImport(fresh, JSON.parse(JSON.stringify(exp)), 1900000000000);
assert.equal(imp.added.length + imp.restored.length, exp.follows.length);
assert.equal(imp.restored.length, exp.follows.length - 1, "14 starter names restored");
assert.equal(imp.added.length, 1, "1 custom filer added");
const after = imp.state.investors.filter((i) => !i.removed);
assert.equal(after.length, exp.follows.length);
assert.ok(after.find((i) => i.id === "ackman")!.priority, "priority carried over");
assert.ok(imp.state.investors.find((i) => i.id === "khanna")!.removed, "names not in the file stay as they were");
assert.ok(workspaceStateSchema.safeParse(imp.state).success);
assert.deepEqual(imp.state.settings, fresh.settings, "settings untouched");
// Importing again is a no-op; importing never unfollows
const twice = mergeFollowImport(imp.state, exp);
assert.equal(twice.added.length + twice.restored.length, 0); assert.equal(twice.already.length, exp.follows.length);
const partial = mergeFollowImport(base, { ...exp, follows: exp.follows.slice(0, 2) });
assert.equal(partial.state.investors.filter((i) => !i.removed).length, base.investors.length, "nothing unfollowed");
// The same custom CIK under a different id on another device maps to the existing entry
const other = clone(r.state); other.investors.find((i) => i.id === r.id)!.removed = true;
const mapped = mergeFollowImport(other, { ...exp, follows: exp.follows.map((f) => (f.id === r.id ? { ...f, id: "custom-999" } : f)) });
assert.deepEqual(mapped.restored, [r.id]); assert.equal(mapped.added.length, 0);

// 6. Bad files
assert.throws(() => mergeFollowImport(base, { format: "filing-watch-workspace-v1" }), /isn't a Filing Watch follow list/);
assert.throws(() => mergeFollowImport(base, null));
assert.throws(() => mergeFollowImport(base, { format: FOLLOW_EXPORT_FORMAT, follows: Array(201).fill({}) }), /more than 200/);
const bad = mergeFollowImport(base, {
  format: FOLLOW_EXPORT_FORMAT,
  follows: [
    { id: "x", name: "No link", firm: "Firm", category: "13F", url: "https://example.com/fund", priority: false, paused: false, muted: false },
    { id: "bad id!", name: "Bad", firm: "Firm", category: "13F", url: "https://www.sec.gov/cgi-bin/browse-edgar?CIK=1", priority: false, paused: false, muted: false },
    { name: "Plain http", firm: "Firm", category: "Congress", url: "http://example.com", id: "c1", priority: false, paused: false, muted: false },
  ],
});
assert.equal(bad.skipped.length, 3); assert.equal(bad.added.length, 0);
assert.match(bad.skipped[0].reason, /CIK/);

console.log("verify-desk: PASS (Follow button states, follow-from-search without duplicates, The Floor, 6 suggestions, export/import merge that never unfollows, bad files)");
