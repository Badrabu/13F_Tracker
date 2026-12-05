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
  const crowdAdd = [...input.names].sort((a, b) => (b.opened + b.added) - (a.opened + a.added))[0];
  const crowdCut = [...input.names].sort((a, b) => (b.cut + b.exited) - (a.cut + a.exited))[0];
  if (crowdAdd && crowdCut && (crowdAdd.opened + crowdAdd.added > 0 || crowdCut.cut + crowdCut.exited > 0)) {
    cards.push({
      id: "crowd",
      value: crowdAdd.opened + crowdAdd.added,
      sentence: `${crowdAdd.opened + crowdAdd.added} of ${input.fundCount} funds added ${crowdAdd.company}. ${crowdCut.cut + crowdCut.exited} of ${input.fundCount} cut ${crowdCut.company}.`,
      href: "#/moves?tab=crowd",
      filingsHref: "#/moves?tab=crowd",
    });
  }
  return cards.slice(0, 5);
}
