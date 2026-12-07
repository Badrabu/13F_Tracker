import { crowdRank, statsFromLines, type StockLine, type StockStat } from "../shared/stockStats";

type GetJson = <T>(file: string) => Promise<T | undefined>;

export async function builtStocks(scope: "desk" | "floor", ids: string[], period: string, getJson: GetJson): Promise<StockStat[]> {
  if (scope === "floor") return (await getJson<StockStat[]>(`/cf/stocks-${period}-floor.json`)) || [];
  const lines = (await getJson<StockLine[]>(`/cf/stocks-lines-${period}.json`)) || [];
  return statsFromLines(lines, new Set(ids), ids.length).slice(0, 500);
}

export async function builtCrowd(scope: "desk" | "floor", ids: string[], period: string, getJson: GetJson): Promise<{ in: StockStat[]; out: StockStat[] }> {
  if (scope === "floor") return (await getJson<{ in: StockStat[]; out: StockStat[] }>(`/cf/crowd-${period}-floor.json`)) || { in: [], out: [] };
  const lines = (await getJson<StockLine[]>(`/cf/stocks-lines-${period}.json`)) || [];
  const ranked = crowdRank(statsFromLines(lines, new Set(ids), ids.length));
  return {
    in: ranked.filter((r) => r.bought >= r.sold && r.bought > 0).slice(0, 50),
    out: ranked.filter((r) => r.sold > r.bought).slice(0, 50),
  };
}
