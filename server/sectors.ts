// SIC lookup for Filing Watch sectors. SEC sources only, offline or after an import; never on a page request.
//   CUSIP -> symbol from the SEC fails-to-deliver files (CUSIP | SYMBOL | DESCRIPTION, public SEC data)
//         -> CIK from https://www.sec.gov/files/company_tickers.json
//         -> sic / sicDescription from https://data.sec.gov/submissions/CIK##########.json
// The symbol only bridges to the CIK and is not stored or shown. The path is rejected when the SEC company title
// does not start like the fails-to-deliver description or the 13F issuer name. OpenFIGI is not used.
// Requests go through getPublic: the EDGAR User-Agent and the global 600ms pacing.
import fs from "node:fs";
import path from "node:path";
import { inflateRawSync } from "node:zlib";
import type { FilingSet } from "@shared/schema";
import { classify, isFundVehicle, type Overrides, type SectorContext, type SicCache, type SicEntry, type Taxonomy } from "@shared/sectors";
import { runtimeDir } from "./config";

export const TAXONOMY_FILE = "sector-taxonomy.json";
export const OVERRIDES_FILE = "sector-overrides.json";
export const CACHE_FILE = "sector-cache.json";
export const runtimeSectorCache = () => path.join(runtimeDir(), "shared", "sector-cache.json");
const ftdIndexFile = () => path.join(runtimeDir(), "shared", "ftd-index.json");
export const METHOD = "SEC fails-to-deliver CUSIP -> SEC company_tickers.json CIK -> SEC submissions SIC";
export const emptyCache = (): SicCache => ({ version: 1, updatedAt: "", method: METHOD, cusips: {}, issuers: {} });

const read = <T,>(file: string, fallback: T): T => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; } };
const write = (file: string, data: unknown) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + ".tmp", JSON.stringify(data, null, 1));
  fs.renameSync(file + ".tmp", file);
};

/** data/ cache (starter funds, in git) merged with the runtime cache (custom filers, written after imports). */
export function sectorContext(dataDir = "data"): SectorContext {
  const taxonomy = read<Taxonomy>(path.resolve(dataDir, TAXONOMY_FILE), undefined!);
  if (!taxonomy) throw Error(`Missing ${TAXONOMY_FILE}`);
  const overrides = read<Overrides>(path.resolve(dataDir, OVERRIDES_FILE), { version: 1, note: "", overrides: {} });
  const base = read<SicCache>(path.resolve(dataDir, CACHE_FILE), emptyCache());
  const extra = read<SicCache>(runtimeSectorCache(), emptyCache());
  const cache: SicCache = { ...base, cusips: { ...extra.cusips, ...base.cusips }, issuers: { ...extra.issuers, ...base.issuers } };
  return { taxonomy, overrides, cache };
}
let memo: { at: number; dir: string; ctx: SectorContext } | undefined;
/** Cached for a minute so page requests don't re-read the files. */
export function sectors(dataDir = "data"): SectorContext {
  if (memo && memo.dir === dataDir && Date.now() - memo.at < 60000) return memo.ctx;
  memo = { at: Date.now(), dir: dataDir, ctx: sectorContext(dataDir) };
  return memo.ctx;
}
export const clearSectorMemo = () => { memo = undefined; };

/** First entry of a .zip (the SEC fails-to-deliver files hold one text file). */
export function unzipFirst(buf: Buffer): Buffer {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw Error("Not a zip file");
  const cd = buf.readUInt32LE(eocd + 16);
  if (buf.readUInt32LE(cd) !== 0x02014b50) throw Error("Bad zip directory");
  const method = buf.readUInt16LE(cd + 10), size = buf.readUInt32LE(cd + 20), local = buf.readUInt32LE(cd + 42);
  const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
  const body = buf.subarray(start, start + size);
  if (method === 0) return Buffer.from(body);
  if (method === 8) return inflateRawSync(body);
  throw Error(`Unsupported zip method ${method}`);
}
export type FtdIndex = Record<string, [symbol: string, description: string]>;
/** CUSIP -> [symbol, description], newest file wins. */
export function parseFtd(text: string, into: FtdIndex = {}): FtdIndex {
  for (const line of text.split(/\r?\n/).slice(1)) {
    const [, cusip, symbol, , description] = line.split("|");
    if (cusip && /^[0-9A-Z]{9}$/.test(cusip) && symbol) into[cusip] = [symbol.trim(), (description || "").trim()];
  }
  return into;
}
/** Half-month file names for the last `months` months, oldest first: cnsfails202509a, cnsfails202509b, ... */
export function ftdFiles(now: Date, months = 12): string[] {
  const out: string[] = [];
  for (let k = months; k >= 1; k--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - k, 1));
    const ym = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    out.push(`cnsfails${ym}a`, `cnsfails${ym}b`);
  }
  return out;
}
type Get = (url: string) => Promise<Buffer>;
export async function loadFtdIndex(get: Get, now = new Date(), months = 12, log: (s: string) => void = () => {}): Promise<FtdIndex> {
  const cached = read<{ builtAt: string; index: FtdIndex } | null>(ftdIndexFile(), null);
  if (cached && now.getTime() - new Date(cached.builtAt).getTime() < 30 * 864e5) return cached.index;
  const index: FtdIndex = {};
  for (const name of ftdFiles(now, months)) {
    try { parseFtd(unzipFirst(await get(`https://www.sec.gov/files/data/fails-deliver-data/${name}.zip`)).toString("latin1"), index); log(`ftd ${name}`); }
    catch (e) { log(`ftd ${name} skipped: ${(e as Error).message}`); }
  }
  write(ftdIndexFile(), { builtAt: now.toISOString(), index });
  return index;
}
const normSymbol = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
const STOP = new Set(["THE", "A", "AN"]);
const firstWord = (s: string) => s.toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter((w) => w && !STOP.has(w))[0] || "";

/** Resolve SICs for CUSIPs not yet in the cache. Returns a new cache; the input is not modified. */
export async function resolveSics(items: { cusip: string; name: string }[], existing: SicCache, get: Get, opts: { now?: Date; months?: number; log?: (s: string) => void } = {}): Promise<SicCache> {
  const now = opts.now || new Date(), log = opts.log || (() => {});
  const cache: SicCache = { ...existing, method: METHOD, cusips: { ...existing.cusips }, issuers: { ...existing.issuers } };
  const todo = items.filter((i) => !cache.cusips[i.cusip]);
  if (!todo.length) return cache;
  const ftd = await loadFtdIndex(get, now, opts.months, log);
  const tickers = new Map<string, { cik: string; title: string }>();
  for (const t of Object.values(JSON.parse((await get("https://www.sec.gov/files/company_tickers.json")).toString()) as Record<string, { cik_str: number; ticker: string; title: string }>))
    tickers.set(normSymbol(t.ticker), { cik: String(t.cik_str), title: t.title });
  const byCik = new Map<string, { sic?: string; sicDescription?: string; error?: string }>();
  const checked = now.toISOString().slice(0, 10);
  let n = 0;
  for (const item of todo) {
    const hit = ftd[item.cusip];
    const set = (e: Omit<SicEntry, "checked">) => { cache.cusips[item.cusip] = { ...e, checked }; };
    if (!hit) { set({ reason: "Not in the SEC fails-to-deliver CUSIP list" }); continue; }
    const co = tickers.get(normSymbol(hit[0]));
    if (!co) { set({ reason: "No SEC CIK for this CUSIP's symbol" }); continue; }
    const title = firstWord(co.title);
    if (title !== firstWord(hit[1]) && title !== firstWord(item.name)) { set({ cik: co.cik, reason: "SEC company title does not match this CUSIP's issuer" }); continue; }
    let sub = byCik.get(co.cik);
    if (!sub) {
      try {
        const j = JSON.parse((await get(`https://data.sec.gov/submissions/CIK${co.cik.padStart(10, "0")}.json`)).toString());
        sub = { sic: j.sic ? String(j.sic) : undefined, sicDescription: j.sicDescription || undefined };
      } catch (e) { sub = { error: (e as Error).message }; }
      byCik.set(co.cik, sub);
      if (++n % 100 === 0) log(`submissions ${n}`);
    }
    if (sub.error) { delete cache.cusips[item.cusip]; continue; }
    if (!sub.sic) { set({ cik: co.cik, reason: "SEC submissions list no SIC for this issuer" }); continue; }
    set({ cik: co.cik, sic: sub.sic, sicDescription: sub.sicDescription });
    cache.issuers[item.cusip.slice(0, 6)] ??= { cik: co.cik, sic: sub.sic, sicDescription: sub.sicDescription, checked };
  }
  cache.updatedAt = now.toISOString();
  return cache;
}

/** CUSIPs in a filer's share rows that still need a lookup (not fund vehicles, not overridden, not cached). */
export function pendingCusips(ctx: SectorContext, sets: FilingSet[]): { cusip: string; name: string }[] {
  const seen = new Map<string, string>();
  for (const s of sets) for (const d of s.docs) for (const r of d.rows) {
    if (seen.has(r.cusip) || isFundVehicle(ctx.taxonomy, r.name, r.class) || ctx.overrides.overrides[r.cusip]) continue;
    if (ctx.cache.cusips[r.cusip] || ctx.cache.issuers[r.cusip.slice(0, 6)]?.sic) continue;
    seen.set(r.cusip, r.name);
  }
  return [...seen].map(([cusip, name]) => ({ cusip, name }));
}

/** After a custom import: look up the new CUSIPs in the background and add them to the runtime cache. */
export async function lookupAfterImport(set: FilingSet, get: Get, dataDir = "data") {
  const ctx = sectorContext(dataDir);
  const todo = pendingCusips(ctx, [set]);
  if (!todo.length) return 0;
  const next = await resolveSics(todo, read<SicCache>(runtimeSectorCache(), emptyCache()), get);
  write(runtimeSectorCache(), next);
  clearSectorMemo();
  return todo.length;
}
export { classify };
