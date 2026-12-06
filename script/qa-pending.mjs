// Pending-fund browser check. Needs the app on QA_BASE (default http://127.0.0.1:5000) and Playwright's Chromium.
// Usage: npm run qa:pending
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.QA_BASE || "http://127.0.0.1:5000";
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const workspace = await page.request.get(`${base}/api/workspace`);
assert.equal(workspace.ok(), true, await workspace.text());
const state = await workspace.json();
const id = "cik-0001541617";
if (!state.investors.some((i) => i.id === id && !i.removed)) {
  state.investors.push({
    id, name: "Altimeter", firm: "Altimeter Capital Management, LP", category: "13F",
    url: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=0001541617&type=13F-HR",
    priority: false, paused: false, muted: false, removed: false,
  });
}
const saved = await page.request.put(`${base}/api/workspace`, { data: state });
assert.equal(saved.ok(), true, await saved.text());
await page.goto(`${base}/#/watchlist`, { waitUntil: "networkidle" });
await page.waitForTimeout(3000);
assert.equal(await page.locator(".spin:visible").count(), 0, "a spinner was still visible");
const button = page.locator(`[data-testid="follow-${id}"], [data-testid="investor-${id}"] .follow-button`).first();
await button.waitFor();
assert.equal(await button.getAttribute("data-state"), "Queued");
await page.locator("[data-testid=\"pending-funds\"]").waitFor();
assert.match(await page.locator("[data-testid=\"pending-0001541617\"]").innerText(), /0001541617/);
await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
await page.locator("[data-testid=\"copy-ciks\"]").click();
assert.match(await page.evaluate(() => navigator.clipboard.readText()), /0001541617/);
await page.goto(`${base}/#/funds/${id}`, { waitUntil: "networkidle" });
await page.locator("[data-testid=\"fund-not-loaded\"]").waitFor();
assert.match(await page.locator("[data-testid=\"fund-not-loaded\"]").innerText(), /no filings in the site yet/i);
assert.equal(await page.locator(".skeleton:visible").count(), 0);
assert.deepEqual(errors, []);
await browser.close();
console.log("qa-pending: PASS");
