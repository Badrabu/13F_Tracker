// Home summary. Numbers come from the same research and sector helpers as the other pages.
import { loadResearch } from "./research";
import { rotation } from "./rotation";
import { dossier } from "./pages";
import { floorInvestors } from "@shared/follows";
import { homeCards, homeSentence, homeTitle, type HomeFund, type HomeInput, type HomeName } from "@shared/home";
import type { Move } from "@shared/schema";

const floorIds = () => floorInvestors().filter((i) => i.category === "13F").map((i) => i.id);

function namesFrom(moves: Move[]): HomeName[] {
  const by = new Map<string, HomeName>();
  for (const m of moves) {
    const row = by.get(m.cusip) || { cusip: m.cusip, company: m.company, flow: 0, added: 0, opened: 0, cut: 0, exited: 0 };
    row.flow += m.flow || 0;
    if (m.kind === "New position") row.opened++;
    else if (m.kind === "Addition") row.added++;
    else if (m.kind === "Reduction") row.cut++;
    else if (m.kind === "Full exit") row.exited++;
    by.set(m.cusip, row);
  }
  return [...by.values()];
}

export function buildHome(period: string | undefined, scope: "desk" | "floor", active?: string[]) {
  const ids = scope === "desk" && active?.length ? active : floorIds();
  const research = loadResearch(undefined, "data", { period, active: ids });
  const rot = rotation(undefined, "data", { period: research.period, scope: "floor", ids });
  const moves = research.moves.filter((m) => ids.includes(m.investorId));
  const funds: HomeFund[] = ids.map((id) => {
    const page = dossier(undefined, id, "data", { period: research.period });
    return {
      id,
      name: page?.name || id,
      turnover: page?.turnover?.oneWay || 0,
      traded: page?.turnover?.flowAbs || 0,
      positions: page?.positions || 0,
    };
  });
  const input: HomeInput = {
    period: research.period,
    previousPeriod: research.previousPeriod,
    fundCount: ids.length,
    sectors: rot.sectors.map((s) => ({ id: s.id, name: s.name, flow: s.flow, funds: s.fundsBuying + s.fundsSelling })),
    names: namesFrom(moves),
    funds,
  };
  return {
    scope,
    period: input.period,
    previousPeriod: input.previousPeriod,
    fundCount: input.fundCount,
    title: homeTitle(input.period),
    sentence: homeSentence(input),
    cards: homeCards(input),
    filingCheck: research.filingCheck,
    observedAt: research.observedAt,
  };
}
