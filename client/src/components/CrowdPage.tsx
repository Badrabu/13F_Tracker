import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { signedUsd } from "@shared/charts";
import type { StockStat } from "@shared/stockStats";

/** Two columns from the unfiltered stock counts. This page does not download the research file. */
export function CrowdPage({ period, scope, onOpen }: { period: string; scope: string; onOpen: (cusip: string) => void }) {
  const q = useQuery<{ in: StockStat[]; out: StockStat[] }>({
    queryKey: ["/api/crowd", period, scope],
    queryFn: async () => (await apiRequest("GET", `/api/crowd?scope=${scope}${period ? `&period=${encodeURIComponent(period)}` : ""}`)).json(),
  });
  if (q.isLoading) return <p data-testid="crowd-loading">Reading the stored filings…</p>;
  const data = q.data || { in: [], out: [] };
  const col = (title: string, rows: StockStat[], testId: string) => (
    <section data-testid={testId}>
      <h2>{title}</h2>
      <ol className="move-board">
        {rows.map((row) => (
          <li key={row.cusip}>
            <button type="button" className="link-button" onClick={() => onOpen(row.cusip)}>{row.company}</button>
            <span>{row.bought} of {row.inScope} bought · {row.sold} sold</span>
            <span className={`num ${row.flow >= 0 ? "buy" : "sell"}`}>{signedUsd(row.flow)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
  return (
    <div className="home-lower" data-testid="crowd-page">
      {col("Crowd in", data.in, "crowd-in")}
      {col("Crowd out", data.out, "crowd-out")}
    </div>
  );
}
