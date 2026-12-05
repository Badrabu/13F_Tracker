// Plain-English definitions. Copy is fixed; tooltips and The Fine Print both read this list.
// Turnover quotes the calculation in shared/dossier-metrics.ts. Nothing here implies intent.

export type GlossaryTerm = { id: string; term: string; definition: string };

export const TURNOVER_DEFINITION =
  "One-way turnover is 0.5 × Σ|flow| ÷ the average of this and last quarter's share-book value. It uses implied 13F prices, not market prices or AUM.";

export const GLOSSARY: GlossaryTerm[] = [
  { id: "13f", term: "13F", definition: "A quarterly report that large US investment managers file with the SEC, listing the US-listed stocks and options they held on the last day of the quarter." },
  { id: "as-of", term: "As of vs filed", definition: "'As of' is the quarter-end date the holdings are measured. 'Filed' is the day the fund sent the report. The gap can be up to 45 days." },
  { id: "share-book", term: "Share book", definition: "The stock positions in a fund's 13F, without options." },
  { id: "weight", term: "Weight", definition: "A position's share of the fund's reported share-book value." },
  { id: "implied-price", term: "Implied 13F price", definition: "Reported value divided by reported shares. It is the quarter-end price the filing implies, not a market feed." },
  { id: "estimated-flow", term: "Estimated flow", definition: "Shares added or sold times the implied price. It estimates dollars moved by trading, without the effect of price changes on shares already held." },
  { id: "net-flow", term: "Net flow, gross buys, gross sells", definition: "Gross buys add up positive flows, gross sells add up negative flows, net flow is buys minus sells." },
  { id: "crowding", term: "Crowding / overlap", definition: "How many of the funds you follow hold or changed the same stock." },
  { id: "new", term: "New position", definition: "The fund reported shares this quarter and none for this CUSIP last quarter." },
  { id: "exited", term: "Exited", definition: "The fund reported shares last quarter and none for this CUSIP this quarter." },
  { id: "added", term: "Added", definition: "The fund reported more shares than last quarter in a position it still holds." },
  { id: "trimmed", term: "Trimmed", definition: "The fund reported fewer shares than last quarter and still holds some." },
  { id: "sic", term: "SIC sector", definition: "Sectors come from the issuer's SEC industry code (SIC), not from GICS." },
  { id: "concentration", term: "Concentration (Top 5, Top 10, HHI)", definition: "The share of the book in the largest positions. HHI adds up the squares of every weight: higher means more concentrated." },
  { id: "turnover", term: "Turnover (one-way)", definition: TURNOVER_DEFINITION },
];

export const glossaryById = Object.fromEntries(GLOSSARY.map((g) => [g.id, g]));
