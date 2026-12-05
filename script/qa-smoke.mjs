// Browser smoke for the upgrade. Needs a server (default http://127.0.0.1:5000) and Playwright's Chromium.
// Usage: node script/qa-smoke.mjs
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.QA_BASE || "http://127.0.0.1:5000";
const routes = [
  ["changes", "#/changes"],
  ["cross-investor", "#/cross-investor"],
  ["rotation-bars", "#/rotation?view=bars"],
  ["rotation-heat", "#/rotation?view=heat"],
  ["rotation-quad", "#/rotation?view=quad"],
  ["options", "#/options"],
  ["congress", "#/congress"],
  ["watchlist", "#/watchlist"],
  ["dossiers", "#/dossiers"],
  ["loeb", "#/dossiers/loeb"],
  ["meta", "#/names/30303M102"],
  ["compare", "#/compare?a=loeb&b=tepper"],
  ["sources", "#/sources"],
  ["preferences", "#/preferences"],
];
const widths = [375, 768, 1280];
const themes = ["dark", "light"];
const bad = /\$\{[A-Za-z_]+\}|\bundefined\b|\bNaN\b|\[object Object\]/;
const caveat = "13F is a quarter-end snapshot of long US equity positions";
const out = "qa-artifacts/after";
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const failures = [];
for (const theme of themes) {
  for (const width of widths) {
    const ctx = await browser.newContext({ viewport: { width, height: 820 }, reducedMotion: "reduce" });
    await ctx.addInitScript((t) => localStorage.setItem("filing-watch-theme", t), theme);
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    for (const [name, hash] of routes) {
      try {
        await page.goto(base + "/" + hash, { waitUntil: "domcontentloaded" });
        await page.locator("h1").first().waitFor({ timeout: 90000 });
        await page.locator("[data-testid=data-health]").first().waitFor({ timeout: 90000 });
        const h1 = await page.locator("h1").count();
        assert.equal(h1, 1, `${name} h1 count ${h1}`);
        const text = await page.locator("body").innerText();
        assert.equal(bad.test(text), false, `${name} bad text`);
        if (!["watchlist", "preferences", "dossiers"].includes(name)) {
          assert.ok(text.includes(caveat) || text.includes("Quarter-end snapshot of long US equity positions"), `${name} caveat`);
        }
        assert.ok(await page.locator("[data-testid=data-health]").count() >= 1, `${name} data health`);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(overflow <= 1, `${name} overflow ${overflow}`);
        const clipped = await page.locator(".tape-chip").evaluateAll((els) => els.some((el) => el.scrollWidth > el.clientWidth + 2));
        assert.equal(clipped, false, `${name} clipped tape`);
        await page.screenshot({ path: `${out}/${name}-${width}-${theme}.png`, fullPage: false });
        assert.deepEqual(errors, [], errors.join("\n"));
        console.log("ok", theme, width, name);
      } catch (e) {
        failures.push(`${theme} ${width} ${name}: ${e.message}`);
        console.error("FAIL", theme, width, name, e.message);
      }
    }
    await ctx.close();
  }
}
await browser.close();
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`qa-smoke: PASS (${routes.length} routes × ${widths.length} widths × ${themes.length} themes)`);
