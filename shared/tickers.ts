// Tickers come only from data/ticker-map.json. A missing file means no badge.

export type TickerEntry = { ticker: string; source: string; checked: string };

export function tickerFor(map: Record<string, TickerEntry> | undefined, cusip: string): string | undefined {
  const row = map?.[cusip.toUpperCase()];
  const ticker = row?.ticker?.trim();
  if (!ticker || !/^[A-Z][A-Z0-9.-]{0,9}$/.test(ticker)) return undefined;
  return ticker;
}
