// Hash routes for bookmarkable views. Usage: npx tsx script/verify-routes.ts
import assert from "node:assert/strict";
import { parseRoute, routeHash, VIEW_SLUGS } from "../client/src/lib/routes";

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
assert.deepEqual(parseRoute("#/sources?x=1"), { view: "Sources" });
assert.equal(routeHash("Changes", "leopold"), "#/filers/leopold");
assert.equal(routeHash("Changes", "all"), "#/changes");
assert.equal(routeHash("Sources", "leopold"), "#/sources", "filer only applies to Changes");
const odd = "qa private/1";
assert.deepEqual(parseRoute(routeHash("Changes", odd)), { view: "Changes", filer: odd }, "ids round-trip through encoding");
assert.deepEqual(parseRoute("#/filers/%E0%A4"), { view: "Changes", filer: "%E0%A4" }, "malformed escapes do not throw");
console.log("verify-routes: PASS (every view slug, fallback, /filers/:id, encoding round-trip)");
