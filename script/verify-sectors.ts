// SIC-derived sectors (T2): fund vehicles, overrides, SIC table, ADR catch-all, unknown CUSIPs, coverage math, and the
// SEC lookup path on fixtures. No network: the fetcher below fails on any URL it doesn't serve.
// Usage: npx tsx script/verify-sectors.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { classify, sectorCoverage, sectorForSic, SECTOR_SOURCE_LINE, UNCLASSIFIED, FUNDS, type SectorContext, type SicCache, type Taxonomy } from "@shared/sectors";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fw-sectors-"));
process.env.FILING_WATCH_RUNTIME = path.join(tmp, "runtime");
const { resolveSics, unzipFirst, parseFtd, ftdFiles, emptyCache, sectorContext, pendingCusips } = await import("../server/sectors");
const { loadSets } = await import("../server/research");

const taxonomy = JSON.parse(fs.readFileSync("data/sector-taxonomy.json", "utf8")) as Taxonomy;
const cache = (cusips: SicCache["cusips"], issuers: SicCache["issuers"] = {}): SicCache => ({ version: 1, updatedAt: "", method: "fixture", cusips, issuers });
const ctx = (c: SicCache, overrides: Record<string, { sector: string; source: string }> = {}): SectorContext => ({ taxonomy, overrides: { version: 1, note: "", overrides }, cache: c });
const entry = (sic: string, cik = "1") => ({ cik, sic, sicDescription: `SIC ${sic}`, checked: "2026-12-01" });

// Taxonomy: documented, SIC-only, not GICS; no two entries tie on the same code.
assert.match(taxonomy.note, /not GICS/);
assert.match(SECTOR_SOURCE_LINE, /SIC-derived from SEC filer metadata, not GICS/);
assert.ok(!/GICS sector|ICB|Yahoo/i.test(JSON.stringify(taxonomy.sectors)), "no third-party taxonomy names");
for (const id of [FUNDS, UNCLASSIFIED]) assert.ok(taxonomy.sectors.some((s) => s.id === id), id);
for (let n = 100; n <= 9999; n++) {
  const widths: number[] = [];
  for (const s of taxonomy.sectors) {
    for (const c of s.codes) if (Number(c) === n) widths.push(0);
    for (const [a, b] of s.ranges) if (n >= Number(a) && n <= Number(b)) widths.push(Number(b) - Number(a));
  }
  const min = Math.min(...widths);
  assert.ok(widths.filter((w) => w === min).length <= 1, `SIC ${n} matches two entries of equal width`);
}
assert.equal(sectorForSic(taxonomy, "7372"), "technology");
assert.equal(sectorForSic(taxonomy, "3674"), "technology");
assert.equal(sectorForSic(taxonomy, "2834"), "health");
assert.equal(sectorForSic(taxonomy, "6798"), "real-estate");
assert.equal(sectorForSic(taxonomy, "6331"), "financials");
assert.equal(sectorForSic(taxonomy, "3711"), "consumer-goods");
assert.equal(sectorForSic(taxonomy, "5961"), "consumer-services");
assert.equal(sectorForSic(taxonomy, "9721"), undefined, "codes outside the table stay unmatched");

// 1. ETP class -> Funds & ETPs, even when a management-firm SIC is cached for that CUSIP.
const etf = classify(ctx(cache({ ETF000001: entry("6282") })), { cusip: "ETF000001", name: "SOME TRUST", securityClass: "ETP" });
assert.equal(etf.sector, FUNDS); assert.equal(etf.source, "fund-vehicle"); assert.equal(etf.sic, undefined);
assert.equal(classify(ctx(cache({})), { cusip: "ISH000001", name: "ISHARES TR", securityClass: "RUSSELL 2000 ETF" }).sector, FUNDS);
assert.equal(classify(ctx(cache({})), { cusip: "SPD000001", name: "SPDR S&P 500 ETF TR", securityClass: "TR UNIT" }).sector, FUNDS);
assert.notEqual(classify(ctx(cache({})), { cusip: "ETX000001", name: "PETFOOD CO", securityClass: "COM" }).sector, FUNDS, "whole tokens only");
// 2. Known SIC 7372 lands in Technology.
const msft = classify(ctx(cache({ "594918104": entry("7372", "789019") })), { cusip: "594918104", name: "MICROSOFT CORP", securityClass: "COM" });
assert.deepEqual([msft.sector, msft.source, msft.sic, msft.cik], ["technology", "sic", "7372", "789019"]);
// Same issuer (CUSIP-6), another class, falls back to the issuer entry.
assert.equal(classify(ctx(cache({}, { "594918": entry("7372") })), { cusip: "594918997", name: "MICROSOFT CORP", securityClass: "CL B" }).sector, "technology");
// 3. SIC 8880 without an override -> Unclassified.
const adr = classify(ctx(cache({ ADR000001: entry("8880") })), { cusip: "ADR000001", name: "FOREIGN CO", securityClass: "SPONSORED ADS" });
assert.equal(adr.sector, UNCLASSIFIED); assert.equal(adr.note, "ADR, no business SIC");
// 4. Unknown CUSIP -> Unclassified, not an error. Never guessed from the issuer name.
const unknown = classify(ctx(cache({})), { cusip: "ZZZ000001", name: "TECHNOLOGY SOFTWARE BANK OIL", securityClass: "COM" });
assert.equal(unknown.sector, UNCLASSIFIED); assert.equal(unknown.source, "unclassified");
// 5. Override wins over SIC (and over the ADR rule), but not over the fund-vehicle rule.
const o = ctx(cache({ ADR000001: entry("8880"), "594918104": entry("7372") }), { ADR000001: { sector: "health", source: "SEC 20-F business description" }, "594918104": { sector: "financials", source: "fixture" } });
assert.equal(classify(o, { cusip: "ADR000001", name: "FOREIGN CO", securityClass: "SPONSORED ADS" }).sector, "health");
assert.equal(classify(o, { cusip: "594918104", name: "MICROSOFT CORP", securityClass: "COM" }).sector, "financials");
assert.equal(classify(ctx(cache({}), { ETF000001: { sector: "health", source: "x" } }), { cusip: "ETF000001", name: "X", securityClass: "ETF" }).sector, FUNDS);
// 6. Coverage: classified share-book value / total, Unclassified in the denominator.
const cov = sectorCoverage([{ value: 600, sector: "technology" }, { value: 150, sector: FUNDS }, { value: 250, sector: UNCLASSIFIED }]);
assert.deepEqual(cov, { classified: 750, total: 1000, percent: 75 });
assert.equal(sectorCoverage([]).percent, 0);
assert.equal(sectorCoverage([{ value: 10, sector: UNCLASSIFIED }]).percent, 0);

// SEC lookup path on fixtures: fails-to-deliver zip -> company_tickers.json -> submissions. No ticker is stored.
const zip = (name: string, text: string) => {
  const data = Buffer.from(text, "latin1"), n = Buffer.from(name);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(0, 8); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(n.length, 26);
  const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(0, 10); cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(n.length, 28); cd.writeUInt32LE(0, 42);
  const cdOffset = 30 + n.length + data.length;
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + n.length, 12); end.writeUInt32LE(cdOffset, 16);
  return Buffer.concat([local, n, data, cd, n, end]);
};
const now = new Date("2026-12-01T00:00:00Z");
const files = ftdFiles(now, 1);
assert.deepEqual(files, ["cnsfails202611a", "cnsfails202611b"]);
const ftdText = "SETTLEMENT DATE|CUSIP|SYMBOL|QUANTITY (FAILS)|DESCRIPTION|PRICE\n20261102|594918104|MSFT|100|MICROSOFT CORP COM|400\n20261102|111111111|OLDX|5|OLD NAME INC|1\n20261102|222222222|ADRX|5|FOREIGN CO ADR|1\n";
assert.equal(unzipFirst(zip("cnsfails202611a", ftdText)).toString(), ftdText);
assert.deepEqual(parseFtd(ftdText)["594918104"], ["MSFT", "MICROSOFT CORP COM"]);
const served: string[] = [];
const get = async (url: string) => {
  served.push(url);
  if (url.endsWith("cnsfails202611a.zip")) return zip("cnsfails202611a", ftdText);
  if (url.endsWith("cnsfails202611b.zip")) throw Error("Source returned HTTP 404");
  if (url === "https://www.sec.gov/files/company_tickers.json") return Buffer.from(JSON.stringify({ 0: { cik_str: 789019, ticker: "MSFT", title: "MICROSOFT CORP" }, 1: { cik_str: 5, ticker: "OLDX", title: "SOMEONE ELSE LTD" }, 2: { cik_str: 6, ticker: "ADRX", title: "FOREIGN CO" } }));
  if (url === "https://data.sec.gov/submissions/CIK0000789019.json") return Buffer.from(JSON.stringify({ sic: "7372", sicDescription: "Services-Prepackaged Software", tickers: ["MSFT"] }));
  if (url === "https://data.sec.gov/submissions/CIK0000000006.json") return Buffer.from(JSON.stringify({ sic: "8880", sicDescription: "American Depositary Receipts" }));
  throw Error(`unexpected request ${url}`);
};
const resolved = await resolveSics([
  { cusip: "594918104", name: "MICROSOFT CORP" }, { cusip: "111111111", name: "OLD NAME INC" }, { cusip: "222222222", name: "FOREIGN CO" }, { cusip: "333333333", name: "PRIVATE CO" },
], emptyCache(), get, { now, months: 1 });
assert.deepEqual(resolved.cusips["594918104"], { cik: "789019", sic: "7372", sicDescription: "Services-Prepackaged Software", checked: "2026-12-01" });
assert.equal(resolved.cusips["111111111"]?.sic, undefined, "symbol reused by another company is rejected");
assert.match(resolved.cusips["111111111"]!.reason!, /does not match/);
assert.equal(resolved.cusips["222222222"]?.sic, "8880");
assert.match(resolved.cusips["333333333"]!.reason!, /fails-to-deliver/);
assert.equal(resolved.issuers["594918"]?.sic, "7372");
assert.ok(!JSON.stringify(resolved).includes("MSFT"), "no ticker string stored");
assert.ok(served.every((u) => /^https:\/\/(www|data)\.sec\.gov\//.test(u)), "SEC hosts only");
const c2 = ctx(resolved);
assert.equal(classify(c2, { cusip: "222222222", name: "FOREIGN CO", securityClass: "ADR" }).note, "ADR, no business SIC");
// Cached CUSIPs are not looked up again.
served.length = 0;
await resolveSics([{ cusip: "594918104", name: "MICROSOFT CORP" }], resolved, get, { now, months: 1 });
assert.equal(served.length, 0);

// Data files: sector-*.json beside the filings are not loaded as filers; the stored cache has no tickers.
assert.ok(!loadSets(undefined, "data").sets.some((s) => !s.docs), "only filing sets are loaded");
const live = sectorContext("data");
for (const [cusip, e] of Object.entries(live.cache.cusips)) {
  assert.match(cusip, /^[0-9A-Z]{9}$/);
  assert.deepEqual(Object.keys(e).filter((k) => !["cik", "sic", "sicDescription", "checked", "reason", "entityName"].includes(k)), [], `${cusip} has only documented fields`);
}
for (const [cusip, o2] of Object.entries(live.overrides.overrides)) assert.ok(o2.source?.trim() && live.taxonomy.sectors.some((s) => s.id === o2.sector), `override ${cusip} needs a sector and a source note`);
assert.ok(Array.isArray(pendingCusips(live, loadSets(undefined, "data").sets)));
fs.rmSync(tmp, { recursive: true, force: true });
console.log("verify-sectors: PASS (taxonomy is SIC-only with no ties, fund/ETP rule, SIC 7372, issuer fallback, ADR 8880, unknown CUSIP, override order, coverage math, SEC lookup path on fixtures, no tickers stored, sector files not loaded as filers)");
