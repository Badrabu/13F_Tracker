import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { signedUsd } from "@shared/charts";
import type { StockStat } from "@shared/stockStats";

/** Stocks for the funds in this view. The list is baked, so this page does not download the research file. */
export function StocksIndex({ period, scope, onOpen }: { period: string; scope: string; onOpen: (cusip: string) => void }) {
  const [limit, setLimit] = useState(40);
  const q = useQuery<StockStat[]>({
    queryKey: ["/api/stocks", period, scope],
    queryFn: async () => (await apiRequest("GET", `/api/stocks?scope=${scope}${period ? `&period=${encodeURIComponent(period)}` : ""}`)).json(),
  });
  if (q.isLoading) return <p data-testid="stocks-loading">Reading the stored filings…</p>;
  const rows = q.data || [];
  if (!rows.length) return <p data-testid="stocks-empty">No stock changes for the funds in this view.</p>;
  const shown = rows.slice(0, limit);
  return (
    <section className="page-card" data-testid="stocks-index" aria-label="Stocks">
      <p className="page-fine">{rows.length} stocks changed by the funds in this view.</p>
      <ol className="move-board">
        {shown.map((row) => (
          <li key={row.cusip}>
            <button type="button" className="link-button" data-testid={`stock-${row.cusip}`} onClick={() => onOpen(row.cusip)}>{row.company}</button>
            <span>{row.company} · {row.holders} of {row.inScope} hold · ▲{row.bought} ▼{row.sold} · {signedUsd(row.flow)}</span>
          </li>
        ))}
      </ol>
      {shown.length < rows.length && (
        <button type="button" className="button" onClick={() => setLimit((n) => n + 40)}>Show 40 more ({rows.length - shown.length} remaining)</button>
      )}
    </section>
  );
}
