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
  if (name === "mobile") await p.getByTestId("nav-more").click();
  await p.locator("[data-testid=nav-Sources]").click();
  out[name + "_afterClick"] = [p.url().split("#")[1], await crumb()];
  await p.goBack(); await p.waitForTimeout(400);
  out[name + "_back"] = [p.url().split("#")[1], await crumb()];
  await p.goForward(); await p.waitForTimeout(400);
  out[name + "_forward"] = [p.url().split("#")[1], await crumb()];
  // Congress filer: category switches and the heading stays factual
  await p.goto("http://127.0.0.1:5000/#/filers/pelosi", { waitUntil: "networkidle" }); await p.waitForTimeout(800);
  out[name + "_pelosi"] = [await p.locator("select").evaluateAll((s) => s.map((x) => x.value)), await p.locator(".eyebrow").first().textContent()];
  // Quarter in the URL: direct load, picker -> hash, back to latest, unknown and malformed quarters
  const pickerVal = () => p.locator("[data-testid=quarter-picker] select, select[data-testid=quarter-picker]").first().inputValue();
  await p.goto("http://127.0.0.1:5000/#/filers/leopold?q=2026-Q2", { waitUntil: "networkidle" });
  await p.waitForFunction(() => document.querySelector(".eyebrow")?.textContent?.includes("Q1 2026 → Q2 2026"), null, { timeout: 30000 });
  out[name + "_qDirect"] = [p.url().split("#")[1], await pickerVal(), await p.locator(".eyebrow").first().textContent(), await p.locator(".move-card .move-evidence span").first().textContent()];
  await p.locator("[data-testid=nav-Options]").click(); await p.waitForTimeout(500);
  out[name + "_qCarry"] = p.url().split("#")[1];
  const pick = p.locator("[data-testid=quarter-picker] select, select[data-testid=quarter-picker]").first();
  await pick.selectOption("2026-09-30"); await p.waitForFunction(() => location.hash === "#/options", null, { timeout: 30000 });
  out[name + "_qLatest"] = p.url().split("#")[1];
  await pick.selectOption("2026-06-30"); await p.waitForFunction(() => location.hash === "#/options?q=2026-Q2", null, { timeout: 30000 });
  out[name + "_qPick"] = p.url().split("#")[1];
  await p.goto("http://127.0.0.1:5000/#/changes?q=2024-Q1", { waitUntil: "networkidle" });
  await p.waitForFunction(() => location.hash === "#/changes" && document.querySelector(".notice"), null, { timeout: 30000 });
  out[name + "_qOld"] = [p.url().split("#")[1], await pickerVal(), await p.locator(".notice").textContent().catch(() => null)];
  const fresh2 = await ctx.newPage(); fresh2.on("pageerror", (e) => errs.push(e.message));
  await fresh2.goto("http://127.0.0.1:5000/#/options?q=latest", { waitUntil: "networkidle" }); await fresh2.waitForSelector(".option-card"); await fresh2.waitForTimeout(500);
  out[name + "_qBad"] = [fresh2.url().split("#")[1], await fresh2.locator(".notice").textContent().catch(() => null)];
  if (name === "desktop") await p.goto("http://127.0.0.1:5000/#/options?q=2026-Q2", { waitUntil: "networkidle" }), await p.waitForSelector(".option-card"), await p.screenshot({ path: "/tmp/r-desktop-q2.png" });
  await fresh2.close();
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
