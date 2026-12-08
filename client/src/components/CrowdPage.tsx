import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { signedUsd } from "@shared/charts";
import type { StockStat } from "@shared/stockStats";
import { ConsensusBoard, ConsensusLegend } from "./viz/ConsensusBoard";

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
    <div className="page-stack" data-testid="crowd-page">
      <section className="page-card">
        <div className="page-card-head"><h2>Where the funds agree, and where they pull apart</h2><span>Each dot is one fund · strongest buying first</span></div>
        <ConsensusLegend />
        <ConsensusBoard rows={[...data.in.slice(0, 10), ...data.out.slice(0, 10)]} limit={18} onOpen={onOpen} testId="crowd-board" />
        <p className="page-fine">Counts come from quarter-end share changes among the funds in view. A lopsided rope is a crowd; an even one is a contested stock. Estimated flow is not a trade record.</p>
      </section>
      <details className="viz-panel">
        <summary><span>Show as lists</span><small>The same stocks, as plain text</small></summary>
        <div className="home-lower">
          {col("Crowd in", data.in, "crowd-in")}
          {col("Crowd out", data.out, "crowd-out")}
        </div>
      </details>
    </div>
  );
}
