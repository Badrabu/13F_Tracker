import fs from "node:fs";
import { loadSets, prepareBooks, selectPeriod, type Prepared } from "./research";
import { tickerFor, type TickerEntry } from "../shared/tickers";

export type HoldingsFile = {
  period: string;
  periods: string[];
  funds: { id: string; name: string; total: number; lines: { c: string; n: string; v: number }[] }[];
  tickers?: Record<string, string>;
};

/** One quarter of share books, dollars already scaled, options left out. */
export function compactHoldings(prepared: Prepared[], period: string, periods: string[]): HoldingsFile {
  const funds: HoldingsFile["funds"] = [];
  for (const x of prepared) {
    if (!x.books || !x.periods) continue;
    const i = x.periods.indexOf(period);
    if (i < 0) continue;
    const book = x.books[i]!;
    const lines = [...book.holdings.values()]
      .filter((h) => h.value > 0 && h.cusip)
      .map((h) => ({ c: h.cusip, n: h.name, v: Math.round(h.value) }))
      .filter((line) => line.v > 0)
      .sort((a, b) => b.v - a.v || a.c.localeCompare(b.c));
    const total = lines.reduce((sum, line) => sum + line.v, 0);
    if (total <= 0) continue;
    funds.push({ id: x.s.id, name: x.s.name, total, lines });
  }
  funds.sort((a, b) => a.name.localeCompare(b.name));
  return { period, periods, funds };
}

let cached: { defaultPeriod: string; files: Map<string, HoldingsFile> } | undefined;

/** All stored share books for one quarter. The first call reads every filing file. */
export function holdingsFor(period?: string): HoldingsFile {
  if (!cached) {
    const prepared = prepareBooks(loadSets().sets);
    const { periodsAvailable, defaultPeriod } = selectPeriod(prepared);
    const files = new Map<string, HoldingsFile>();
    for (const item of periodsAvailable) files.set(item, compactHoldings(prepared, item, periodsAvailable));
    cached = { defaultPeriod, files };
  }
  const chosen = period && cached.files.has(period) ? period : cached.defaultPeriod;
  const file = cached.files.get(chosen);
  if (!file) throw new Error("No stored quarter is available for the index.");
  return withTickers(file);
}

/** CUSIP to ticker for every line in the book. Missing map means no tickers. */
export function withTickers(file: HoldingsFile): HoldingsFile {
  const tickerFile = "data/ticker-map.json";
  const map: Record<string, TickerEntry> = fs.existsSync(tickerFile) ? JSON.parse(fs.readFileSync(tickerFile, "utf8")) : {};
  const tickers: Record<string, string> = {};
  for (const fund of file.funds) for (const line of fund.lines) {
    if (tickers[line.c]) continue;
    const ticker = tickerFor(map, line.c);
    if (ticker) tickers[line.c] = ticker;
  }
  return { ...file, tickers };
}
