import { chromium } from "playwright";
const b = await chromium.launch();
const views = [["changes", "/#/filers/leopold"], ["options", "/#/options"], ["sources", "/#/sources"], ["congress", "/#/filers/pelosi"], ["cross", "/#/cross-investor"]];
for (const w of [375, 768, 1280]) {
  const ctx = await b.newContext({ viewport: { width: w, height: 1100 } });
  await ctx.route("**/api/**", (r) => r.continue({ headers: { ...r.request().headers(), "x-visitor-id": "qa-shots-v110" } }));
  const p = await ctx.newPage();
  for (const [n, u] of views) {
    if (w !== 1280 && !["changes", "options"].includes(n)) continue;
    await p.goto("http://127.0.0.1:5000" + u); await p.waitForSelector(".breadcrumb strong", { timeout: 60000 }); await p.waitForTimeout(1500);
    await p.screenshot({ path: `/tmp/n-${n}-${w}.png` });
    const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    console.log(n, w, "overflow", ov);
  }
  if (w === 1280) { await p.goto("http://127.0.0.1:5000/#/filers/leopold"); await p.waitForSelector(".move-card"); await p.locator(".move-card").first().getByText("View evidence").click(); await p.waitForTimeout(800); await p.screenshot({ path: "/tmp/n-dialog.png" });
    await p.goto("http://127.0.0.1:5000/#/sources"); await p.waitForTimeout(1500); await p.locator("[data-testid=fine-print-snapshot]").scrollIntoViewIfNeeded(); await p.screenshot({ path: "/tmp/n-method.png" });
    await p.locator(".footer").scrollIntoViewIfNeeded(); await p.screenshot({ path: "/tmp/n-footer.png" }); }
  await ctx.close();
}
await b.close();
