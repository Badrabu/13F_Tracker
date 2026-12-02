// Shared chart rules (Sector map, Name Check, Dossier). Pure helpers: formatting, tones and the table fallback each
// chart renders, built from the same rows as the chart so the two can't disagree.
// Colors are CSS tokens only: --flow-pos (blue, net buying) and --flow-neg (orange, net selling), never red vs green
// alone, and every value also carries a sign and an arrow word.

export type Tone = "pos" | "neg" | "zero";
export const toneOf = (n: number): Tone => (n > 0 ? "pos" : n < 0 ? "neg" : "zero");
export const TONE_VAR: Record<Tone, string> = { pos: "var(--flow-pos)", neg: "var(--flow-neg)", zero: "var(--text-muted)" };
export const toneWord = (n: number) => (n > 0 ? "net buying" : n < 0 ? "net selling" : "no net flow");
const MINUS = "\u2212";

export function usd(n: number): string {
  const a = Math.abs(n);
  const s = a >= 1e9 ? `$${(a / 1e9).toFixed(a >= 1e11 ? 0 : 1)}B` : a >= 1e6 ? `$${(a / 1e6).toFixed(a >= 1e8 ? 0 : 1)}M` : a >= 1e3 ? `$${(a / 1e3).toFixed(0)}K` : `$${Math.round(a)}`;
  return n < 0 ? `${MINUS}${s}` : s;
}
/** "+$1.2B", "−$340M", "$0". */
export const signedUsd = (n: number) => (n > 0 ? `+${usd(n)}` : n < 0 ? usd(n) : "$0");
export const signedNum = (n: number) => `${n > 0 ? "+" : n < 0 ? MINUS : ""}${Math.abs(n).toLocaleString("en-US")}`;
export const pct1 = (n: number) => `${n.toFixed(1)}%`;
export const quarterLabel = (p: string) => `Q${Math.ceil(Number(p.slice(5, 7)) / 3)} ${p.slice(0, 4)}`;
export const pairLabel = (period: string, previous?: string) => (previous ? `${quarterLabel(period)} vs ${quarterLabel(previous)}` : quarterLabel(period));

export type DivergingDatum = { key: string; label: string; value: number; sub?: string; context?: string };
export type ChartTable = { caption: string; columns: string[]; rows: string[][] };
/** Diverging bars: largest absolute value first, then label. The bar list and its table use this order. */
export const divergingOrder = (data: DivergingDatum[]) => [...data].sort((a, b) => Math.abs(b.value) - Math.abs(a.value) || a.label.localeCompare(b.label));
export function divergingTable(caption: string, unit: string, data: DivergingDatum[]): ChartTable {
  return { caption, columns: ["Item", unit, "Direction", "Detail"], rows: divergingOrder(data).map((d) => [d.label, signedUsd(d.value), toneWord(d.value), d.sub || ""]) };
}
/** Bar width as a share of the largest absolute value, 0-100. */
export const barShare = (value: number, data: { value: number }[]) => {
  const max = Math.max(0, ...data.map((d) => Math.abs(d.value)));
  return max ? (Math.abs(value) / max) * 100 : 0;
};

export type Series = { key: string; name: string; tone?: Tone };
export type SeriesRow = { label: string; context?: string } & Record<string, number | string | undefined>;
export function seriesTable(caption: string, categoryName: string, series: Series[], rows: SeriesRow[], format: (n: number) => string): ChartTable {
  return {
    caption, columns: [categoryName, ...series.map((s) => s.name)],
    rows: rows.map((r) => [r.label, ...series.map((s) => (typeof r[s.key] === "number" ? format(r[s.key] as number) : "—"))]),
  };
}

export type HeatCell = { row: string; col: string; value: number };
/** Five intensity steps (0 = none) per sign, relative to the largest absolute cell. */
export const heatLevel = (value: number, max: number) => (!max || !value ? 0 : Math.min(4, Math.max(1, Math.ceil((Math.abs(value) / max) * 4))));
export function heatTable(caption: string, rows: { key: string; label: string }[], cols: { key: string; label: string }[], cells: HeatCell[]): ChartTable {
  const at = new Map(cells.map((c) => [`${c.row}|${c.col}`, c.value]));
  return { caption, columns: ["Sector", ...cols.map((c) => c.label)], rows: rows.map((r) => [r.label, ...cols.map((c) => (at.has(`${r.key}|${c.key}`) ? signedUsd(at.get(`${r.key}|${c.key}`)!) : "—"))]) };
}
