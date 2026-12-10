// Hash routes. Old hashes redirect to the v2 names. Usage: npx tsx script/verify-routes.ts
import assert from "node:assert/strict";
import { parseRoute, routeHash, quarterToPeriod, periodToQuarter } from "../client/src/lib/routes";

assert.deepEqual(parseRoute(""), { view: "Home" });
assert.deepEqual(parseRoute("#/"), { view: "Home" });
assert.deepEqual(parseRoute("#/nope"), { view: "Home" });
assert.deepEqual(parseRoute("#/home"), { view: "Home" });
assert.equal(routeHash("Home"), "#/home");
assert.equal(parseRoute("#/index").view, "Index");
assert.equal(parseRoute("#/account").view, "Account");
assert.equal(parseRoute("#/signin").view, "Sign in");
assert.equal(routeHash("Account"), "#/account");
assert.equal(routeHash("Sign in"), "#/signin");
assert.equal(routeHash("Index", undefined, "2026-09-30"), "#/index?q=2026-Q3");

assert.deepEqual(parseRoute("#/moves"), { view: "Changes", tab: "all" });
assert.equal(parseRoute("#/crowd").view, "Cross-investor");
assert.equal(parseRoute("#/crowd").redirect, undefined);
assert.equal(parseRoute("#/moves?tab=crowd").view, "Cross-investor");
assert.equal(parseRoute("#/moves?tab=crowd").redirect, "#/crowd");
assert.deepEqual(parseRoute("#/moves?tab=options"), { view: "Options", tab: "options" });
assert.equal(routeHash("Changes"), "#/moves");
assert.equal(routeHash("Cross-investor"), "#/crowd");
assert.equal(routeHash("Options"), "#/moves?tab=options");
assert.equal(routeHash("Changes", "leopold"), "#/moves?fund=leopold");
assert.deepEqual(parseRoute("#/moves?fund=leopold"), { view: "Changes", tab: "all", filer: "leopold" });
assert.equal(routeHash("Changes", "all"), "#/moves");

assert.equal(parseRoute("#/changes").redirect, "#/moves");
assert.equal(parseRoute("#/cross-investor").redirect, "#/crowd");
assert.equal(parseRoute("#/options").redirect, "#/moves?tab=options");
assert.equal(parseRoute("#/filers/leopold").redirect, "#/funds/leopold");
assert.equal(parseRoute("#/filers/khanna").redirect, "#/congress/khanna");
assert.equal(parseRoute("#/filers/pelosi").redirect, "#/congress/pelosi");
assert.equal(parseRoute("#/filers/leopold").view, "Dossier");
assert.equal(parseRoute("#/filers/khanna").view, "Congress");
assert.equal(parseRoute("#/dossiers/leopold").redirect, "#/funds/leopold");
assert.equal(parseRoute("#/dossiers").redirect, "#/funds");
assert.equal(parseRoute("#/compare?a=loeb&b=tepper").redirect, "#/funds/compare?a=loeb&b=tepper");

assert.deepEqual(parseRoute("#/funds/leopold"), { view: "Dossier", target: "leopold" });
assert.deepEqual(parseRoute("#/funds"), { view: "Dossiers" });
assert.equal(routeHash("Dossier", undefined, undefined, undefined, "leopold"), "#/funds/leopold");
assert.equal(routeHash("Dossiers"), "#/funds");
assert.deepEqual(parseRoute("#/congress"), { view: "Congress", congress: true });
assert.deepEqual(parseRoute("#/congress/khanna"), { view: "Congress", target: "khanna", congress: true });
assert.equal(routeHash("Congress"), "#/congress");
assert.equal(routeHash("Changes", "all", undefined, undefined, "khanna", true), "#/congress/khanna");

assert.equal(quarterToPeriod("2026-Q2"), "2026-06-30");
assert.equal(periodToQuarter("2026-09-30"), "2026-Q3");
assert.deepEqual(parseRoute("#/rotation?scope=floor&q=2026-Q2"), { view: "Rotation", scope: "floor", period: "2026-06-30" });
assert.equal(routeHash("Rotation", undefined, "2026-06-30", "floor"), "#/rotation?scope=floor&q=2026-Q2");
const rot = "#/rotation?scope=floor&q=2026-Q3&view=heat&metric=pct&sector=technology&fund=loeb";
{
  const r = parseRoute(rot);
  assert.equal(routeHash(r.view, r.filer, r.period, r.scope, r.target, false, { rotationView: r.rotationView, metric: r.metric, sector: r.sector, fund: r.fund }), rot);
}
const cmp = "#/funds/compare?scope=floor&q=2026-Q3&a=loeb&b=tepper";
{
  const r = parseRoute(cmp);
  assert.equal(r.view, "Compare");
  assert.equal(routeHash(r.view, r.filer, r.period, r.scope, r.target, false, { compareA: r.compareA, compareB: r.compareB }), cmp);
}
assert.deepEqual(parseRoute("#/names/02079k305"), { view: "Name Check", target: "02079K305" });
assert.equal(routeHash("Name Check", undefined, undefined, undefined, "594918104"), "#/names/594918104");
assert.deepEqual(parseRoute("#/sources"), { view: "Sources" });
assert.deepEqual(parseRoute("#/watchlist?q=2026-Q2"), { view: "Watchlist" });
assert.equal(parseRoute("#/moves").redirect, undefined, "the canonical Moves URL is not a filter lock");

console.log("verify-routes: PASS (home default, moves tabs, fund filter, old hash redirects, congress, funds, rotation, compare)");
