// v1.13 screenshots: The Moves with the Hot Tape at 375/768/1280.
import { chromium } from "playwright";
const b = await chromium.launch();
for (const w of [375, 768, 1280]) {
  const ctx = await b.newContext({ viewport: { width: w, height: 1000 } });
  await ctx.route("**/api/**", (r) => r.continue({ headers: { ...r.request().headers(), "x-visitor-id": "qa-shots-v113" } }));
  const p = await ctx.newPage();
  await p.goto("http://127.0.0.1:5000/#/changes"); await p.waitForSelector("[data-testid=hot-tape] .tape-chip", { timeout: 90000 }); await p.waitForTimeout(800);
  await p.screenshot({ path: `/tmp/t-moves-${w}.png` });
  await p.locator("[data-testid=hot-tape]").screenshot({ path: `/tmp/t-strip-${w}.png` });
  await p.locator(".tape-chip").first().hover(); await p.locator("[data-testid=hot-tape]").screenshot({ path: `/tmp/t-hover-${w}.png` });
  console.log(w, "overflow", await p.evaluate(() => document.documentElement.scrollWidth - innerWidth));
  await ctx.close();
}
await b.close();
