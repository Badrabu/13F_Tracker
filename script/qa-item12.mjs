// v1.12 browser QA: Dossier and Name Check (direct loads, links in, back/forward, mobile, overflow, console).
// Usage: npm run build, start the server, then node script/qa-item12.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";
const B = "http://127.0.0.1:5000";
const b = await chromium.launch();
for (const [name, vp] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 375, height: 812 }]]) {
  const ctx = await b.newContext({ viewport: vp, reducedMotion: "reduce" });
  await ctx.route(`${B}/api/**`, (r) => r.continue({ headers: { ...r.request().headers(), "x-visitor-id": "qa-item12" } }));
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && errs.push(m.text()));
  const crumb = () => p.locator(".breadcrumb strong").textContent();
  const hash = () => p.url().split("#")[1];
  const overflow = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

  // Dossier direct load
  await p.goto(`${B}/#/dossiers/leopold`); await p.waitForSelector("[data-testid=dossier]", { timeout: 90000 });
  assert.equal(await crumb(), "Dossier");
  assert.equal((await p.locator("h1").textContent()).trim(), "Leopold Aschenbrenner");
  assert.equal(await p.locator("[data-testid=dossier-cik]").textContent(), "2045724");
  assert.equal(await p.locator("[data-testid=dossier-top] li").count(), 5);
  assert.match(await p.locator("[data-testid=dossier-top] li").first().textContent(), /Sharonai Holdings Inc.*82\.73%.*was 2\.27%/);
  assert.match(await p.locator("[data-testid=dossier-edgar]").getAttribute("href"), /CIK=2045724/);
  assert.ok(await p.locator("[data-testid=dossier-quarters] li").count() >= 2);
  assert.ok(await p.locator("[data-testid=follow-dossier]").isVisible(), "follow button on Dossier");
  assert.equal(await overflow(), 0, `${name} dossier overflow`);
  // A move on the Dossier opens the evidence dialog; the dialog links to Name Check.
  await p.locator("[data-testid=dossier-moves] .link-button").first().click();
  await p.waitForSelector("[data-testid=detail-name-check]");
  await p.keyboard.press("Escape");
  // Top holding -> Name Check
  await p.locator("[data-testid=dossier-top] .link-button").first().click();
  await p.waitForSelector("[data-testid=name-check]", { timeout: 60000 });
  assert.equal(hash(), "/names/778920306");
  await p.goBack(); await p.waitForSelector("[data-testid=dossier]");
  assert.equal(hash(), "/dossiers/leopold", "back returns to the Dossier");
  await p.goForward(); await p.waitForSelector("[data-testid=name-check]");
  assert.equal(hash(), "/names/778920306", "forward returns to Name Check");

  // Name Check direct load: Microsoft
  await p.goto(`${B}/#/names/594918104`); await p.waitForSelector("[data-testid=name-check]", { timeout: 90000 });
  assert.equal(await crumb(), "Name Check");
  assert.equal((await p.locator("h1").textContent()).trim(), "Microsoft Corp");
  assert.equal(await p.locator("[data-testid=name-cusip]").textContent(), "594918104");
  const st = Object.fromEntries(await p.locator("[data-testid=name-heat] .heat-chip").evaluateAll((e) => e.map((x) => [x.dataset.testid.slice(5), x.dataset.status])));
  assert.deepEqual(st, { griffin: "added", ackman: "cut", cohen: "added", loeb: "new", wood: "held", tepper: "none" });
  assert.match(await p.locator("[data-testid=heat-wood]").textContent(), /below your thresholds/);
  assert.equal(await p.locator("[data-testid=name-evidence] svg.sparkline").count(), 6);
  assert.match(await p.locator("[data-testid=name-options]").textContent(), /Calls .*Puts/);
  assert.equal(await overflow(), 0, `${name} name check overflow`);
  // The Floor toggle keeps the page and adds ?scope=floor
  await p.locator(".scope-toggle button", { hasText: "The Floor" }).click(); await p.waitForTimeout(500);
  assert.equal(hash(), "/names/594918104?scope=floor");
  await p.locator(".scope-toggle button", { hasText: "My Desk" }).click(); await p.waitForTimeout(300);
  // Chip -> Dossier
  await p.locator("[data-testid=heat-ackman]").click(); await p.waitForSelector("[data-testid=dossier]", { timeout: 60000 });
  assert.equal(hash(), "/dossiers/ackman");
  // Related classes
  await p.goto(`${B}/#/names/02079k305`); await p.waitForSelector("[data-testid=name-related]", { timeout: 90000 });
  assert.equal(hash(), "/names/02079K305", "CUSIP is uppercased in the URL");

  // Links in: move card byline, Crowd Check header, Watchlist
  await p.goto(`${B}/#/filers/leopold`); await p.waitForSelector(".move-card", { timeout: 90000 });
  await p.locator(".move-card .byline-link").first().click(); await p.waitForSelector("[data-testid=dossier]");
  assert.equal(hash(), "/dossiers/leopold");
  await p.goto(`${B}/#/cross-investor`); await p.waitForSelector("[data-testid^=name-link-]", { timeout: 90000 });
  await p.locator("[data-testid^=name-link-]").first().click(); await p.waitForSelector("[data-testid=name-check]");
  assert.match(hash(), /^\/names\/[0-9A-Z]{9}$/);
  await p.goto(`${B}/#/watchlist`); await p.waitForSelector("[data-testid=watch-dossier-buffett]", { timeout: 90000 });
  await p.locator("[data-testid=watch-dossier-buffett]").click(); await p.waitForSelector("[data-testid=dossier]");
  assert.equal(hash(), "/dossiers/buffett");

  // Missing pages fail politely
  await p.goto(`${B}/#/dossiers/nobody-here`); await p.waitForSelector("[data-testid=dossier-missing]", { timeout: 90000 });
  assert.match(await p.locator("[data-testid=dossier-missing]").textContent(), /isn't on your desk or The Floor/);
  await p.goto(`${B}/#/names/000000000`); await p.waitForSelector("[data-testid=name-empty],[data-testid=name-missing]", { timeout: 90000 });

  assert.deepEqual(errs, [], `${name} console errors`);
  console.log(name, "ok");
  await ctx.close();
}
await b.close();
console.log("qa-item12: PASS (Dossier, Name Check, links in, back/forward, scope, missing pages, no overflow, no console errors)");
