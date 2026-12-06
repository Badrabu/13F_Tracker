// One-line stories for a fund page and a stock page. Built only from compared filings.

export type StoryChange = { company: string; cusip: string; kind: string; valueAfter: number; flow: number };
export type FundStory = { headline: string; opened: StoryChange[]; exits: StoryChange[] };

export function fundStory(name: string, turnover: number | undefined, changes: StoryChange[]): FundStory {
  const opened = changes.filter((c) => c.kind === "New position").sort((a, b) => b.valueAfter - a.valueAfter);
  const exits = changes.filter((c) => c.kind === "Full exit").sort((a, b) => a.flow - b.flow);
  const rebuilt = (turnover || 0) >= 0.4;
  const headline = rebuilt
    ? `${name} rebuilt its book: ${opened.length} new positions and ${exits.length} full exits`
    : `${name} made small changes: ${opened.length} new positions and ${exits.length} full exits`;
  return { headline, opened: opened.slice(0, 3), exits: exits.slice(0, 2) };
}

export type StockHolder = { fund: string; flow: number | null; shares: number; previousShares: number };
export function stockStory(name: string, fundCount: number, holders: StockHolder[]): string {
  const holding = holders.filter((h) => h.shares > 0);
  const bought = holders.filter((h) => (h.flow || 0) > 0);
  const trimmed = holders.filter((h) => (h.flow || 0) < 0 && h.shares > 0);
  const exited = holders.filter((h) => h.previousShares > 0 && h.shares === 0 && (h.flow || 0) < 0);
  const reentered = holders.filter((h) => h.previousShares === 0 && h.shares > 0);
  const lead = `${holding.length} of ${fundCount} funds hold ${name}`;
  const boughtNote = bought.length === 0 ? "none bought" : bought.length === 1 ? `${bought[0]!.fund} bought` : `${bought.length} bought`;
  const trim = trimmed.length === 0 ? "no fund trimmed" : trimmed.length === 1 ? `only ${trimmed[0]!.fund} trimmed` : `${trimmed.map((h) => h.fund).join(", ")} trimmed`;
  const extra = exited.length ? ` ${exited.map((h) => h.fund).join(", ")} exited.` : reentered.length ? ` ${reentered.map((h) => h.fund).join(", ")} re-entered.` : "";
  return `${lead}; ${boughtNote}; ${trim}.${extra}`;
}
