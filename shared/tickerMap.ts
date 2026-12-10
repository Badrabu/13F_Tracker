/** Pure helpers for building data/ticker-map.json from OpenFIGI answers. No network in here. */
import type { TickerEntry } from "./tickers";

export type FigiRow = { ticker?: string; exchCode?: string; marketSector?: string; securityType?: string; securityType2?: string; name?: string };
export type FigiAnswer = { data?: FigiRow[]; warning?: string; error?: string };

const VALID = /^[A-Z][A-Z0-9.-]{0,9}$/;
const RANK: Record<string, number> = { "Common Stock": 0, ADR: 1, "Depositary Receipt": 1, REIT: 2, ETP: 3 };

/** OpenFIGI writes share classes as BRK/A. The rest of the app expects BRK.A. */
export const cleanTicker = (t: string | undefined): string | null => {
  const v = (t || "").trim().toUpperCase().replace(/\//g, ".");
  return VALID.test(v) ? v : null;
};

/** The best equity listing in an answer: common stock first, then ADRs, REITs, ETFs. Null when nothing usable. */
export function pickTicker(answer: FigiAnswer | undefined): string | null {
  const rows = (answer?.data || []).filter((r) => (r.marketSector || "Equity") === "Equity" && cleanTicker(r.ticker));
  if (!rows.length) return null;
  const rank = (r: FigiRow) => RANK[r.securityType2 || ""] ?? RANK[r.securityType || ""] ?? 9;
  const best = rows.map((r, i) => ({ r, i })).sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i)[0]!.r;
  return cleanTicker(best.ticker);
}

export const chunk = <T,>(xs: T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
};

const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
/** Skip anything we asked about recently, including CUSIPs OpenFIGI could not map (empty ticker). */
export function needsLookup(map: Record<string, TickerEntry>, cusip: string, today: string, maxAgeDays = 90): boolean {
  const e = map[cusip];
  return !e || !e.checked || days(e.checked, today) > maxAgeDays;
}

export function applyAnswers(map: Record<string, TickerEntry>, cusips: string[], answers: FigiAnswer[], today: string): Record<string, TickerEntry> {
  const out = { ...map };
  cusips.forEach((c, i) => {
    if (answers[i]?.error) return; // a failed lookup is retried next run, not recorded as "no ticker"
    out[c] = { ticker: pickTicker(answers[i]) || "", source: "OpenFIGI", checked: today };
  });
  return out;
}
