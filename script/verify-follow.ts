// Shared filing cache + follow model (v1.8). Offline: a fake SEC endpoint, a temp runtime dir, no Supabase.
// Usage: npx tsx script/verify-follow.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fw-follow-"));
process.env.FILING_WATCH_RUNTIME = path.join(tmp, "runtime");
for (const k of ["SUPABASE_URL", "SUPABASE_ANON_KEY", "FILING_WATCH_DB_TOKEN"]) process.env[k] = ""; // dotenv won't override
const dataDir = path.join(tmp, "data");
fs.mkdirSync(dataDir, { recursive: true });
fs.copyFileSync("data/lilu.json", path.join(dataDir, "lilu.json"));

const { importInvestor, setPublicFetcher, runRefresh, scopePath } = await import("../server/ingest");
const F = await import("../server/follows");
const { enqueueImport } = await import("../server/importQueue");
const { loadResearch } = await import("../server/research");
const { privateScope } = await import("../server/durable");
const { initialState } = await import("../shared/seed");
const { FOLLOW_CAP, COLD_AFTER_DAYS } = await import("../server/config");
type WS = typeof initialState;

// ---- fake SEC: three quarters per CIK built from Li Lu's stored rows (shares nudged so moves exist) ----
const lilu = JSON.parse(fs.readFileSync("data/lilu.json", "utf8"));
const periods = ["2026-09-30", "2026-06-30", "2026-03-31"];
const xml = (q: number) => {
  const rows = lilu.docs[0].rows.slice(0, 8).map((r: any, i: number) => ({ ...r, shares: r.shares + (i === q ? 0 : q * 1000 + i) }));
  return `<tableEntryTotal>${rows.length}</tableEntryTotal>` + rows.map((r: any) =>
    `<infoTable><nameOfIssuer>${r.name}</nameOfIssuer><titleOfClass>${r.class}</titleOfClass><cusip>${r.cusip}</cusip><value>${r.value}</value><shrsOrPrnAmt><sshPrnamt>${r.shares}</sshPrnamt><sshPrnamtType>SH</sshPrnamtType></shrsOrPrnAmt></infoTable>`).join("");
};
const calls: { url: string; at: number }[] = [];
const failing = new Set<string>();
setPublicFetcher((async (input: any) => {
  const url = String(input); calls.push({ url, at: Date.now() });
  const cik = url.match(/CIK0*(\d+)\.json/)?.[1] || url.match(/edgar\/data\/(\d+)\//)?.[1] || "";
  if (failing.has(cik)) return new Response("nope", { status: 404 });
  if (url.includes("/submissions/")) return Response.json({ name: `QA FUND ${cik}`, filings: { files: [], recent: {
    accessionNumber: periods.map((_, i) => `0000${cik}-26-00000${i}`), form: periods.map(() => "13F-HR"),
    reportDate: periods, filingDate: ["2026-11-14", "2026-08-14", "2026-05-15"] } } });
  const i = Number(url.match(/-26-00000(\d)\.txt$/)?.[1]);
  return new Response(xml(i));
}) as typeof fetch);
const fetchesFor = (cik: string) => calls.filter((c) => c.url.includes(`CIK${cik.padStart(10, "0")}`) || c.url.includes(`/data/${cik}/`)).length;

const custom = (id: string, cik: string) => ({ id, name: `QA ${id}`, firm: `QA firm ${id}`, category: "13F" as const,
  url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cik}&type=13F-HR`, priority: false, paused: false, muted: false, removed: false });
const ws = (...extra: ReturnType<typeof custom>[]): WS => ({ ...structuredClone(initialState), investors: [...structuredClone(initialState).investors, ...extra] });
const research = (v: string, w: WS) => loadResearch(v, dataDir, { custom: F.followedCustom(w) });
const sharedFiles = () => fs.existsSync(path.join(process.env.FILING_WATCH_RUNTIME!, "shared", "filings")) ? fs.readdirSync(path.join(process.env.FILING_WATCH_RUNTIME!, "shared", "filings")) : [];
const day = 864e5, t0 = new Date("2026-12-01T12:00:00Z");

// 1. Two viewers follow the same CIK: filings stored once, second follow makes no SEC request.
const A = "qa-viewer-a", B = "qa-viewer-b", C = "qa-viewer-c";
const invA = custom("custom-a", "9999001"), invB = custom("custom-b", "9999001");
let wsA = ws(invA), wsB = ws(invB);
await F.syncFollows(A, wsA, t0);
const r1 = await importInvestor(invA, A, { reuse: true });
assert.equal(r1.status, "Updated");
assert.equal(fetchesFor("9999001"), 4, "first follow: submissions + 3 filings");
await F.syncFollows(B, wsB, t0);
const r2 = await importInvestor(invB, B, { reuse: true });
assert.match(r2.message, /reused the shared copy/);
assert.equal(fetchesFor("9999001"), 4, "second follow reuses the cache: no SEC request");
assert.deepEqual(sharedFiles(), ["cik-9999001.json"], "one shared copy");
for (const v of [A, B]) assert.ok(!fs.existsSync(path.join(scopePath(v), "filings")), "nothing copied per viewer");
assert.equal(F.followerCount("9999001"), 2);

// 2. Isolation: each viewer sees only their own follows; the registry holds hashed scopes, never raw ids.
const covA = research(A, wsA).coverage, covB = research(B, wsB).coverage, covC = research(C, ws()).coverage;
assert.equal(covA.find((c) => c.investorId === "custom-a")?.status, "Compared");
assert.ok(research(A, wsA).moves.some((m) => m.investorId === "custom-a"), "moves come from the shared copy");
assert.ok(!covA.some((c) => c.investorId === "custom-b") && !covB.some((c) => c.investorId === "custom-a"));
assert.ok(!covC.some((c) => c.investorId.startsWith("custom-")), "a third viewer sees neither");
const reg = fs.readFileSync(F.registryFile(), "utf8");
assert.ok(!reg.includes(A) && !reg.includes(B) && reg.includes(privateScope(A)), "registry stores hashed scopes only");
assert.ok(covA.find((c) => c.investorId === "custom-a")?.lastImport, "coverage reports the last import");

// 3. Concurrent follows of a new CIK share one in-flight import.
const [x, y] = await Promise.all([importInvestor(custom("custom-x", "9999002"), A), importInvestor(custom("custom-y", "9999002"), B)]);
assert.equal(fetchesFor("9999002"), 4, "concurrent imports deduplicated");
assert.equal(x, y);

// 4. Queue: never more than 2 imports at once. SEC pacing: >= 600ms between requests even when concurrent.
let now = 0, peak = 0;
await Promise.all([1, 2, 3, 4, 5].map((n) => enqueueImport("qa-" + n, async () => { now++; peak = Math.max(peak, now); await new Promise((r) => setTimeout(r, 40)); now--; })));
assert.equal(peak, 2, "max 2 concurrent imports");
const gaps = calls.slice(1).map((c, i) => c.at - calls[i].at);
assert.ok(Math.min(...gaps) >= 590, `SEC requests paced globally (min gap ${Math.min(...gaps)}ms)`);

// 5. Unfollow by A keeps the shared copy while B still follows.
wsA = { ...wsA, investors: wsA.investors.map((i) => i.id === "custom-a" ? { ...i, removed: true } : i) };
await F.syncFollows(A, wsA, t0);
assert.equal(F.followerCount("9999001"), 1);
assert.deepEqual(await F.sweepCold(new Date(t0.getTime() + 400 * day)), [], "followed filers never go cold");
assert.equal(research(B, wsB).coverage.find((c) => c.investorId === "custom-b")?.status, "Compared");

// 6. Zero followers for COLD_AFTER_DAYS -> cold: filings cleared, registry entry kept, re-importable.
wsB = { ...wsB, investors: wsB.investors.map((i) => i.id === "custom-b" ? { ...i, removed: true } : i) };
await F.syncFollows(B, wsB, t0);
assert.equal(COLD_AFTER_DAYS, 90);
assert.deepEqual(await F.sweepCold(new Date(t0.getTime() + 89 * day)), [], "not cold before 90 days");
assert.deepEqual(await F.sweepCold(new Date(t0.getTime() + 91 * day)), ["9999001"]);
assert.ok(F.readRegistry().filers["9999001"].cold, "entry kept, marked cold");
assert.ok(fs.statSync(F.sharedFilingFile("9999001")).size < 200, "filings replaced by a small tombstone");
wsB = { ...wsB, investors: wsB.investors.map((i) => i.id === "custom-b" ? { ...i, removed: false } : i) };
await F.syncFollows(B, wsB, new Date(t0.getTime() + 92 * day));
assert.equal(research(B, wsB).coverage.find((c) => c.investorId === "custom-b")?.status, "Cold");
const before = fetchesFor("9999001");
await importInvestor(invB, B, { reuse: true });
assert.equal(fetchesFor("9999001"), before + 4, "re-following a cold filer re-imports from SEC");
assert.ok(!F.readRegistry().filers["9999001"].cold);
assert.equal(research(B, wsB).coverage.find((c) => c.investorId === "custom-b")?.status, "Compared");

// 7. A failed import is reported, not hidden.
failing.add("9999003");
await assert.rejects(importInvestor(custom("custom-f", "9999003"), A));
const covF = research(A, ws(custom("custom-f", "9999003"))).coverage.find((c) => c.investorId === "custom-f");
assert.equal(covF?.status, "Import failed");
assert.match(covF!.reason, /HTTP 404/);

// 8. Pre-v1.8 per-viewer copies still load (and are never deleted).
const D = "qa-viewer-d", legacy = path.join(scopePath(D), "filings", "custom-d.json");
fs.mkdirSync(path.dirname(legacy), { recursive: true });
fs.writeFileSync(legacy, JSON.stringify({ ...lilu, id: "custom-d" }));
assert.equal(research(D, ws(custom("custom-d", "9999004"))).coverage.find((c) => c.investorId === "custom-d")?.status, "Compared");
assert.ok(fs.existsSync(legacy));

// 9. Follow cap: growing past FOLLOW_CAP is refused with a clear message; edits and removals at the cap are fine.
assert.equal(FOLLOW_CAP, 120);
const many = (n: number) => ws(...Array.from({ length: n - initialState.investors.length }, (_, i) => custom(`custom-${i}`, String(8000000 + i))));
assert.equal(F.followCapError(many(119), many(120)), null);
assert.match(F.followCapError(many(120), many(121)) || "", /up to 120 filers/);
assert.equal(F.followCapError(many(121), many(121)), null, "editing at the cap is allowed");
assert.equal(F.followCapError(many(121), many(120)), null, "removing is allowed");

// 10. Refresh locks are per viewer: two viewers can refresh at once; one viewer can't start two.
const ra = await runRefresh(A, [custom("custom-r", "9999005")]);
const rb = await runRefresh(B, [custom("custom-s", "9999006")]);
await assert.rejects(runRefresh(A, [custom("custom-r", "9999005")]), /already running/);
await Promise.all([ra.job, rb.job]);
assert.ok(sharedFiles().includes("cik-9999005.json") && sharedFiles().includes("cik-9999006.json"));

fs.rmSync(tmp, { recursive: true, force: true });
console.log("verify-follow: PASS (one shared copy per CIK, reuse without SEC requests, viewer isolation, hashed registry, in-flight dedupe, max 2 imports, global SEC pacing, unfollow keeps shared copy, 90-day cold + re-import, import failures shown, legacy copies, follow cap, per-viewer refresh locks)");
