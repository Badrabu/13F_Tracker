import { useMemo, useState } from "react";
import { signedUsd } from "@shared/charts";
import type { Move } from "@shared/schema";

/** Stocks changed by the funds in this view, largest estimated flow first. */
export function StocksIndex({ moves, onOpen }: { moves: Move[]; onOpen: (cusip: string) => void }) {
  const [limit, setLimit] = useState(40);
  const rows = useMemo(() => {
    const by = new Map<string, { cusip: string; company: string; flow: number; funds: number }>();
    const seen = new Set<string>();
    for (const m of moves) {
      const key = `${m.investorId}|${m.cusip}`;
      const row = by.get(m.cusip) || { cusip: m.cusip, company: m.company, flow: 0, funds: 0 };
      row.flow += m.flow || 0;
      if (!seen.has(key)) {
        seen.add(key);
        row.funds++;
      }
      by.set(m.cusip, row);
    }
    return [...by.values()].sort((a, b) => Math.abs(b.flow) - Math.abs(a.flow) || a.company.localeCompare(b.company));
  }, [moves]);
  if (!rows.length) return <p data-testid="stocks-empty">No stock changes for the funds in this view.</p>;
  const shown = rows.slice(0, limit);
  return (
    <section className="page-card" data-testid="stocks-index" aria-label="Stocks">
      <p className="page-fine">{rows.length} stocks changed by the funds in this view.</p>
      <ol className="move-board">
        {shown.map((row) => (
          <li key={row.cusip}>
            <button type="button" className="link-button" data-testid={`stock-${row.cusip}`} onClick={() => onOpen(row.cusip)}>{row.company}</button>
            <span>{row.funds} {row.funds === 1 ? "fund" : "funds"}</span>
            <span className={`num ${row.flow >= 0 ? "buy" : "sell"}`}>{row.flow >= 0 ? "▲" : "▼"} {signedUsd(row.flow)}</span>
          </li>
        ))}
      </ol>
      {shown.length < rows.length && (
        <button type="button" className="button" onClick={() => setLimit((n) => n + 40)}>Show 40 more ({rows.length - shown.length} remaining)</button>
      )}
    </section>
  );
}
