import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { usd } from "@shared/charts";
import { asBooks, blend, comparePortfolio, searchIssuers, type BlendMode } from "@shared/smartIndex";
import type { RegistryFile } from "@shared/registry";

type HoldingsFile = {
  period: string;
  periods: string[];
  funds: { id: string; name: string; total: number; lines: { c: string; n: string; v: number }[] }[];
  tickers?: Record<string, string>;
};

const MODE_KEY = "fw-index-mode";
const IDS_KEY = "fw-index-ids";
const PORTFOLIO_KEY = "fw-portfolio-text";

const read = (key: string) => {
  try { return localStorage.getItem(key); } catch { return null; }
};
const write = (key: string, value: string) => {
  try { localStorage.setItem(key, value); } catch { /* private mode */ }
};

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

function parsePortfolio(text: string): { label: string; value: number }[] {
  const rows: { label: string; value: number }[] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = /^(.*?)[,\t]\s*\$?\s*([0-9][0-9,]*(?:\.\d+)?)\s*$/.exec(trimmed);
    if (!match) continue;
    const value = Number(match[2].replace(/,/g, ""));
    if (Number.isFinite(value) && value >= 0) rows.push({ label: match[1].trim(), value });
  }
  return rows;
}

/** One blended 13F index, plus a portfolio that never leaves the browser. */
export function IndexView({ period, onPeriod, onOpen }: { period: string; onPeriod: (period: string) => void; onOpen: (cusip: string) => void }) {
  const registry = useQuery<RegistryFile>({
    queryKey: ["/api/registry"],
    queryFn: async () => (await apiRequest("GET", "/api/registry")).json(),
    staleTime: 120_000,
  });
  const holdings = useQuery<HoldingsFile>({
    queryKey: ["/api/holdings", period],
    queryFn: async () => (await apiRequest("GET", `/api/holdings${period ? `?period=${encodeURIComponent(period)}` : ""}`)).json(),
    staleTime: 120_000,
  });
  const [mode, setMode] = useState<BlendMode>(() => (read(MODE_KEY) === "book" ? "book" : "equal"));
  const [picked, setPicked] = useState<string[] | null>(null);
  const [portfolio, setPortfolio] = useState(() => read(PORTFOLIO_KEY) || "");

  useEffect(() => { write(MODE_KEY, mode); }, [mode]);
  useEffect(() => { if (picked) write(IDS_KEY, JSON.stringify(picked)); }, [picked]);
  useEffect(() => { write(PORTFOLIO_KEY, portfolio); }, [portfolio]);

  const funds = registry.data?.funds || [];
  const chosen = useMemo(() => {
    if (picked) return picked;
    const saved = read(IDS_KEY);
    if (!saved) return funds.map((fund) => fund.id);
    try {
      const ids = JSON.parse(saved) as string[];
      return Array.isArray(ids) ? ids : funds.map((fund) => fund.id);
    } catch { return funds.map((fund) => fund.id); }
  }, [picked, funds]);
  const books = useMemo(() => {
    const selected = new Set(chosen);
    return asBooks((holdings.data?.funds || []).filter((fund) => selected.has(fund.id)));
  }, [holdings.data, chosen]);
  const issuers = useMemo(() => {
    const out: Record<string, string> = {};
    for (const fund of holdings.data?.funds || []) for (const line of fund.lines) if (!out[line.c]) out[line.c] = line.n;
    return out;
  }, [holdings.data]);
  const tickers = holdings.data?.tickers || {};
  const rows = useMemo(() => blend(books, mode).slice(0, 20), [books, mode]);
  const compared = useMemo(() => comparePortfolio(parsePortfolio(portfolio).map((row) => {
    const hit = searchIssuers(issuers, tickers, row.label, 8).find((item) => {
      const q = row.label.trim().toLowerCase();
      return item.ticker?.toLowerCase() === q || item.cusip.toLowerCase() === q || item.name.toLowerCase() === q;
    });
    return hit ? { label: hit.cusip, value: row.value } : row;
  }), books, mode), [portfolio, books, mode, issuers, tickers]);
  const styleOf = new Map(funds.map((fund) => [fund.id, fund.style]));

  if (registry.isLoading || holdings.isLoading) return <p data-testid="index-loading">Reading the stored filings…</p>;
  if (registry.isError || holdings.isError) return <p data-testid="index-error">The index could not be loaded from the stored filings.</p>;

  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked([...next]);
  };

  return (
    <div className="page-stack" data-testid="index-page">
      <section className="page-card">
        <div className="page-card-head">
          <h2>Smart-money index</h2>
          <span>{books.length} funds · {holdings.data?.period}</span>
        </div>
        <p className="page-fine">A 13F is the long U.S. positions a manager reported at quarter-end. It can be up to 45 days late, it omits shorts, and it is not a recommendation.</p>
        <div className="index-tools">
          <button type="button" aria-pressed={mode === "equal"} onClick={() => setMode("equal")}>Equal weight</button>
          <button type="button" aria-pressed={mode === "book"} onClick={() => setMode("book")}>By book size</button>
          {holdings.data && holdings.data.periods.length > 1 && (
            <label>
              Quarter{" "}
              <select value={holdings.data.period} onChange={(e) => onPeriod(e.target.value)}>
                {holdings.data.periods.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
          )}
        </div>
        <ol className="move-board" data-testid="index-weights">
          {rows.map((row) => (
            <li key={row.cusip}>
              <button type="button" className="link-button" onClick={() => onOpen(row.cusip)}>{row.name}{tickers[row.cusip] && <small className="ix-tk"> {tickers[row.cusip]}</small>}</button>
              <span className="num">{pct(row.weight)}</span>
              <span className="num">{usd(row.value)}</span>
            </li>
          ))}
        </ol>
      </section>
      <section className="page-card" data-testid="index-portfolio">
        <div className="page-card-head">
          <h2>Funds like mine</h2>
          <span>Saved in this browser</span>
        </div>
        <p className="page-fine">One line per holding: the ticker, the CUSIP, or the company name as the 13F prints it, then the value. Example: 67066G104, 100000</p>
        <textarea className="index-input" value={portfolio} onChange={(e) => setPortfolio(e.target.value)} aria-label="Your portfolio" spellCheck={false} />
        {portfolio.trim() && (
          <div data-testid="index-compare">
            <p>{compared.matched} names matched · overlap {pct(compared.overlap)}{compared.unmatched.length ? ` · not in these filings: ${compared.unmatched.join(", ")}` : ""}</p>
            <h3>Closest funds</h3>
            <ol className="move-board">
              {compared.like.map((fund) => (
                <li key={fund.id}>
                  <span>{fund.name}</span>
                  <span>{styleOf.get(fund.id) || ""}</span>
                  <span className="num">{pct(fund.overlap)} overlap</span>
                </li>
              ))}
            </ol>
            <h3>Where you differ</h3>
            <ol className="move-board">
              {compared.tilts.map((row) => (
                <li key={row.cusip}>
                  <button type="button" className="link-button" onClick={() => onOpen(row.cusip)}>{row.name}{tickers[row.cusip] && <small className="ix-tk"> {tickers[row.cusip]}</small>}</button>
                  <span>you {pct(row.mine)}</span>
                  <span className="num">index {pct(row.other)}</span>
                </li>
              ))}
            </ol>
            <h3>In the index, not in your list</h3>
            <ol className="move-board">
              {compared.missing.map((row) => (
                <li key={row.cusip}>
                  <button type="button" className="link-button" onClick={() => onOpen(row.cusip)}>{row.name}{tickers[row.cusip] && <small className="ix-tk"> {tickers[row.cusip]}</small>}</button>
                  <span />
                  <span className="num">{pct(row.other)}</span>
                </li>
              ))}
            </ol>
            {compared.onlyYou.length > 0 && (
              <>
                <h3>Only in your list</h3>
                <ol className="move-board">
                  {compared.onlyYou.map((row) => (
                    <li key={row.label}><span>{row.label}</span><span /><span className="num">{pct(row.weight)}</span></li>
                  ))}
                </ol>
              </>
            )}
          </div>
        )}
      </section>
      <details className="viz-panel">
        <summary><span>Funds in the blend</span><small>{chosen.length} selected</small></summary>
        <div className="index-tools">
          <button type="button" onClick={() => setPicked(funds.map((fund) => fund.id))}>All funds</button>
          <button type="button" onClick={() => setPicked([])}>None</button>
        </div>
        <div className="index-funds">
          {funds.map((fund) => (
            <label key={fund.id}>
              <input type="checkbox" checked={chosen.includes(fund.id)} onChange={() => toggle(fund.id)} />
              <span>{fund.name}<br /><small>{fund.style}</small></span>
            </label>
          ))}
        </div>
      </details>
    </div>
  );
}
