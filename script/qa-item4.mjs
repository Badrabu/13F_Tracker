import { chromium } from "playwright";
const b = await chromium.launch(); const out = {};
for (const [name, vp] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]]) {
  const ctx = await b.newContext({ viewport: vp });
  await ctx.route("http://127.0.0.1:5000/api/**", (r) => r.continue({ headers: { ...r.request().headers(), "x-visitor-id": "qa-item4" } }));
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await p.goto("http://127.0.0.1:5000/", { waitUntil: "networkidle" });
  await p.waitForSelector(".move-card", { timeout: 60000 });
  await p.locator(".move-card").first().getByText("View evidence").click();
  await p.waitForSelector("[data-testid=move-evidence] [data-testid=row-note]");
  out[name + "_dialog"] = await p.getByTestId("move-evidence").getByTestId("row-note").allTextContents();
  await p.getByTestId("move-evidence").locator("h3", { hasText: "Original evidence" }).scrollIntoViewIfNeeded();
  await p.screenshot({ path: `/tmp/u-${name}-dialog.png` });
  await p.keyboard.press("Escape");
  if (name === "mobile") await p.getByTestId("nav-more").click();
  await p.locator("[data-testid=nav-Sources]").click();
  await p.waitForSelector(".source-table [data-testid=row-note]");
  const cohen = p.locator(".source-table article", { hasText: "Point72" });
  out[name + "_cohen"] = await cohen.locator("[data-testid=row-note]").allTextContents();
  await cohen.scrollIntoViewIfNeeded(); await p.screenshot({ path: `/tmp/u-${name}-sources.png` });
  out[name + "_errors"] = errs; await ctx.close();
}
await b.close(); console.log(JSON.stringify(out, null, 1));
