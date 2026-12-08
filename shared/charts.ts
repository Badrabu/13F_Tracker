// Shared chart rules (Sector map, Name Check, Dossier). Pure helpers: formatting, tones and the table fallback each
// chart renders, built from the same rows as the chart so the two can't disagree.
// Colors are CSS tokens only: --flow-pos (blue, net buying) and --flow-neg (orange, net selling), never red vs green
// alone, and every value also carries a sign and an arrow word.

export type Tone = "pos" | "neg" | "zero";
export const toneOf = (n: number): Tone => (n > 0 ? "pos" : n < 0 ? "neg" : "zero");
export const TONE_VAR: Record<Tone, string> = { pos: "var(--viz-buy-1)", neg: "var(--viz-sell-1)", zero: "var(--text-muted)" };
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
export const formatPct1 = pct1;
export const formatUsd = usd;
export const formatShares = (n: number) => {
  const a = Math.abs(n);
  const body = a >= 1e9 ? `${(a / 1e9).toFixed(1)}B` : a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `${(a / 1e3).toFixed(1)}K` : `${Math.round(a)}`;
  return n < 0 ? `${MINUS}${body}` : body;
};
/** Y-axis ticks: $0, $0.5B, $1.2B. Smaller amounts stay in the compact usd form. */
export function axisUsd(n: number): string {
  if (!n) return "$0";
  const sign = n < 0 ? MINUS : "";
  const a = Math.abs(n);
  if (a >= 1e8) {
    const b = a / 1e9;
    return `${sign}$${b.toFixed(b >= 10 ? 0 : 1)}B`;
  }
  return sign + usd(a);
}
const PERIOD_RE = /^\d{4}-\d{2}/;
/** "Q3 2026". Empty string for a missing or malformed period, never "Q0 undefined". */
export const quarterLabel = (p?: string | null) => {
  const month = p && PERIOD_RE.test(p) ? Number(p.slice(5, 7)) : 0;
  return month >= 1 && month <= 12 ? `Q${Math.ceil(month / 3)} ${p!.slice(0, 4)}` : "";
};
/** "Q2 2026 → Q3 2026", or just the one quarter that exists. */
export const quarterArrow = (prev?: string | null, cur?: string | null) => {
  const a = quarterLabel(prev), b = quarterLabel(cur);
  return a && b ? `${a} → ${b}` : b || a;
};
export const shortQuarter = (p: string) => `Q${Math.ceil(Number(p.slice(5, 7)) / 3)} ${p.slice(2, 4)}`;
export const pairLabel = (period: string, previous?: string) => (previous ? `${quarterLabel(period)} vs ${quarterLabel(previous)}` : quarterLabel(period));

export type MoneyTriplet = { buys: string; sells: string; net: string; footnote: boolean };
/**
 * Format gross buys and gross sells from unrounded dollars. Net is the unrounded difference.
 * A footnote is set when the one-decimal figures do not subtract (a reader would see a mismatch).
 */
export function formatMoneyTriplet(buys: number, sells: number): MoneyTriplet {
  const net = buys - sells;
  const scale = Math.max(Math.abs(buys), Math.abs(sells), Math.abs(net)) >= 1e9 ? 1e9 : Math.max(Math.abs(buys), Math.abs(sells), Math.abs(net)) >= 1e6 ? 1e6 : 1;
  const unit = scale === 1e9 ? "B" : scale === 1e6 ? "M" : "";
  const round1 = (n: number) => Math.round((n / scale) * 10) / 10;
  const rb = round1(buys), rs = round1(sells), rn = round1(net);
  const footnote = unit ? Math.abs(rb - rs - rn) > 0.05 : false;
  const fmt = (n: number, signed: boolean) => {
    if (!unit) return signed ? signedUsd(n) : usd(Math.abs(n));
    const v = Math.abs(round1(n)).toFixed(1);
    const body = `$${v}${unit}`;
    if (!signed) return n < 0 ? `${MINUS}${body}` : body;
    if (n > 0) return `+${body}`;
    if (n < 0) return `${MINUS}${body}`;
    return `$0.0${unit}`;
  };
  return { buys: fmt(buys, false), sells: fmt(sells, false), net: fmt(net, true), footnote };
}

/** Map non-finite numbers to null so a chart draws a gap instead of NaN. */
export const finiteOrNull = (n: number | null | undefined): number | null => (n == null || !Number.isFinite(n) ? null : n);

export type FlowPair = { period: string; previousPeriod?: string; buys: number; sells: number; flow?: number };
/** Buys-vs-sells rows, oldest period on the left. */
export function buysSellsSeries(pairs: FlowPair[]): { label: string; period: string; previous?: string; buys: number; sells: number; net: number; context: string }[] {
  return [...pairs]
    .filter((p) => p.period)
    .sort((a, b) => a.period.localeCompare(b.period))
    .map((p) => {
      const buys = finiteOrNull(p.buys) ?? 0;
      const sells = finiteOrNull(p.sells) ?? 0;
      const net = finiteOrNull(p.flow) ?? buys - sells;
      const label = p.previousPeriod ? pairLabel(p.period, p.previousPeriod) : quarterLabel(p.period);
      return {
        label, period: p.period, previous: p.previousPeriod, buys, sells, net,
        context: `${label} · Estimated buys ${usd(buys)} · Estimated sells ${usd(sells)} · Net ${signedUsd(net)}`,
      };
    });
}

export type WaterfallStep = { key: string; label: string; value: number; kind: "total" | "up" | "down" | "bridge" };
/** End equals start plus every step, including the price-movement remainder. */
export function waterfallSeries(start: number, end: number, steps: { key: string; label: string; value: number }[]): { steps: WaterfallStep[]; endMatches: boolean } {
  const shown = steps.reduce((n, s) => n + (Number.isFinite(s.value) ? s.value : 0), 0);
  const remainder = end - start - shown;
  const all: WaterfallStep[] = [
    { key: "start", label: "Prior share book", value: start, kind: "total" },
    ...steps.map((s) => ({ ...s, value: Number.isFinite(s.value) ? s.value : 0, kind: (s.value >= 0 ? "up" : "down") as "up" | "down" })),
    { key: "remainder", label: "Price movement and others", value: remainder, kind: "bridge" },
    { key: "end", label: "Current share book", value: end, kind: "total" },
  ];
  const sum = start + shown + remainder;
  return { steps: all, endMatches: Math.abs(sum - end) < 1 };
}

export function chartCsv(table: ChartTable): string {
  const esc = (c: string) => /[",\n]/.test(c) ? `"${c.replaceAll('"', '""')}"` : c;
  const lines = [table.columns, ...table.rows].map((r) => r.map((c) => esc(String(c))).join(","));
  return `\uFEFF${lines.join("\n")}\n`;
}

/** Stable color from the Okabe-Ito set so a sector or fund keeps its color. */
export const CATEGORY_COLORS = ["#0072B2", "#E69F00", "#009E73", "#D55E00", "#56B4E9", "#CC79A7", "#F0E442", "#999999"] as const;
export function categoryColor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return CATEGORY_COLORS[h % CATEGORY_COLORS.length]!;
}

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
/** Round axis ticks that include zero when the range crosses it. */
export function niceTicks(min: number, max: number, count = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || count < 2) return [0];
  if (min === max) return [min];
  const span = max - min;
  const rough = span / (count - 1);
  const pow = 10 ** Math.floor(Math.log10(Math.abs(rough) || 1));
  const err = rough / pow;
  const nice = err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1;
  const step = nice * pow;
  const start = Math.ceil((min - step * 1e-9) / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 1e-6; v += step) ticks.push(Math.abs(v) < step * 1e-6 ? 0 : v);
  if (min < 0 && max > 0 && !ticks.includes(0)) ticks.push(0);
  return [...new Set(ticks)].sort((a, b) => a - b);
}

export function heatTable(caption: string, rows: { key: string; label: string }[], cols: { key: string; label: string }[], cells: HeatCell[]): ChartTable {
  const at = new Map(cells.map((c) => [`${c.row}|${c.col}`, c.value]));
  return { caption, columns: ["Sector", ...cols.map((c) => c.label)], rows: rows.map((r) => [r.label, ...cols.map((c) => (at.has(`${r.key}|${c.key}`) ? signedUsd(at.get(`${r.key}|${c.key}`)!) : "—"))]) };
}
