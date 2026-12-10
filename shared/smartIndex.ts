// Blend of 13F share books. Equal weight gives each fund the same vote.
// Book size weights a fund by the dollars it reported. Portfolio comparison
// stays on these weights; it does not call a market-data service.

export type BookLine = { cusip: string; name: string; value: number };
export type Book = { id: string; name: string; total: number; lines: BookLine[] };
export type BlendMode = "equal" | "book";
export type WeightRow = { cusip: string; name: string; weight: number; value: number };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function blend(books: Book[], mode: BlendMode): WeightRow[] {
  const names = new Map<string, string>();
  const weight = new Map<string, number>();
  const dollars = new Map<string, number>();
  const usable = books.filter((b) => b.total > 0 && b.lines.length > 0);
  if (!usable.length) return [];
  if (mode === "equal") {
    const share = 1 / usable.length;
    for (const book of usable) {
      for (const line of book.lines) {
        names.set(line.cusip, line.name);
        weight.set(line.cusip, (weight.get(line.cusip) || 0) + share * (line.value / book.total));
        dollars.set(line.cusip, (dollars.get(line.cusip) || 0) + line.value / usable.length);
      }
    }
  } else {
    const total = usable.reduce((sum, b) => sum + b.total, 0);
    for (const book of usable) {
      for (const line of book.lines) {
        names.set(line.cusip, line.name);
        weight.set(line.cusip, (weight.get(line.cusip) || 0) + line.value / total);
        dollars.set(line.cusip, (dollars.get(line.cusip) || 0) + line.value);
      }
    }
  }
  return [...weight.entries()]
    .map(([cusip, w]) => ({ cusip, name: names.get(cusip) || cusip, weight: w, value: dollars.get(cusip) || 0 }))
    .sort((a, b) => b.weight - a.weight || a.cusip.localeCompare(b.cusip));
}

export type PortfolioRow = { label: string; value: number };
export type ComparedName = { cusip: string; name: string; mine: number; other: number };
export type LikeFund = { id: string; name: string; score: number; overlap: number };
export type PortfolioComparison = {
  matched: number;
  unmatched: string[];
  overlap: number;
  tilts: ComparedName[];
  missing: ComparedName[];
  onlyYou: { label: string; weight: number }[];
  like: LikeFund[];
};

function weightsOf(lines: { key: string; value: number }[]): Map<string, number> {
  const total = lines.reduce((sum, line) => sum + line.value, 0);
  const map = new Map<string, number>();
  if (!total) return map;
  for (const line of lines) map.set(line.key, (map.get(line.key) || 0) + line.value / total);
  return map;
}

function cosine(a: Map<string, number>, b: Map<string, number>): number {
  const keys = new Set([...a.keys(), ...b.keys()]);
  let dot = 0, na = 0, nb = 0;
  for (const key of keys) {
    const x = a.get(key) || 0, y = b.get(key) || 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

function overlapOf(a: Map<string, number>, b: Map<string, number>): number {
  let sum = 0;
  for (const [key, weight] of a) sum += Math.min(weight, b.get(key) || 0);
  return sum;
}

/** Match a typed label to one CUSIP in the selected books. Ambiguous names stay unmatched. */
export function matchHolding(label: string, books: Book[]): { cusip: string; name: string } | undefined {
  const raw = label.trim();
  if (!raw) return undefined;
  const upper = raw.toUpperCase();
  const byCusip = new Map<string, string>();
  for (const book of books) for (const line of book.lines) byCusip.set(line.cusip.toUpperCase(), line.name);
  if (/^[A-Z0-9]{9}$/.test(upper) && byCusip.has(upper)) return { cusip: upper, name: byCusip.get(upper)! };
  const key = norm(raw);
  const hits = new Map<string, string>();
  for (const book of books) for (const line of book.lines) {
    if (norm(line.name) === key) hits.set(line.cusip, line.name);
  }
  if (hits.size === 1) {
    const [cusip, name] = [...hits.entries()][0];
    return { cusip, name };
  }
  return undefined;
}

export function comparePortfolio(rows: PortfolioRow[], books: Book[], mode: BlendMode): PortfolioComparison {
  const index = blend(books, mode);
  const indexWeight = new Map(index.map((row) => [row.cusip, row.weight]));
  const unmatched: string[] = [];
  const matched: { key: string; value: number }[] = [];
  const onlyNamed: { label: string; value: number }[] = [];
  for (const row of rows) {
    if (!(row.value > 0)) continue;
    const hit = matchHolding(row.label, books);
    if (!hit) {
      unmatched.push(row.label);
      onlyNamed.push(row);
      continue;
    }
    matched.push({ key: hit.cusip, value: row.value });
  }
  const entered = [...matched, ...onlyNamed.map((row) => ({ key: `you:${norm(row.label)}`, value: row.value }))];
  const mine = weightsOf(entered);
  const mineOnly = weightsOf(matched);
  const tilts: ComparedName[] = [];
  const missing: ComparedName[] = [];
  for (const row of index) {
    const mineW = mineOnly.get(row.cusip) || 0;
    if (mineW === 0) missing.push({ cusip: row.cusip, name: row.name, mine: 0, other: row.weight });
    else tilts.push({ cusip: row.cusip, name: row.name, mine: mineW, other: row.weight });
  }
  tilts.sort((a, b) => Math.abs(b.other - b.mine) - Math.abs(a.other - a.mine));
  missing.sort((a, b) => b.other - a.other);
  const enteredTotal = entered.reduce((sum, row) => sum + row.value, 0);
  const onlyYou = onlyNamed.map((row) => ({ label: row.label, weight: enteredTotal ? row.value / enteredTotal : 0 }));
  const like: LikeFund[] = books.filter((b) => b.total > 0).map((book) => {
    const fund = weightsOf(book.lines.map((line) => ({ key: line.cusip, value: line.value })));
    return { id: book.id, name: book.name, score: cosine(mineOnly, fund), overlap: overlapOf(mineOnly, fund) };
  }).sort((a, b) => b.score - a.score || b.overlap - a.overlap || a.name.localeCompare(b.name));
  return {
    matched: new Set(matched.map((row) => row.key)).size,
    unmatched,
    overlap: overlapOf(mineOnly, indexWeight),
    tilts: tilts.slice(0, 8),
    missing: missing.slice(0, 8),
    onlyYou,
    like: like.slice(0, 5),
  };
}

/** Search stocks by ticker, company name or CUSIP. Exact ticker first, then ticker prefix, name prefix, name contains. */
export function searchIssuers(issuers: Record<string, string>, tickers: Record<string, string>, query: string, limit = 8): { cusip: string; name: string; ticker?: string }[] {
  const t = query.trim().toLowerCase();
  if (t.length < 2) return [];
  const scored: { cusip: string; name: string; ticker?: string; score: number }[] = [];
  for (const [cusip, name] of Object.entries(issuers)) {
    const tk = tickers[cusip];
    const n = name.toLowerCase(), k = (tk || "").toLowerCase();
    const score = k && k === t ? 0 : k && k.startsWith(t) ? 1 : n.startsWith(t) ? 2 : n.includes(t) ? 3 : cusip.toLowerCase().startsWith(t) ? 4 : -1;
    if (score >= 0) scored.push({ cusip, name, ticker: tk || undefined, score });
  }
  return scored.sort((a, b) => a.score - b.score || a.name.localeCompare(b.name)).slice(0, limit).map(({ score, ...r }) => r);
}

export function asBooks(funds: { id: string; name: string; total: number; lines: { c: string; n: string; v: number }[] }[]): Book[] {
  return funds.map((fund) => ({
    id: fund.id,
    name: fund.name,
    total: fund.total,
    lines: fund.lines.map((line) => ({ cusip: line.c, name: line.n, value: line.v })),
  }));
}
