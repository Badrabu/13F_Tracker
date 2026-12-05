// Hash routes for bookmarkable views. Usage: npx tsx script/verify-routes.ts
import assert from "node:assert/strict";
import { parseRoute, routeHash, VIEW_SLUGS, quarterToPeriod, periodToQuarter } from "../client/src/lib/routes";

for (const [view, slug] of Object.entries(VIEW_SLUGS)) {
  assert.equal(routeHash(view), `#/${slug}`);
  assert.deepEqual(parseRoute(`#/${slug}`), { view });
}
assert.deepEqual(parseRoute(""), { view: "Changes" });
assert.deepEqual(parseRoute("#/"), { view: "Changes" });
assert.deepEqual(parseRoute("#/nope"), { view: "Changes" }, "unknown routes fall back to Changes");
assert.deepEqual(parseRoute("#/filers/leopold"), { view: "Changes", filer: "leopold" });
assert.deepEqual(parseRoute("#filers/leopold"), { view: "Changes", filer: "leopold" }, "leading slash optional");
assert.deepEqual(parseRoute("#/filers/"), { view: "Changes" });
assert.deepEqual(parseRoute("#/sources?x=1"), { view: "Sources" }, "unrelated query keys are ignored");
assert.equal(routeHash("Changes", "leopold"), "#/filers/leopold");
assert.equal(routeHash("Changes", "all"), "#/changes");
assert.equal(routeHash("Sources", "leopold"), "#/sources", "filer only applies to Changes");
const odd = "qa private/1";
assert.deepEqual(parseRoute(routeHash("Changes", odd)), { view: "Changes", filer: odd }, "ids round-trip through encoding");
assert.deepEqual(parseRoute("#/filers/%E0%A4"), { view: "Changes", filer: "%E0%A4" }, "malformed escapes do not throw");
// Quarter in the URL
assert.equal(quarterToPeriod("2026-Q2"), "2026-06-30");
assert.equal(quarterToPeriod("2025-q4"), "2025-12-31", "case-insensitive");
assert.equal(quarterToPeriod("2026-Q5"), undefined);
assert.equal(periodToQuarter("2026-09-30"), "2026-Q3");
assert.equal(periodToQuarter("2026-09-29"), undefined, "only quarter-end dates");
for (const q of ["2026-Q1", "2026-Q2", "2026-Q3", "2026-Q4"]) assert.equal(periodToQuarter(quarterToPeriod(q)!), q);
assert.deepEqual(parseRoute("#/options?q=2026-Q2"), { view: "Options", period: "2026-06-30" });
assert.deepEqual(parseRoute("#/filers/leopold?q=2026-Q2"), { view: "Changes", filer: "leopold", period: "2026-06-30" });
assert.deepEqual(parseRoute("#/changes?q=last"), { view: "Changes", badQuarter: "last" });
assert.deepEqual(parseRoute("#/watchlist?q=2026-Q2"), { view: "Watchlist" }, "quarter ignored on views that don't use it");
assert.equal(routeHash("Options", undefined, "2026-06-30"), "#/options?q=2026-Q2");
assert.equal(routeHash("Changes", "leopold", "2026-06-30"), "#/filers/leopold?q=2026-Q2");
assert.equal(routeHash("Changes", "all", ""), "#/changes", "no q means follow the latest");
assert.equal(routeHash("Preferences", undefined, "2026-06-30"), "#/preferences");
for (const h of ["#/changes?q=2026-Q2", "#/cross-investor?q=2026-Q2", "#/options?q=2026-Q2", "#/sources?q=2026-Q2", "#/filers/leopold?q=2026-Q2"]) {
  const r = parseRoute(h); assert.equal(routeHash(r.view, r.filer, r.period), h, `round-trip ${h}`);
}
// The Floor in the URL (v1.9)
assert.deepEqual(parseRoute("#/changes?scope=floor"), { view: "Changes", scope: "floor" });
assert.deepEqual(parseRoute("#/options?scope=floor&q=2026-Q2"), { view: "Options", scope: "floor", period: "2026-06-30" });
assert.deepEqual(parseRoute("#/sources?scope=floor"), { view: "Sources" }, "scope ignored on views without a desk/floor toggle");
assert.deepEqual(parseRoute("#/changes?scope=desk"), { view: "Changes" }, "desk is the default, never written");
assert.equal(routeHash("Cross-investor", undefined, "", "floor"), "#/cross-investor?scope=floor");
assert.equal(routeHash("Changes", "buffett", "2026-06-30", "floor"), "#/filers/buffett?scope=floor&q=2026-Q2");
assert.equal(routeHash("Watchlist", undefined, "", "floor"), "#/watchlist");
assert.equal(routeHash("Changes", "all", "", "desk"), "#/changes");
for (const h of ["#/changes?scope=floor", "#/filers/buffett?scope=floor&q=2026-Q2", "#/options?scope=floor&q=2026-Q2"]) {
  const r = parseRoute(h); assert.equal(routeHash(r.view, r.filer, r.period, r.scope), h, `round-trip ${h}`);
}
// v1.12 pages
assert.deepEqual(parseRoute(routeHash("Changes", "all", "2026-06-30", "floor", undefined, true)),
  { view: "Changes", congress: true, scope: "floor", period: "2026-06-30" }, "Congress shortcut keeps scope and quarter");
assert.deepEqual(parseRoute("#/dossiers/leopold"), { view: "Dossier", target: "leopold" });
assert.deepEqual(parseRoute("#/names/02079k305"), { view: "Name Check", target: "02079K305" }, "CUSIP is uppercased");
assert.deepEqual(parseRoute("#/dossiers/"), { view: "Dossiers" }, "a directory link needs no id");
assert.deepEqual(parseRoute(routeHash("Dossiers",undefined,"2026-06-30","floor")), {view:"Dossiers",scope:"floor",period:"2026-06-30"});
assert.deepEqual(parseRoute("#/names/594918104?scope=floor&q=2026-Q2"), { view: "Name Check", target: "594918104", scope: "floor", period: "2026-06-30" });
assert.deepEqual(parseRoute("#/dossiers/leopold?scope=floor"), { view: "Dossier", target: "leopold", scope: "floor" }, "Dossier keeps the referrer's scope");
assert.equal(routeHash("Dossier", undefined, undefined, undefined, "leopold"), "#/dossiers/leopold");
assert.equal(routeHash("Dossier", "all", "2026-06-30", "floor", "leopold"), "#/dossiers/leopold?scope=floor&q=2026-Q2");
assert.equal(routeHash("Name Check", undefined, undefined, "floor", "594918104"), "#/names/594918104?scope=floor");
assert.deepEqual(parseRoute("#/rotation?scope=floor&q=2026-Q2"), { view: "Rotation", scope: "floor", period: "2026-06-30" });
assert.equal(routeHash("Rotation", undefined, "2026-06-30", "floor"), "#/rotation?scope=floor&q=2026-Q2");
assert.equal(routeHash("Rotation"), "#/rotation");
assert.deepEqual(parseRoute(routeHash("Dossier", undefined, undefined, undefined, odd)), { view: "Dossier", target: odd }, "page ids round-trip");
const rot = "#/rotation?scope=floor&q=2026-Q3&view=heat&metric=pct&sector=technology&fund=loeb";
{
  const r = parseRoute(rot);
  assert.equal(routeHash(r.view, r.filer, r.period, r.scope, r.target, false, { rotationView: r.rotationView, metric: r.metric, sector: r.sector, fund: r.fund }), rot);
}
const cmp = "#/compare?scope=floor&q=2026-Q3&a=loeb&b=tepper";
{
  const r = parseRoute(cmp);
  assert.equal(r.view, "Compare");
  assert.equal(routeHash(r.view, r.filer, r.period, r.scope, r.target, false, { compareA: r.compareA, compareB: r.compareB }), cmp);
  assert.deepEqual(r, { view: "Compare", scope: "floor", period: "2026-09-30", compareA: "loeb", compareB: "tepper" });
}
console.log("verify-routes: PASS (every view slug, fallback, /filers/:id, encoding round-trip, quarter ?q= parse/format/round-trip, ?scope=floor, #/dossiers/:id, #/names/:cusip, rotation view state, compare)");
