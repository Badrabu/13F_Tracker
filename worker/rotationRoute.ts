// Desk rotation from the precomputed bundles. Pure so a test can count the reads.
import { aggregateConstituents, aggregateRotation, historyColumn, type ConstituentRow, type FilerInput, type RotationData } from "../shared/rotation";

type Built = { periods: string[]; sectorNames: Record<string, string> };

export async function buildRotation(
  ids: string[],
  built: Built,
  period: string,
  scope: "desk" | "floor",
  sector: string | undefined,
  getJson: (file: string) => Promise<unknown | null>,
): Promise<RotationData> {
  const bundles = new Map<string, FilerInput[]>();
  const bundle = async (p: string) => {
    const hit = bundles.get(p);
    if (hit) return hit;
    const rows = (await getJson(`/cf/rotation-inputs-${p}.json`)) as FilerInput[] | null;
    const list = rows || [];
    bundles.set(p, list);
    return list;
  };
  const inputsAll = await bundle(period);
  const byId = new Map(inputsAll.map((i) => [i.investorId, i]));
  const inputs: FilerInput[] = ids.map((id) => byId.get(id) || { investorId: id, reason: "Not loaded yet. See Watchlist > Pending funds." });
  const comparable = inputs.some((i) => i.summary) ? built.periods : [];
  const base = aggregateRotation(scope, period, comparable, inputs, built.sectorNames);
  const history = (await Promise.all(comparable.map(async (p) => {
    const rows = p === period ? inputs : await bundle(p);
    const known = new Map(rows.map((i) => [i.investorId, i]));
    return historyColumn(p, ids.map((id) => known.get(id) || { investorId: id, reason: "Not compared for this quarter." }));
  }))).filter((h): h is NonNullable<typeof h> => !!h);
  let constituents: RotationData["constituents"];
  if (sector) {
    const lists = (await getJson(`/cf/rotation-sector-${period}-${sector}.json`)) as { investorId: string; rows: ConstituentRow[] }[] | null;
    const want = new Set(ids);
    constituents = aggregateConstituents(sector, (lists || []).filter((l) => want.has(l.investorId)));
  }
  return { ...base, history, constituents };
}
