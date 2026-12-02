// One-off, local: fill data/sector-cache.json with SEC SICs for the starter funds' share-book CUSIPs.
// Contacts SEC (fails-to-deliver files, company_tickers.json, submissions) with the EDGAR User-Agent and the global
// 600ms pacing. Never run in CI. Already-cached CUSIPs are skipped, so a rerun only looks up new ones.
// Usage: npx tsx script/build-sectors.ts
import fs from "node:fs";
import path from "node:path";
import { getPublic } from "../server/ingest";
import { loadSets } from "../server/research";
import { CACHE_FILE, emptyCache, pendingCusips, resolveSics, sectorContext } from "../server/sectors";
import type { SicCache } from "@shared/sectors";

const file = path.resolve("data", CACHE_FILE);
const ctx = sectorContext("data");
const base: SicCache = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : emptyCache();
const todo = pendingCusips({ ...ctx, cache: base }, loadSets(undefined, "data").sets);
console.log(`${todo.length} CUSIPs to look up`);
const next = await resolveSics(todo, base, getPublic, { log: (s) => console.log(s) });
const sorted = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
fs.writeFileSync(file, JSON.stringify({ ...next, cusips: sorted(next.cusips), issuers: sorted(next.issuers) }, null, 1) + "\n");
const found = Object.values(next.cusips).filter((e) => e.sic).length;
console.log(`sector cache: ${Object.keys(next.cusips).length} CUSIPs checked, ${found} with an SEC SIC, ${Object.keys(next.issuers).length} issuers`);
