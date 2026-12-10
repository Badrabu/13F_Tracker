/**
 * Fill data/ticker-map.json (CUSIP -> ticker) from OpenFIGI for every CUSIP in the latest stored filings.
 *   npx tsx script/build-ticker-map.ts [--limit 200] [--dry] [--force]
 * OPENFIGI_API_KEY is optional. Without a key OpenFIGI allows roughly 25 requests a minute with 10 lookups
 * each, so a first full run takes a while; with a key it is a minute or two. Check OpenFIGI's current terms.
 * Safe to stop and resume: progress is written every few batches.
 */
import fs from "node:fs";
import path from "node:path";
import type { TickerEntry } from "../shared/tickers";
import { applyAnswers, chunk, needsLookup, type FigiAnswer } from "../shared/tickerMap";

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(`--${n}`);
const limit = Number(args[args.indexOf("--limit") + 1]) || Infinity;
const key = process.env.OPENFIGI_API_KEY;
const today = new Date().toISOString().slice(0, 10);
const file = path.resolve("data/ticker-map.json");
const batch = key ? 100 : 10, pause = key ? 300 : 2600;

const cusips = new Set<string>();
for (const f of fs.readdirSync("data").filter((x) => x.endsWith(".json"))) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join("data", f), "utf8"));
    if (!Array.isArray(j.docs) || !j.docs.length) continue;
    const latest = [...j.docs].sort((a: { period: string }, b: { period: string }) => b.period.localeCompare(a.period))[0];
    for (const r of latest.rows || []) if (/^[0-9A-Z]{9}$/.test(String(r.cusip).toUpperCase()) && !r.option) cusips.add(String(r.cusip).toUpperCase());
  } catch { /* not a fund file */ }
}
let map: Record<string, TickerEntry> = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
const todo = [...cusips].filter((c) => flag("force") || needsLookup(map, c, today)).slice(0, limit);
console.log(`${cusips.size} CUSIPs in the latest filings, ${todo.length} to look up, ${Math.ceil(todo.length / batch)} requests${key ? "" : " (no API key: slow)"}.`);
if (flag("dry")) process.exit(0);

const save = () => { fs.writeFileSync(`${file}.tmp`, JSON.stringify(Object.fromEntries(Object.entries(map).sort()), null, 1) + "\n"); fs.renameSync(`${file}.tmp`, file); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function lookup(ids: string[]): Promise<FigiAnswer[]> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch("https://api.openfigi.com/v3/mapping", {
      method: "POST",
      headers: { "content-type": "application/json", ...(key ? { "x-openfigi-apikey": key } : {}) },
      body: JSON.stringify(ids.map((idValue) => ({ idType: "ID_CUSIP", idValue, exchCode: "US" }))),
    });
    if (res.status === 429) { await sleep((Number(res.headers.get("retry-after")) || 60) * 1000); continue; }
    if (!res.ok) throw new Error(`OpenFIGI answered ${res.status}`);
    return (await res.json()) as FigiAnswer[];
  }
  throw new Error("OpenFIGI kept rate limiting; try again later.");
}

let done = 0;
for (const [i, ids] of chunk(todo, batch).entries()) {
  map = applyAnswers(map, ids, await lookup(ids), today);
  done += ids.length;
  if (i % 10 === 9) { save(); console.log(`${done}/${todo.length}`); }
  await sleep(pause);
}
save();
const found = Object.values(map).filter((e) => e.ticker).length;
console.log(`Done. ${found} of ${Object.keys(map).length} CUSIPs have a ticker.`);
