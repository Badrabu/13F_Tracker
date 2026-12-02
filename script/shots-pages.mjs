// v1.12 screenshots: Dossier and Name Check at 375/768/1280.
import { chromium } from "playwright";
const b = await chromium.launch();
const views = [["dossier", "/#/dossiers/leopold"], ["name", "/#/names/594918104"], ["alpha", "/#/names/02079K305"]];
for (const w of [375, 768, 1280]) {
  const ctx = await b.newContext({ viewport: { width: w, height: 1400 } });
  await ctx.route("**/api/**", (r) => r.continue({ headers: { ...r.request().headers(), "x-visitor-id": "qa-shots-v112" } }));
  const p = await ctx.newPage();
  p.on("console", (m) => m.type() === "error" && console.log("console error", m.text()));
  for (const [n, u] of views) {
    if (n === "alpha" && w !== 1280) continue;
    await p.goto("http://127.0.0.1:5000" + u);
    await p.waitForSelector("[data-testid=dossier],[data-testid=name-check],[data-testid=dossier-missing],[data-testid=name-missing]", { timeout: 90000 });
    await p.waitForTimeout(800);
    await p.screenshot({ path: `/tmp/p-${n}-${w}.png`, fullPage: true });
    console.log(n, w, "overflow", await p.evaluate(() => document.documentElement.scrollWidth - innerWidth));
  }
  await ctx.close();
}
await b.close();
