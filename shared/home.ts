// Home cards. Every number is passed in from stored filings. This module does not fetch or guess.

export type HomeSector = { id: string; name: string; flow: number; funds: number };
export type HomeName = {
  cusip: string;
  company: string;
  ticker?: string;
  flow: number;
  added: number;
  opened: number;
  cut: number;
  exited: number;
};
export type HomeFund = { id: string; name: string; turnover: number; traded: number; positions: number };
export type HomeInput = {
  period: string;
  previousPeriod: string;
  fundCount: number;
  sectors: HomeSector[];
  names: HomeName[];
  funds: HomeFund[];
};

export type HomeCard = {
  id: "sector" | "bought" | "sold" | "fund" | "crowd";
  sentence: string;
  value: number;
  href: string;
  filingsHref: string;
  /** Second-place context, shown under the card rather than in the one-line summary. */
  note?: string;
};

const quarterLabel = (period: string) => {
  const month = Number(period.slice(5, 7));
  return `Q${Math.ceil(month / 3)} ${period.slice(0, 4)}`;
};

const monthName = (period: string) => {
  const names = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return `${names[Number(period.slice(5, 7)) - 1]} ${Number(period.slice(8, 10))}`;
};

export function homeTitle(period: string): string {
  return `${quarterLabel(period)} at a glance`;
}

export function homeSentence(input: Pick<HomeInput, "fundCount" | "previousPeriod" | "period">): string {
  return `What ${input.fundCount} funds changed between ${monthName(input.previousPeriod)} and ${monthName(input.period)}, from their SEC 13F filings.`;
}

const money = (n: number) => {
  const sign = n < 0 ? "−" : "";
  const a = Math.abs(n);
  const body = a >= 1e9 ? `$${(a / 1e9).toFixed(1)}B` : a >= 1e6 ? `$${(a / 1e6).toFixed(1)}M` : `$${Math.round(a).toLocaleString("en-US")}`;
  return `${sign}${body}`;
};

const nameOf = (n: HomeName) => (n.ticker ? `${n.company} (${n.ticker})` : n.company);

/** Cards in the required order. A card is omitted only when the input cannot support it. */
export function homeCards(input: HomeInput): HomeCard[] {
  const cards: HomeCard[] = [];
  const sector = [...input.sectors].filter((s) => s.id !== "unclassified" && s.id !== "funds").sort((a, b) => Math.abs(b.flow) - Math.abs(a.flow))[0];
  if (sector) {
    const buying = sector.flow >= 0;
    cards.push({
      id: "sector",
      value: sector.flow,
      sentence: `${sector.name} had the biggest swing: net ${buying ? "buying" : "selling"} of ${money(sector.flow)} across ${sector.funds} funds.`,
      href: `#/rotation?sector=${encodeURIComponent(sector.id)}`,
      filingsHref: "#/sources",
    });
  }
  const bought = [...input.names].filter((n) => n.flow > 0).sort((a, b) => b.flow - a.flow)[0];
  if (bought) {
    const n = bought.opened + bought.added;
    cards.push({
      id: "bought",
      value: bought.flow,
      sentence: `${nameOf(bought)} was the most-bought name: ${n} funds added or opened, net +${money(bought.flow).replace(/^−/, "")}.`,
      href: `#/names/${bought.cusip}`,
      filingsHref: `#/names/${bought.cusip}`,
    });
  }
  const sold = [...input.names].filter((n) => n.flow < 0).sort((a, b) => a.flow - b.flow)[0];
  if (sold) {
    const n = sold.cut + sold.exited;
    cards.push({
      id: "sold",
      value: sold.flow,
      sentence: `${sold.company} was the most-sold name: ${n} funds cut or exited, net ${money(sold.flow)}.`,
      href: `#/names/${sold.cusip}`,
      filingsHref: `#/names/${sold.cusip}`,
    });
  }
  const ranked = [...input.funds].filter((f) => f.positions >= 10).sort((a, b) => b.turnover - a.turnover);
  const active = ranked[0];
  const second = ranked[1];
  if (active) {
    cards.push({
      id: "fund",
      value: active.traded,
      sentence: `${active.name} was the most active: it changed ${(active.turnover * 100).toFixed(0)}% of its book, about ${money(active.traded)} traded at implied 13F prices.`,
      href: `#/funds/${active.id}`,
      filingsHref: `#/funds/${active.id}`,
      note: second ? `${second.name} is next, at ${(second.turnover * 100).toFixed(0)}% of its book. A very large book can lead this list because more positions changed.` : undefined,
    });
  }
  const crowdAdd = [...input.names].sort((a, b) => (b.opened + b.added) - (a.opened + a.added) || Math.abs(b.flow) - Math.abs(a.flow) || a.cusip.localeCompare(b.cusip))[0];
  const crowdCut = [...input.names].sort((a, b) => (b.cut + b.exited) - (a.cut + a.exited) || Math.abs(b.flow) - Math.abs(a.flow) || a.cusip.localeCompare(b.cusip))[0];
  if (crowdAdd && crowdCut && (crowdAdd.opened + crowdAdd.added > 0 || crowdCut.cut + crowdCut.exited > 0)) {
    cards.push({
      id: "crowd",
      value: crowdAdd.opened + crowdAdd.added,
      sentence: `${crowdAdd.opened + crowdAdd.added} of ${input.fundCount} funds added ${crowdAdd.company}. ${crowdCut.cut + crowdCut.exited} of ${input.fundCount} cut ${crowdCut.company}.`,
      href: "#/crowd",
      filingsHref: "#/crowd",
    });
  }
  return cards.slice(0, 5);
}

export type SectorFund = { id: string; name: string; flow: number; valueBefore: number; valueAfter: number };
export type SectorDetail = {
  id: string; name: string; flow: number; funds: number;
  opened: number; added: number; trimmed: number; exited: number;
  previous?: number;
  byFund: SectorFund[];
};
export type HomeMove = { cusip: string; company: string; flow: number; up: number; down: number };
export type HomeFundRow = { id: string; name: string; manager?: string; turnover: number; priorTurnover?: number; net: number; positions: number; suspect: boolean };
export type ValueNote = { id: string; name: string; periods: string[]; median: number };
export type HomeDeskInput = HomeInput & {
  sectorsDetail: SectorDetail[];
  books: { period: string; value: number }[];
  boughtTotal: number;
  soldTotal: number;
  moves: HomeMove[];
  fundRows: HomeFundRow[];
  notes: ValueNote[];
};
export type HomeDesk = {
  eyebrow: string;
  headline: string;
  sentence: string;
  hero: {
    sectorId: string; sector: string; flow: number; funds: number;
    concentration?: { fundId: string; fund: string; share: number; bookBefore: number; bookAfter: number; without: number };
    bars: { id: string; name: string; flow: number; previous?: number; opened?: number; added?: number; trimmed?: number; exited?: number }[];
  } | null;
  inflow: { sectorId: string; sector: string; flow: number; funds: number; top: { id: string; name: string; flow: number }[] } | null;
  totals: { bought: number; sold: number; net: number; books: { period: string; value: number }[] };
  bought: { cusip: string; company: string; flow: number } | null;
  sold: { cusip: string; company: string; flow: number } | null;
  active: { id: string; name: string; turnover: number; priorTurnover?: number; runnerUp?: { name: string; turnover: number } } | null;
  crowd: {
    added: { cusip: string; company: string; count: number; flow: number };
    cut: { cusip: string; company: string; count: number; flow: number };
    others: { cusip: string; company: string; count: number; side: "added" | "cut" }[];
  } | null;
  moves: HomeMove[];
  funds: HomeFundRow[];
  notes: ValueNote[];
};

const tradable = (s: { id: string }) => s.id !== "unclassified" && s.id !== "funds";

/** The home page model. Every figure is taken from the input; nothing is filled in. */
export function homeDesk(input: HomeDeskInput): HomeDesk {
  const sectors = input.sectorsDetail.filter(tradable);
  const soldSector = [...sectors].filter((s) => s.flow < 0).sort((a, b) => a.flow - b.flow)[0];
  const boughtSector = [...sectors].filter((s) => s.flow > 0).sort((a, b) => b.flow - a.flow)[0];
  const headline = soldSector && boughtSector
    ? `Funds sold ${soldSector.name} and bought ${boughtSector.name}`
    : soldSector ? `Funds sold ${soldSector.name}`
    : boughtSector ? `Funds bought ${boughtSector.name}`
    : input.period;
  const swing = [...sectors].sort((a, b) => Math.abs(b.flow) - Math.abs(a.flow))[0];
  let hero: HomeDesk["hero"] = null;
  if (swing) {
    const sameSign = swing.byFund.filter((f) => swing.flow === 0 || f.flow / swing.flow > 0);
    const lead = [...sameSign].sort((a, b) => Math.abs(b.flow) - Math.abs(a.flow))[0];
    const share = lead && swing.flow ? lead.flow / swing.flow : 0;
    hero = {
      sectorId: swing.id, sector: swing.name, flow: swing.flow, funds: swing.funds,
      concentration: lead && share >= 0.5 ? {
        fundId: lead.id, fund: lead.name, share, bookBefore: lead.valueBefore, bookAfter: lead.valueAfter, without: swing.flow - lead.flow,
      } : undefined,
      bars: [...input.sectorsDetail].filter((s) => s.id !== "unclassified").sort((a, b) => Math.abs(b.flow) - Math.abs(a.flow)).slice(0, 7)
        .map((s) => ({ id: s.id, name: s.name, flow: s.flow, previous: s.previous, opened: s.opened, added: s.added, trimmed: s.trimmed, exited: s.exited })),
    };
  }
  const inflowSector = boughtSector;
  const inflow = inflowSector ? {
    sectorId: inflowSector.id, sector: inflowSector.name, flow: inflowSector.flow, funds: inflowSector.funds,
    top: [...inflowSector.byFund].filter((f) => f.flow > 0).sort((a, b) => b.flow - a.flow).slice(0, 2).map((f) => ({ id: f.id, name: f.name, flow: f.flow })),
  } : null;
  const bought = [...input.names].filter((n) => n.flow > 0).sort((a, b) => b.flow - a.flow)[0];
  const sold = [...input.names].filter((n) => n.flow < 0).sort((a, b) => a.flow - b.flow)[0];
  const ranked = [...input.fundRows].filter((f) => f.positions >= 10).sort((a, b) => b.turnover - a.turnover);
  const active = ranked[0] ? {
    id: ranked[0].id, name: ranked[0].name, turnover: ranked[0].turnover, priorTurnover: ranked[0].priorTurnover,
    runnerUp: ranked[1] ? { name: ranked[1].name, turnover: ranked[1].turnover } : undefined,
  } : null;
  const addCount = (n: HomeName) => n.opened + n.added;
  const cutCount = (n: HomeName) => n.cut + n.exited;
  const adds = [...input.names].filter((n) => addCount(n) > 0).sort((a, b) => addCount(b) - addCount(a) || Math.abs(b.flow) - Math.abs(a.flow) || a.cusip.localeCompare(b.cusip));
  const cuts = [...input.names].filter((n) => cutCount(n) > 0).sort((a, b) => cutCount(b) - cutCount(a) || Math.abs(b.flow) - Math.abs(a.flow) || a.cusip.localeCompare(b.cusip));
  const crowdAdd = adds[0];
  const crowdCut = cuts[0];
  const crowd = crowdAdd && crowdCut ? {
    added: { cusip: crowdAdd.cusip, company: crowdAdd.company, count: addCount(crowdAdd), flow: crowdAdd.flow },
    cut: { cusip: crowdCut.cusip, company: crowdCut.company, count: cutCount(crowdCut), flow: crowdCut.flow },
    others: [
      ...adds.filter((n) => n.cusip !== crowdAdd.cusip && addCount(n) === addCount(crowdAdd)).map((n) => ({ cusip: n.cusip, company: n.company, count: addCount(n), side: "added" as const })),
      ...cuts.filter((n) => n.cusip !== crowdCut.cusip && cutCount(n) === cutCount(crowdCut)).map((n) => ({ cusip: n.cusip, company: n.company, count: cutCount(n), side: "cut" as const })),
    ].slice(0, 4),
  } : null;
  return {
    eyebrow: homeTitle(input.period),
    headline,
    sentence: homeSentence(input),
    hero, inflow,
    totals: { bought: input.boughtTotal, sold: input.soldTotal, net: input.boughtTotal - input.soldTotal, books: input.books },
    bought: bought ? { cusip: bought.cusip, company: bought.company, flow: bought.flow } : null,
    sold: sold ? { cusip: sold.cusip, company: sold.company, flow: sold.flow } : null,
    active, crowd,
    moves: [...input.moves].sort((a, b) => Math.abs(b.flow) - Math.abs(a.flow)).slice(0, 9),
    funds: [...input.fundRows].sort((a, b) => b.turnover - a.turnover),
    notes: input.notes,
  };
}
