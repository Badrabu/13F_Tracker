import { chromium } from "playwright";
const b = await chromium.launch();
const out = {};
for (const [name, vp] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]]) {
  const ctx = await b.newContext({ viewport: vp });
  await ctx.route("http://127.0.0.1:5000/api/**", async (r) => {
    const headers = { ...r.request().headers(), "x-visitor-id": "qa-item3" };
    // Simulate one filer still awaiting its filing so the UI state can be checked against real data.
    if (r.request().url().includes("/api/research") && process.env.SIM_AWAIT) {
      const res = await r.fetch({ headers }); const d = await res.json();
      const c = d.coverage.find((x) => x.investorId === "buffett"); Object.assign(c, { status: "Awaiting filing", comparedThrough: "2026-06-30", latestPeriod: "2026-06-30" });
      d.moves = d.moves.filter((m) => m.investorId !== "buffett");
      return r.fulfill({ response: res, json: d });
    }
    return r.continue({ headers });
  });
  const p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await p.goto("http://127.0.0.1:5000/", { waitUntil: "networkidle" });
  await p.waitForSelector(".move-card", { timeout: 60000 });
  const pick = p.locator("[data-testid=quarter-picker]").first();
  out[name + "_options"] = await pick.locator("option").allTextContents();
  out[name + "_scope"] = await p.locator(".scope-line span").first().textContent();
  out[name + "_cards"] = await p.locator(".move-card").count();
  await p.screenshot({ path: `/tmp/q-${name}-default.png` });
  await pick.selectOption("2026-06-30");
  await p.waitForFunction(() => document.querySelector(".scope-line span")?.textContent?.includes("Q1 2026"), null, { timeout: 30000 });
  out[name + "_scopeQ2"] = await p.locator(".scope-line span").first().textContent();
  await p.screenshot({ path: `/tmp/q-${name}-q2.png` });
  for (const v of ["Cross-investor", "Options"]) {
    await p.locator(`[data-testid="nav-${v}"]`).click();
    await p.waitForTimeout(600);
    out[name + "_" + v] = [await p.locator(".scope-line span").first().textContent(), await p.locator("[data-testid=quarter-picker]").first().inputValue()];
    await p.screenshot({ path: `/tmp/q-${name}-${v}.png` });
  }
  if (name === "mobile") await p.getByTestId("nav-more").click();
  await p.locator("[data-testid=nav-Sources]").click();
  await p.waitForSelector(".methodology");
  out[name + "_method"] = await p.locator(".method-grid h3").allTextContents();
  out[name + "_awaitTags"] = await p.locator(".source-table .tag", { hasText: "Awaiting" }).allTextContents();
  await p.locator("text=Quarter-end snapshots").scrollIntoViewIfNeeded();
  await p.screenshot({ path: `/tmp/q-${name}-sources.png` });
  if (process.env.SIM_AWAIT) { await p.locator("[data-testid=nav-Options]").click(); await p.waitForTimeout(500); out[name+"_note"] = await p.locator("[data-testid=awaiting-note]").first().textContent().catch(()=>null); await p.screenshot({ path: `/tmp/q-${name}-await.png` }); }
  out[name + "_errors"] = errs;
  await ctx.close();
}
await b.close();
console.log(JSON.stringify(out, null, 1));
