import { useMemo, useState } from "react";
import { signedUsd } from "@shared/charts";
import { stockStats } from "@shared/stockStats";
import type { Move } from "@shared/schema";

/** Stocks changed by the funds in this view. Counts are unfiltered; a second line appears only when thresholds hide funds. */
export function StocksIndex({ moves, visible, holders, inScope, minChange, minWeight, onOpen }: {
  moves: Move[];
  visible: Move[];
  holders: Map<string, number>;
  inScope: number;
  minChange: number;
  minWeight: number;
  onOpen: (cusip: string) => void;
}) {
  const [limit, setLimit] = useState(40);
  const rows = useMemo(() => stockStats(moves, holders, inScope), [moves, holders, inScope]);
  const shownFunds = useMemo(() => {
    const by = new Map<string, number>();
    const seen = new Set<string>();
    for (const m of visible) {
      const key = `${m.investorId}|${m.cusip}`;
      if (seen.has(key)) continue;
      seen.add(key);
      by.set(m.cusip, (by.get(m.cusip) || 0) + 1);
    }
    return by;
  }, [visible]);
  if (!rows.length) return <p data-testid="stocks-empty">No stock changes for the funds in this view.</p>;
  const shown = rows.slice(0, limit);
  return (
    <section className="page-card" data-testid="stocks-index" aria-label="Stocks">
      <p className="page-fine">{rows.length} stocks changed by the funds in this view.</p>
      <ol className="move-board">
        {shown.map((row) => {
          const k = shownFunds.get(row.cusip) || 0;
          const filtered = k !== row.bought + row.sold;
          return (
            <li key={row.cusip}>
              <button type="button" className="link-button" data-testid={`stock-${row.cusip}`} onClick={() => onOpen(row.cusip)}>{row.company}</button>
              <span>{row.company} · {row.holders} of {row.inScope} hold · ▲{row.bought} ▼{row.sold} · {signedUsd(row.flow)}</span>
              {filtered && <span className="page-fine">{k} shown with your filters (≥{minChange}% change, ≥{minWeight}% of book)</span>}
            </li>
          );
        })}
      </ol>
      {shown.length < rows.length && (
        <button type="button" className="button" onClick={() => setLimit((n) => n + 40)}>Show 40 more ({rows.length - shown.length} remaining)</button>
      )}
    </section>
  );
}
