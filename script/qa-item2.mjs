import { chromium } from "playwright";
const b = await chromium.launch();
const out = {};
for (const [name, vp] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]]) {
  const ctx = await b.newContext({ viewport: vp });
  await ctx.route("http://127.0.0.1:5000/api/**", (r) => r.continue({ headers: { ...r.request().headers(), "x-visitor-id": "qa-item2" } }));
  const p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await p.goto("http://127.0.0.1:5000/", { waitUntil: "networkidle" });
  await p.waitForSelector(".move-card", { timeout: 60000 });
  out[name + "_labels"] = await p.$$eval(".move-card .tag", (t) => [...new Set(t.map((x) => x.textContent.trim()))].slice(0, 12));
  // Options
  await p.locator("nav button", { hasText: "Options" }).click();
  await p.waitForSelector("[data-testid^=options-book-]");
  out[name + "_books"] = await p.$$eval("[data-testid^=options-book-]", (t) => t.map((x) => x.textContent));
  out[name + "_optCount"] = await p.locator(".options-view .result-line span").first().textContent();
  await p.screenshot({ path: `/tmp/opt-${name}.png`, fullPage: false });
  await p.click("[data-testid=toggle-high-volume]");
  out[name + "_optCountHV"] = await p.locator(".options-view .result-line span").first().textContent();
  await p.click("[data-testid=toggle-high-volume]");
  // Congress
  await p.locator("nav button", { hasText: "Changes" }).click();
  await p.waitForSelector(".move-card");
  const sel = p.locator("select").filter({ has: p.locator("option[value=Congress]") }).first();
  await sel.selectOption("Congress");
  await p.waitForSelector("[data-testid=readouts]");
  out[name + "_readouts"] = await p.$$eval(".readout-card h2", (t) => t.map((x) => x.textContent));
  out[name + "_disclosed"] = await p.$$eval(".readout-card, .readout-summary", (c) => c.every((x) => x.textContent.includes("not an official summary or advice")));
  await p.screenshot({ path: `/tmp/ro-${name}.png`, fullPage: false });
  await p.click("[data-testid=more-readouts]");
  await p.locator("[data-testid=readout-20035143] summary").click();
  await p.locator("[data-testid=readout-20035143]").screenshot({ path: `/tmp/ro-card-${name}.png` });
  // overflow check
  out[name + "_overflow"] = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  out[name + "_errors"] = errs;
  await ctx.close();
}
console.log(JSON.stringify(out, null, 1));
await b.close();
