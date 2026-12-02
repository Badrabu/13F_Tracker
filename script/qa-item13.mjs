// v1.13 browser QA: Hot Tape on The Moves (chips, Name Check link, back/forward, scope, hidden elsewhere, mobile).
// Usage: npm run build, start the server, then node script/qa-item13.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";
const B = "http://127.0.0.1:5000";
const expected = ["Microsoft Corp", "Nvidia Corporation", "Space Exploration Techn Corp", "Amazon Com Inc", "Asml Hldg Nv", "Advanced Micro Devices Inc", "Taiwan Semiconductor Manufac", "Meta Platforms Inc"];
const b = await chromium.launch();
for (const [name, vp] of [["desktop", { width: 1440, height: 1000 }], ["tablet", { width: 768, height: 1000 }], ["mobile", { width: 375, height: 812 }]]) {
  const ctx = await b.newContext({ viewport: vp, reducedMotion: "reduce" });
  await ctx.route(`${B}/api/**`, (r) => r.continue({ headers: { ...r.request().headers(), "x-visitor-id": "qa-item13" } }));
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  const hash = () => p.url().split("#")[1];
  await p.goto(`${B}/#/changes`); await p.waitForSelector("[data-testid=hot-tape] .tape-chip", { timeout: 90000 });
  assert.match(await p.locator("#tape-h").textContent(), /^Most moved on your desk · Q3 2026 vs Q2 2026$/);
  assert.deepEqual(await p.locator(".tape-chip strong").allTextContents(), expected);
  assert.equal(await p.locator("[data-testid=tape-594918104]").getAttribute("aria-label"), "Microsoft Corp: 4 funds, 3 added or new, 1 cut or exited. Open Name Check.");
  assert.match(await p.locator("[data-testid=tape-594918104]").textContent(), /4 funds\s*3\s*1/);
  // Sits above the feed, without page overflow; on mobile the row scrolls inside itself.
  const [tapeY, feedY] = await Promise.all([p.locator("[data-testid=hot-tape]").boundingBox(), p.locator(".feed-layout").boundingBox()]);
  assert.ok(tapeY.y < feedY.y, "strip above the feed");
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${name} page overflow`);
  const chip = await p.locator(".tape-chip").first().boundingBox();
  assert.ok(chip.height >= 44, "44px tap target");
  if (name === "mobile") assert.ok(await p.locator("[data-testid=tape-row]").evaluate((e) => e.scrollWidth > e.clientWidth), "mobile row scrolls sideways");
  // Chip -> Name Check, back -> The Moves, forward -> Name Check
  await p.locator("[data-testid=tape-594918104]").click();
  await p.waitForSelector("[data-testid=name-check]", { timeout: 60000 });
  assert.equal(hash(), "/names/594918104");
  await p.goBack(); await p.waitForSelector("[data-testid=hot-tape]");
  assert.equal(hash(), "/changes");
  await p.goForward(); await p.waitForSelector("[data-testid=name-check]");
  // The Floor relabels the strip
  await p.goto(`${B}/#/changes?scope=floor`); await p.waitForSelector("[data-testid=hot-tape] .tape-chip", { timeout: 90000 });
  assert.match(await p.locator("#tape-h").textContent(), /^Most moved on The Floor/);
  // Hidden on a single filer, on Congress and on other views
  await p.goto(`${B}/#/filers/leopold`); await p.waitForSelector(".move-card", { timeout: 90000 });
  assert.equal(await p.locator("[data-testid=hot-tape]").count(), 0, "not on a filer page");
  for (const slug of ["cross-investor", "options", "watchlist"]) {
    await p.goto(`${B}/#/${slug}`); await p.waitForSelector(".breadcrumb strong", { timeout: 60000 }); await p.waitForTimeout(600);
    assert.equal(await p.locator("[data-testid=hot-tape]").count(), 0, `not on ${slug}`);
  }
  await p.goto(`${B}/#/filers/pelosi`); await p.waitForTimeout(1500);
  assert.equal(await p.locator("[data-testid=hot-tape]").count(), 0, "not on Congress");
  // An earlier quarter changes the title (fresh load: the Source filter from a Congress page is kept on hash changes, as before)
  await p.goto(`${B}/#/changes?q=2026-Q2`); await p.reload(); await p.waitForSelector("[data-testid=hot-tape] .tape-chip", { timeout: 90000 });
  assert.match(await p.locator("#tape-h").textContent(), /Q2 2026 vs Q1 2026$/);
  assert.deepEqual(errs, [], `${name} console errors`);
  console.log(name, "ok");
  await ctx.close();
}
await b.close();
console.log("qa-item13: PASS (Hot Tape chips and order, label, above the feed, 44px chips, mobile scroll, Name Check link, back/forward, The Floor, hidden on filer/Congress/other views, earlier quarter, no overflow, no console errors)");
