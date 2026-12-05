import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { portfolioOverlap, sectorGaps } from "@shared/compare";
import { pct1 } from "@shared/charts";
import type { DossierData, Investor } from "@shared/schema";
import { LoadingState, ErrorState, EmptyState } from "./states";
import { PageHeader } from "./PageHeader";

export function CompareView({ a, b, period, investors, onPick }: {
  a: string; b: string; period?: string; investors: Investor[];
  onPick: (which: "a" | "b", id: string) => void;
}) {
  const funds = investors.filter((i) => i.category === "13F" && !i.removed);
  const left = useQuery<DossierData>({
    queryKey: ["/api/dossier", a, period || ""],
    enabled: !!a,
    queryFn: async () => (await apiRequest("GET", `/api/dossier/${encodeURIComponent(a)}${period ? `?period=${period}` : ""}`)).json(),
  });
  const right = useQuery<DossierData>({
    queryKey: ["/api/dossier", b, period || ""],
    enabled: !!b,
    queryFn: async () => (await apiRequest("GET", `/api/dossier/${encodeURIComponent(b)}${period ? `?period=${period}` : ""}`)).json(),
  });
  const picker = (which: "a" | "b", value: string) => (
    <label>
      Fund {which === "a" ? "A" : "B"}
      <select aria-label={`Fund ${which === "a" ? "A" : "B"}`} value={value} onChange={(e) => onPick(which, e.target.value)}>
        <option value="">Choose a fund</option>
        {funds.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
      </select>
    </label>
  );
  const ready = left.data && right.data && a && b && a !== b;
  const asBook = (rows: { cusip: string; company: string; weight: number }[] | undefined) => (rows || []).map((p) => ({ cusip: p.cusip, name: p.company, weight: p.weight }));
  const overlap = ready ? portfolioOverlap(asBook(left.data!.book), asBook(right.data!.book)) : undefined;
  const gaps = ready ? sectorGaps(
    (left.data!.sectors || []).map((s) => ({ id: s.id, name: s.name, weight: s.weight })),
    (right.data!.sectors || []).map((s) => ({ id: s.id, name: s.name, weight: s.weight })),
  ) : [];
  return (
    <div className="page-stack" data-testid="compare">
      <PageHeader eyebrow="COMPARE · TWO SHARE BOOKS" title="Compare" sentence="How much of two funds' reported share books is the same names." />
      <div className="filter-row">{picker("a", a)}{picker("b", b)}</div>
      {!a || !b ? <EmptyState title="Pick two funds">Overlap compares the share books those funds reported. Options stay out of the weights.</EmptyState> : a === b ? <EmptyState title="Pick two different funds">The same fund overlaps itself completely. Choose another name.</EmptyState> : left.isError || right.isError ? (
        <ErrorState title="Couldn't load one of these funds" message="The filings on file are unchanged. Try again, or pick another fund." detail={(left.error || right.error)?.message} onRetry={() => { left.refetch(); right.refetch(); }} />
      ) : !ready ? <LoadingState label="Loading both share books" /> : (
        <>
          <section className="page-card">
            <h2>Overlap</h2>
            <p data-testid="compare-overlap">{pct1(overlap!.overlapPct)} of the smaller weight on each shared CUSIP. Jaccard {overlap!.jaccard.toFixed(2)}. {overlap!.shared} shared names.</p>
            <p className="page-fine">Weights are each fund's own share book. Identical books read 100. Disjoint books read 0. This uses every position returned for the quarter, not prices.</p>
          </section>
          <section className="page-card">
            <h2>Sector weights</h2>
            <table className="chart-data">
              <caption className="sr-only">Sector weight of fund A minus fund B. Newest quarter, not a time series.</caption>
              <thead><tr><th scope="col">Sector</th><th scope="col">{left.data!.name}</th><th scope="col">{right.data!.name}</th><th scope="col">Gap</th></tr></thead>
              <tbody>
                {gaps.map((g) => <tr key={g.id}><th scope="row">{g.name}</th><td>{pct1(g.weightA)}</td><td>{pct1(g.weightB)}</td><td>{g.gap >= 0 ? "+" : ""}{g.gap.toFixed(1)} pp</td></tr>)}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
