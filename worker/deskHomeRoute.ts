// My Desk home from the same rotation bundles the sector map uses. One read per quarter plus one per sector.
import { assembleDeskHome } from "../shared/deskHome";
import type { ValueNote } from "../shared/home";
import type { ConstituentRow, FilerInput } from "../shared/rotation";

type Built = { defaultPeriod: string; periods: string[]; sectorNames: Record<string, string> };

export async function buildDeskHome(
  ids: string[],
  names: Record<string, string>,
  built: Built,
  period: string,
  getJson: (file: string) => Promise<unknown | null>,
) {
  const load = async (p: string) => ((await getJson(`/cf/rotation-inputs-${p}.json`)) as FilerInput[] | null) || [];
  const current = await load(period);
  const older = built.periods.filter((p) => p < period).sort((a, b) => b.localeCompare(a));
  const previousPeriod = older[0];
  const previous = previousPeriod ? await load(previousPeriod) : [];
  const books: { period: string; inputs: FilerInput[] }[] = [];
  for (const p of built.periods) {
    const inputs = p === period ? current : p === previousPeriod ? previous : await load(p);
    books.push({ period: p, inputs });
  }
  const constituents: { investorId: string; rows: ConstituentRow[] }[] = [];
  await Promise.all(Object.keys(built.sectorNames).map(async (sector) => {
    const lists = (await getJson(`/cf/rotation-sector-${period}-${sector}.json`)) as { investorId: string; rows: ConstituentRow[] }[] | null;
    for (const list of lists || []) constituents.push(list);
  }));
  const baked = (await getJson(period === built.defaultPeriod ? "/cf/home-default.json" : `/cf/home-${period}.json`)) as { notes?: ValueNote[] } | null;
  return assembleDeskHome({
    period, ids, names, sectorNames: built.sectorNames, current, previous, books, constituents, notes: baked?.notes || [],
  });
}
