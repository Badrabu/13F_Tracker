import { chromium } from "playwright";
const b = await chromium.launch(); const out = {};
for (const [name, vp] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]]) {
  const ctx = await b.newContext({ viewport: vp, reducedMotion: "reduce" });
  await ctx.route("http://127.0.0.1:5000/api/**", (r) => r.continue({ headers: { ...r.request().headers(), "x-visitor-id": "qa-item7" } }));
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  const crumb = () => p.locator(".breadcrumb strong").textContent();
  // Direct loads
  for (const slug of ["sources", "options", "watchlist", "preferences", "cross-investor"]) {
    await p.goto(`http://127.0.0.1:5000/#/${slug}`, { waitUntil: "networkidle" });
    await p.waitForSelector(".breadcrumb strong", { timeout: 60000 });
    out[`${name}_${slug}`] = await crumb();
  }
  // Filer page
  await p.goto("http://127.0.0.1:5000/#/filers/leopold", { waitUntil: "networkidle" });
  await p.waitForSelector(".move-card");
  out[name + "_filer"] = [await crumb(), await p.locator(".move-card .investor-byline").evaluateAll((e) => [...new Set(e.map((x) => x.textContent.trim()))])];
  out[name + "_eyebrow"] = await p.locator(".eyebrow").first().textContent();
  out[name + "_card"] = await p.locator(".move-card .move-evidence span").first().textContent();
  await p.screenshot({ path: `/tmp/r-${name}-filer.png` });
  // Nav click pushes history; back returns to filer link
  await p.locator("[data-testid=nav-Sources]").click();
  out[name + "_afterClick"] = [p.url().split("#")[1], await crumb()];
  await p.goBack(); await p.waitForTimeout(400);
  out[name + "_back"] = [p.url().split("#")[1], await crumb()];
  await p.goForward(); await p.waitForTimeout(400);
  out[name + "_forward"] = [p.url().split("#")[1], await crumb()];
  // Congress filer: category switches and the heading stays factual
  await p.goto("http://127.0.0.1:5000/#/filers/pelosi", { waitUntil: "networkidle" }); await p.waitForTimeout(800);
  out[name + "_pelosi"] = [await p.locator("select").evaluateAll((s) => s.map((x) => x.value)), await p.locator(".eyebrow").first().textContent()];
  // Unknown filer
  await p.goto("http://127.0.0.1:5000/#/filers/nobody", { waitUntil: "networkidle" }); await p.waitForSelector(".move-card");
  out[name + "_unknown"] = [p.url().split("#")[1], await p.locator(".notice").textContent().catch(() => null)];
  // Options card date
  await p.goto("http://127.0.0.1:5000/#/options", { waitUntil: "networkidle" }); await p.waitForSelector(".option-card");
  out[name + "_optcard"] = await p.locator(".option-card .move-evidence span").first().textContent();
  // Skip link: first focusable on a fresh load, moves focus to main, keeps the route
  const fresh = await ctx.newPage(); fresh.on("pageerror", (e) => errs.push(e.message));
  await fresh.goto("http://127.0.0.1:5000/#/options", { waitUntil: "networkidle" }); await fresh.waitForSelector(".option-card");
  await fresh.keyboard.press("Tab"); const first = await fresh.evaluate(() => document.activeElement?.className);
  await fresh.keyboard.press("Enter"); await fresh.waitForTimeout(300);
  out[name + "_skip"] = [first, await fresh.evaluate(() => document.activeElement?.id), fresh.url().split("#")[1], await fresh.locator(".breadcrumb strong").textContent()];
  await fresh.close();
  await p.screenshot({ path: `/tmp/r-${name}-options.png` });
  out[name + "_errors"] = errs; await ctx.close();
}
await b.close(); console.log(JSON.stringify(out, null, 1));
