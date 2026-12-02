import assert from "node:assert/strict";
import { chromium } from "playwright";
import fs from "node:fs";

const out = "/agent/repos/13F_Tracker/docs/v1.17";
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch();

async function open(width, scheme) {
  const ctx = await b.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => console.log("pageerror", e.message));
  return { ctx, p };
}

const { ctx, p } = await open(1280, "dark");
await p.goto("http://127.0.0.1:5000/#/changes");
await p.getByTestId("hot-tape").waitFor({ timeout: 30000 });
assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), "dark");
const chip = await p.getByTestId("as-of-chip").innerText();
assert.match(chip, /^As of \d{4}-\d{2}-\d{2}( · (Filed|Latest filing) \d{4}-\d{2}-\d{2})?$/);
const font = await p.evaluate(() => getComputedStyle(document.body).fontFamily);
assert.match(font, /Inter/);
const mono = await p.evaluate(() => getComputedStyle(document.querySelector(".as-of-chip")).fontFamily);
assert.match(mono, /JetBrains Mono/);
const focus = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--focus").trim());
assert.equal(focus, "#E5B84B", focus);
assert.equal(await p.getByTestId("nav-Congress").innerText(), "Congress Disclosures");
await p.screenshot({ path: `${out}/desk-dark-1280.png` });

await p.getByTestId("nav-Congress").click();
await p.waitForURL((u) => u.hash.startsWith("#/congress"));
await p.getByRole("heading", { name: "Congress Disclosures" }).waitFor();
await p.screenshot({ path: `${out}/congress-dark-1280.png` });
await p.getByTestId("nav-Changes").click();
await p.waitForURL((u) => u.hash.startsWith("#/changes"));
assert.equal(await p.getByTestId("nav-Changes").getAttribute("aria-current"), "page");
assert.equal(await p.getByTestId("nav-Congress").getAttribute("aria-current"), null);

await p.goto("http://127.0.0.1:5000/#/dossiers/leopold");
await p.getByTestId("dossier").waitFor({ timeout: 30000 });
await p.screenshot({ path: `${out}/dossier-dark-1280.png` });
await p.goto("http://127.0.0.1:5000/#/names/594918104");
await p.getByTestId("name-check").waitFor({ timeout: 30000 });
await p.screenshot({ path: `${out}/name-dark-1280.png` });

await p.getByTestId("theme-toggle").click();
assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), "light");
const lightFocus = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--gold").trim());
assert.equal(lightFocus, "#A97A0E");
await p.screenshot({ path: `${out}/name-light-1280.png` });
await p.reload();
await p.getByTestId("name-check").waitFor();
assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), "light", "saved choice survives reload");
await ctx.close();

const lightOs = await open(1280, "light");
await lightOs.p.goto("http://127.0.0.1:5000/#/changes");
await lightOs.p.evaluate(() => localStorage.removeItem("filing-watch-theme"));
await lightOs.p.reload();
await lightOs.p.getByTestId("hot-tape").waitFor();
assert.equal(await lightOs.p.evaluate(() => document.documentElement.dataset.theme), "dark", "dark by default even on a light OS");
await lightOs.ctx.close();

const darkOs = await open(375, "dark");
await darkOs.p.goto("http://127.0.0.1:5000/#/changes");
await darkOs.p.evaluate(() => localStorage.removeItem("filing-watch-theme"));
await darkOs.p.reload();
await darkOs.p.getByTestId("hot-tape").waitFor();
assert.equal(await darkOs.p.evaluate(() => document.documentElement.dataset.theme), "dark");
assert.equal(await darkOs.p.locator(".mobile-tabs").isVisible(), true);
await darkOs.p.screenshot({ path: `${out}/moves-dark-375.png` });
await darkOs.p.getByTestId("nav-more").click();
await darkOs.p.getByTestId("nav-Congress").waitFor();
await darkOs.p.screenshot({ path: `${out}/more-dark-375.png` });
await darkOs.ctx.close();

await b.close();
console.log("qa-theme: PASS", chip);
