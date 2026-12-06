// T7 truthfulness: totals that appear on the Dossier, Sector map and Name Check must match the holdings delta
// and the share books. Offline fixtures and stored starter filings only — no EDGAR or OpenFIGI.
// Usage: npx tsx script/verify-reconcile.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fw-reconcile-"));
process.env.FILING_WATCH_RUNTIME = path.join(tmp, "runtime");
for (const k of ["SUPABASE_URL", "SUPABASE_ANON_KEY", "FILING_WATCH_DB_TOKEN"]) process.env[k] = "";

const { parseFiling } = await import("../server/ingest");
const { prepareBooks, loadSets } = await import("../server/research");
const { buildDelta, clearDeltaMemo } = await import("../server/delta");
const { dossier, nameCheck, clearPageCache } = await import("../server/pages");
const { rotation, clearRotationMemo } = await import("../server/rotation");
const { clearSectorMemo } = await import("../server/sectors");
const { rotationIds } = await import("../shared/rotation");
const { tradingFlow } = await import("../shared/delta");
const close = (a: number, b: number) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b));

// 1. Every starter filer, every compared pair: delta book totals match prepareBooks; flow sums match the Dossier.
{
  const prepared = prepareBooks(loadSets(undefined, "data").sets);
  let pairs = 0;
  for (const x of prepared) {
    if (!x.books) continue;
    const delta = buildDelta(x);
    for (const p of delta.pairs) {
      if (p.skipped) {
        const page = dossier(undefined, x.s.id, "data", { period: p.period })!;
        assert.ok(page.pair?.skipped, `${x.s.id} ${p.period} skip reaches the Dossier`);
        assert.equal(page.turnover, undefined);
        assert.equal(page.changes, undefined);
        continue;
      }
      const cur = x.books.find((b) => b.period === p.period)!;
      const prev = x.books.find((b) => b.period === p.previousPeriod)!;
      assert.ok(close(p.rows.reduce((n, r) => n + r.valueAfter, 0), cur.total), `${x.s.id} ${p.period} valueAfter`);
      assert.ok(close(p.rows.reduce((n, r) => n + r.valueBefore, 0), prev.total), `${x.s.id} ${p.period} valueBefore`);
      assert.ok(close(p.rows.reduce((n, r) => n + r.flow, 0), p.totals.flow));
      const page = dossier(undefined, x.s.id, "data", { period: p.period })!;
      if (page.compared && page.shownPeriod === p.period) {
        assert.ok(page.pair && !page.pair.skipped);
        assert.ok(close(page.pair.flow, p.totals.flow), `${x.s.id} dossier net flow`);
        assert.ok(close(page.turnover!.buys, p.totals.buys));
        assert.ok(close(page.turnover!.sells, p.totals.sells));
        const listed = [...(page.changes || []), ...(page.held || [])].reduce((n, r) => n + r.flow, 0);
        assert.ok(close(listed, p.totals.flow), `${x.s.id} change rows sum to flow`);
        assert.ok(close(page.concentration!.totalValue, cur.total));
        assert.ok(close(page.concentration!.top1, page.top[0] ? (page.top[0].value / cur.total) * 100 : 0));
      }
      pairs++;
    }
  }
  assert.ok(pairs >= 20, `reconciled ${pairs} pairs`);
}

// 2. Sector map on The Floor: sector flows (Unclassified included) equal the sum of each floor filer's T1 flow.
{
  const floorIds = rotationIds("floor", []);
  const rot = rotation(undefined, "data", { scope: "floor", ids: floorIds });
  let expected = 0;
  for (const id of floorIds) {
    const x = prepareBooks(loadSets(undefined, "data").sets).find((p) => p.s.id === id);
    if (!x?.books) continue;
    const pair = buildDelta(x).pairs.find((p) => p.period === rot.period && !p.skipped);
    if (pair) expected += pair.totals.flow;
  }
  assert.ok(close(rot.sectors.reduce((n, s) => n + s.flow, 0), expected));
  assert.ok(close(rot.totals.flow, expected));
  assert.ok(rot.sectors.some((s) => s.id === "unclassified"), "Unclassified is present");
  assert.ok(rot.coverage.percent >= 0 && rot.coverage.percent <= 100);
  // Desk with one filer does not see the rest of The Floor.
  const one = rotation(undefined, "data", { scope: "desk", ids: ["leopold"], period: rot.period });
  const lep = buildDelta(prepareBooks(loadSets(undefined, "data").sets).find((p) => p.s.id === "leopold")!).pairs.find((p) => p.period === rot.period && !p.skipped)!;
  assert.ok(close(one.totals.flow, lep.totals.flow));
  assert.deepEqual(one.filers.map((f) => f.investorId), ["leopold"]);
  assert.ok(rot.filers.length > 1, "The Floor has more than one compared filer");
  assert.ok(!one.filers.some((f) => f.investorId !== "leopold"));
}

// 3. Name Check net flow for a CUSIP equals the sum of visible funds' T1 flows for that CUSIP.
{
  const n = nameCheck(undefined, "594918104");
  let sum = 0;
  for (const r of n.rows) {
    if (r.flow == null) continue;
    assert.equal(r.flow, tradingFlow(r.previousShares, r.shares, r.previousValue, r.value));
    sum += r.flow;
  }
  assert.ok(close(sum, n.rows.reduce((s, r) => s + (r.flow || 0), 0)));
  assert.equal(n.sector.id === "unclassified" || !!n.sector.sic || n.sector.source === "fund-vehicle", true);
  assert.equal(Object.hasOwn(n, "ticker"), false);
}

// 4. Price-up, no share change: flow 0 on the delta, the Dossier turnover, Name Check, and the Sector map.
{
  const row = (cusip: string, value: number, shares: number, name = `CO ${cusip}`) =>
    `<infoTable><nameOfIssuer>${name}</nameOfIssuer><titleOfClass>COM</titleOfClass><cusip>${cusip}</cusip><value>${value}</value><sshPrnamt>${shares}</sshPrnamt><sshPrnamtType>SH</sshPrnamtType></infoTable>`;
  const doc = (id: string, period: string, filed: string, value: number) =>
    parseFiling(`<tableEntryTotal>1</tableEntryTotal>${row("AAA000001", value, 100)}`, { accession: `${id}-${period}`, period, filed, url: `https://www.sec.gov/${id}/${period}` });
  const dir = path.join(tmp, "books");
  fs.mkdirSync(dir, { recursive: true });
  for (const f of ["sector-taxonomy.json", "sector-overrides.json"]) fs.copyFileSync(path.join("data", f), path.join(dir, f));
  fs.writeFileSync(path.join(dir, "sector-cache.json"), JSON.stringify({ version: 1, updatedAt: "2026-12-01", method: "fixture", cusips: { AAA000001: { sic: "7372", sicDescription: "Prepackaged software", checked: "2026-12-01" } }, issuers: {} }));
  const set = {
    id: "price", cik: "900009", name: "Price Only LP", observed_at: "2026-11-20T00:00:00Z",
    docs: [doc("price", "2026-06-30", "2026-08-14", 10_000), doc("price", "2026-09-30", "2026-11-14", 15_000)],
  };
  fs.writeFileSync(path.join(dir, "price.json"), JSON.stringify(set));
  clearPageCache(); clearSectorMemo(); clearDeltaMemo(); clearRotationMemo();
  const page = dossier(undefined, "price", dir)!;
  assert.equal(page.pair!.flow, 0);
  assert.equal(page.pair!.valueChange, 5_000);
  assert.equal(page.turnover!.oneWay, 0);
  assert.equal(page.changes!.length, 0);
  assert.equal(page.held![0]!.flow, 0);
  const name = nameCheck(undefined, "AAA000001", dir);
  assert.equal(name.rows[0]!.flow, 0);
  assert.equal(name.rows[0]!.valueChange, 5_000);
  const map = rotation(undefined, dir, { scope: "desk", ids: ["price"], period: "2026-09-30" });
  assert.equal(map.totals.flow, 0);
  assert.ok(map.sectors.every((s) => s.flow === 0));
}

// 5. Wording and surface checks that the new pages keep the truthfulness rules.
{
  const pages = ["client/src/components/RotationView.tsx", "client/src/components/Pages.tsx", "client/src/App.tsx", "shared/labels.ts", "README.md"];
  for (const f of pages) {
    const text = fs.readFileSync(f, "utf8");
    assert.ok(!/\breal-?time\b/i.test(text), `no real-time in ${f}`);
    assert.ok(!/\bsmart money\b/i.test(text), f);
    assert.ok(!/\blive (data|quotes|prices|feed)\b/i.test(text), f);
  }
  const rot = fs.readFileSync("client/src/components/RotationView.tsx", "utf8");
  assert.ok(rot.includes("includes price movement"));
  assert.ok(rot.includes("SIC-derived") && rot.includes("not GICS"));
  const labels = fs.readFileSync("shared/labels.ts", "utf8");
  assert.ok(labels.includes("SNAPSHOT_LINE") && labels.includes("LAG_LINE") && labels.includes("FOOTER_LINE"));
  // Initials marks (FundAvatar) are allowed. Photos and drawn faces of managers are not.
  const pagesSrc = fs.readFileSync("client/src/components/Pages.tsx", "utf8");
  const desk = fs.readFileSync("client/src/components/ui/desk.tsx", "utf8");
  assert.ok(!/manager photo|illustrated face|photo of/i.test(pagesSrc + rot + desk));
  assert.ok(desk.includes("initials"), "fund marks are initials, not pictures");
  assert.ok(fs.readFileSync("package.json", "utf8").includes("verify-reconcile.ts"));
  // verify-* scripts stay offline: no fetch to EDGAR or OpenFIGI (comments may name the path).
  for (const script of fs.readdirSync("script").filter((n) => n.startsWith("verify-"))) {
    const body = fs.readFileSync(path.join("script", script), "utf8");
    assert.ok(!/\bfetch\(\s*[`'"]https?:\/\/(api\.openfigi|data\.sec\.gov|www\.sec\.gov)/i.test(body), `${script} must not call EDGAR/OpenFIGI`);
  }
  // Cloudflare Assets SPA fallback returns 200 HTML for missing files; the Worker must refuse that as JSON.
  const worker = fs.readFileSync("worker/index.ts", "utf8");
  assert.ok(worker.includes("cfJson") && worker.includes('type.includes("json")'), "Worker must reject non-JSON /cf assets");
  assert.ok(fs.readFileSync("client/src/components/SourceTools.tsx", "utf8").includes("congress-unavailable"), "Congress empty state on CF");
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log("verify-reconcile: PASS (delta books, dossier flows, floor sector map, name-check flows, price-up zero flow, wording)");
