// v1.9 browser QA: My Desk / The Floor, Find a filer, Follow button states, empty desk, follow-list export/import.
// Run against a LOCAL-mode server (SUPABASE_* empty) so test follows never reach the production follower registry.
// Usage: node script/qa-item9.mjs   (server on 127.0.0.1:5000)
import { chromium } from "playwright";
import fs from "node:fs";
const BASE = `http://127.0.0.1:${process.env.QA_LOCAL_PORT || "5000"}`;
const storage = await (await fetch(BASE + "/api/storage")).json();
if (storage.mode !== "local") { console.error("qa-item9 needs a local-mode server (SUPABASE_* empty)."); process.exit(2); }
const run = Date.now().toString(36);
const b = await chromium.launch(); const out = {}; const errs = [];
const api = async (visitor, method, path, body) => {
  const r = await fetch(BASE + path, { method, headers: { "x-visitor-id": visitor, "content-type": "application/json" }, body: body && JSON.stringify(body) });
  return r.json();
};
async function page(visitor, vp) {
  const ctx = await b.newContext({ viewport: vp, reducedMotion: "reduce", acceptDownloads: true });
  await ctx.route(BASE + "/api/**", (r) => r.continue({ headers: { ...r.request().headers(), "x-visitor-id": visitor } }));
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errs.push(`${visitor}: ${e.message}`));
  p.on("console", (m) => m.type() === "error" && !/status of 400/.test(m.text()) && errs.push(`${visitor}: ${m.text()}`));
  return { ctx, p };
}
const ready = (p) => p.waitForSelector(".breadcrumb strong", { timeout: 60000 });
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const state = (p, id) => p.locator(`[data-testid="${id}"]`).getAttribute("data-state");

// 1. Desktop: desk/floor toggle, URL, filer page follow button, unfollow -> stays on The Floor
{
  const v = `qa9-a-${run}`, { ctx, p } = await page(v, { width: 1280, height: 900 });
  await p.goto(BASE + "/#/changes", { waitUntil: "networkidle" }); await ready(p);
  out.deskDefault = await p.locator("[data-testid=scope-desk]").getAttribute("aria-pressed");
  await p.click("[data-testid=scope-floor]");
  await p.waitForFunction(() => location.hash === "#/changes?scope=floor");
  out.floorHash = await p.evaluate(() => location.hash);
  out.floorNote = await p.locator("[data-testid=floor-note]").isVisible();
  await p.screenshot({ path: "/tmp/v19-floor-1280.png" });
  // Filer page: Following -> unfollow -> Follow, now shown on The Floor
  await p.goto(BASE + "/#/filers/leopold", { waitUntil: "networkidle" }); await p.waitForSelector("[data-testid=follow-filer]");
  out.filerFollowing = await state(p, "follow-filer");
  await p.click("[data-testid=follow-filer]"); await p.click("[data-testid=confirm-remove]");
  await p.waitForFunction(() => document.querySelector("[data-testid=follow-filer]")?.getAttribute("data-state") === "Follow");
  await p.waitForFunction(() => location.hash.includes("scope=floor"));
  await p.waitForSelector(".move-card");
  out.afterUnfollow = [await state(p, "follow-filer"), await p.evaluate(() => location.hash), await p.locator(".move-card").count() > 0];
  await p.click("[data-testid=follow-filer]");
  await p.waitForFunction(() => document.querySelector("[data-testid=follow-filer]")?.getAttribute("data-state") === "Following");
  out.refollow = await state(p, "follow-filer");
  // Find a filer: local starter match + mocked SEC results (fresh, stale, not a 13F filer)
  await p.route(BASE + "/api/sec-search**", (r) => r.fulfill({ json: { results: [
    { cik: "1549575", entity: "DALAL STREET, LLC", latest13F: { period: "2026-09-30", filed: "2026-11-10", form: "13F-HR" } },
    { cik: "1067983", entity: "BERKSHIRE HATHAWAY INC", latest13F: { period: "2026-09-30", filed: "2026-11-14", form: "13F-HR" } },
    { cik: "9990001", entity: "OLD QUIET FUND LP", latest13F: { period: "2024-03-31", filed: "2024-05-01", form: "13F-HR" } },
    { cik: "9990002", entity: "NOT A FILER INC", latest13F: null },
  ] } }));
  await p.fill("[data-testid=find-filer]", "berkshire");
  await p.waitForSelector("[data-testid=find-sec-1549575]");
  out.findLocal = await p.locator("[data-testid=find-local-buffett]").innerText();
  out.findBerkshireDeduped = await p.locator("[data-testid=find-sec-1067983]").count();
  out.findStale = await p.locator("[data-testid=find-stale-9990001]").isVisible();
  out.findNotFiler = await p.locator("[data-testid=find-sec-9990002]").innerText();
  await p.screenshot({ path: "/tmp/v19-find-1280.png" });
  await p.click("[data-testid=find-follow-1549575]");
  out.findLoading = await state(p, "find-follow-1549575");
  await p.waitForFunction(() => document.querySelector("[data-testid=find-follow-1549575]")?.getAttribute("data-state") === "Following", null, { timeout: 90000 });
  out.findFollowed = await state(p, "find-follow-1549575");
  out.findText = await p.locator("[data-testid=find-sec-1549575]").innerText();
  await p.keyboard.press("Escape");
  out.escCloses = await p.locator("[data-testid=find-filer-results]").count();
  // Export follows
  await p.click("[data-testid=nav-Watchlist]"); await p.waitForSelector("[data-testid=export-follows]");
  const [dl] = await Promise.all([p.waitForEvent("download"), p.click("[data-testid=export-follows]")]);
  await dl.saveAs("/tmp/v19-follows.json");
  const exp = JSON.parse(fs.readFileSync("/tmp/v19-follows.json", "utf8"));
  out.export = [exp.format, exp.follows.length, exp.follows.some((f) => /CIK=1549575/.test(f.url))];
  await p.screenshot({ path: "/tmp/v19-watchlist-1280.png" });
  await ctx.close();
}
// 2. Empty desk (375 mobile): 6 suggestions, follow one, then import the exported list
{
  const v = `qa9-b-${run}`;
  const ws = await api(v, "GET", "/api/workspace");
  await api(v, "PUT", "/api/workspace", { ...ws, investors: ws.investors.map((i) => ({ ...i, removed: true })) });
  const { ctx, p } = await page(v, { width: 375, height: 812 });
  await p.goto(BASE + "/#/changes", { waitUntil: "networkidle" }); await p.waitForSelector("[data-testid=empty-desk]");
  out.emptyText = await p.locator("[data-testid=empty-desk] h2").innerText();
  out.suggestions = await p.locator(".suggest-card").count();
  out.mobileOverflowEmpty = await overflow(p);
  await p.screenshot({ path: "/tmp/v19-empty-375.png", fullPage: true });
  await p.click("[data-testid=follow-pelosi]");
  await p.waitForSelector("[data-testid=empty-desk]", { state: "detached" });
  out.afterSuggest = await p.locator("[data-testid=metric-following]").innerText();
  await p.click("[data-testid=nav-Watchlist]"); await p.waitForSelector("[data-testid=import-follows-file]", { state: "attached" });
  await p.setInputFiles("[data-testid=import-follows-file]", "/tmp/v19-follows.json");
  await p.waitForSelector("[data-testid=import-summary]");
  out.importSummary = await p.locator("[data-testid=import-summary]").innerText();
  await p.screenshot({ path: "/tmp/v19-import-375.png" });
  await p.click("[data-testid=confirm-import-follows]");
  await p.waitForFunction(() => /Followed \d+ names/.test(document.querySelector("[data-testid=save-status]")?.textContent || ""));
  out.importNotice = await p.locator("[data-testid=save-status]").innerText();
  const after = await api(v, "GET", "/api/workspace");
  out.importedFollows = after.investors.filter((i) => !i.removed).length;
  // Bad file
  fs.writeFileSync("/tmp/v19-bad.json", JSON.stringify({ format: "filing-watch-workspace-v1" }));
  await p.setInputFiles("[data-testid=import-follows-file]", "/tmp/v19-bad.json");
  out.badFile = await p.locator("[data-testid=import-follows-error]").innerText();
  out.mobileOverflowWatchlist = await overflow(p);
  // Mobile find-a-filer is reachable and wide
  await p.goto(BASE + "/#/changes?scope=floor", { waitUntil: "networkidle" }); await ready(p);
  const box = await p.locator("[data-testid=find-filer]").boundingBox();
  out.mobileFindWidth = Math.round(box.width);
  await p.fill("[data-testid=find-filer]", "pelosi");
  await p.waitForSelector("[data-testid=find-local-pelosi]");
  out.mobileOverflowFind = await overflow(p);
  await p.screenshot({ path: "/tmp/v19-find-375.png" });
  await ctx.close();
}
// 3. 768 tablet: floor and desk render without horizontal overflow
{
  const { ctx, p } = await page(`qa9-c-${run}`, { width: 768, height: 1000 });
  for (const h of ["/#/changes", "/#/changes?scope=floor", "/#/cross-investor?scope=floor", "/#/options", "/#/watchlist"]) {
    await p.goto(BASE + h, { waitUntil: "networkidle" }); await ready(p);
    out[`overflow768 ${h}`] = await overflow(p);
  }
  await p.goto(BASE + "/#/changes", { waitUntil: "networkidle" }); await ready(p);
  await p.screenshot({ path: "/tmp/v19-desk-768.png" });
  await ctx.close();
}
await b.close();
out.errors = errs;
console.log(JSON.stringify(out, null, 1));
