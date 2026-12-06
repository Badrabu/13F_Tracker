// Shared chart system (T6): tokens only, colorblind-safe flow pair with AA contrast in Ledger Light and the dark desk,
// signed values, and table fallbacks that hold exactly the chart's numbers.
// Usage: npx tsx script/verify-charts.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { axisUsd, buysSellsSeries, chartCsv, divergingOrder, divergingTable, finiteOrNull, heatLevel, heatTable, niceTicks, seriesTable, signedUsd, toneOf, toneWord, usd, waterfallSeries, type DivergingDatum } from "@shared/charts";

(globalThis as { React?: typeof React }).React = React;
const { DataTable, ChartFrame, DivergingBars, HeatGrid } = await import("../client/src/components/charts/index");

// Tokens: both themes define the flow pair; the chart block and components use var() colors only.
const css = fs.readFileSync("client/src/index.css", "utf8");
const tokens = fs.readFileSync("client/src/styles/tokens.css", "utf8");
const block = (re: RegExp) => {
  const tok: Record<string, string> = {};
  for (const [, k, v] of tokens.match(re)![0].matchAll(/--([a-z0-9-]+):(#[0-9a-fA-F]{6})/g)) tok[k] = v;
  return tok;
};
const themes = { light: block(/:root\[data-theme="light"\]\{[\s\S]*?\n\}/), dark: block(/:root,:root\[data-theme="dark"\]\{[\s\S]*?\n\}/) };
const chartCss = css.slice(css.indexOf("/* v1.18 shared charts"));
assert.ok(chartCss.length > 100, "chart styles present");
assert.deepEqual(chartCss.match(/#[0-9a-fA-F]{3,8}\b/g) || [], [], "chart CSS uses tokens, not hex");
assert.ok(!/\b(red|green)\b/.test(chartCss.replace(/--green|var\(--red\)/g, "")), "no named red/green colors");
const component = fs.readFileSync("client/src/components/charts/index.tsx", "utf8");
assert.deepEqual(component.match(/#[0-9a-fA-F]{3,8}\b/g) || [], [], "chart components use tokens, not hex");
assert.ok(!/from "(chart\.js|d3|victory|nivo|@visx)/.test(component), "Recharts is the only chart library");

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (h: string) => { const c = rgb(h).map((x) => x / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!; };
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
const mix = (a: string, b: string, p: number) => "#" + rgb(a).map((x, i) => Math.round(x * p + rgb(b)[i]! * (1 - p)).toString(16).padStart(2, "0")).join("");
const hue = (h: string) => {
  const [r, g, b] = rgb(h).map((x) => x / 255) as [number, number, number];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (!d) return 0;
  const raw = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (raw * 60 + 360) % 360;
};
const lines: string[] = [];
for (const [name, t] of Object.entries(themes)) {
  for (const k of ["flow-pos", "flow-neg", "flow-pos-bg", "flow-neg-bg"]) assert.ok(t[k], `${name} --${k}`);
  // Values and arrows are drawn in the flow colors: text contrast on every panel.
  for (const f of ["flow-pos", "flow-neg"]) for (const b of ["surface", "bg", "surface-2"]) {
    const r = ratio(t[f]!, t[b]!); lines.push(`${name} ${f}/${b} ${r.toFixed(2)}`); assert.ok(r >= 4.5, `${name} ${f} on ${b}: ${r.toFixed(2)}`);
  }
  assert.ok(ratio(t["flow-pos"]!, t["flow-pos-bg"]!) >= 4.5 && ratio(t["flow-neg"]!, t["flow-neg-bg"]!) >= 4.5, `${name} flow text on its tint`);
  // Heat cells: ink on every tint level.
  for (const f of ["flow-pos", "flow-neg"]) for (const p of [0.14, 0.22, 0.3, 0.38]) {
    const r = ratio(t.ink!, mix(t[f]!, t.surface!, p)); assert.ok(r >= 4.5, `${name} ink on ${f} ${p}: ${r.toFixed(2)}`);
  }
  // Colorblind-safe pair: blue vs orange hues, not red vs green.
  const hp = hue(t["flow-pos"]!), hn = hue(t["flow-neg"]!);
  assert.ok(hp >= 200 && hp <= 240, `${name} positive is blue (${hp.toFixed(0)})`);
  assert.ok(hn >= 15 && hn <= 45, `${name} negative is orange (${hn.toFixed(0)})`);
  // The bars themselves are non-text: 3:1 against the panel.
  for (const f of ["flow-pos", "flow-neg"]) assert.ok(ratio(t[f]!, t.surface!) >= 3);
}
assert.equal(themes.dark.bg, "#0A0C11"); assert.equal(themes.dark.surface, "#11141B");

// Formatting: always signed, never color alone.
assert.equal(signedUsd(1_234_000_000), "+$1.2B");
assert.equal(signedUsd(-340_000_000), "\u2212$340M");
assert.equal(signedUsd(0), "$0");
assert.equal(usd(-5_400), "\u2212$5K");
assert.deepEqual([toneOf(3), toneOf(-3), toneOf(0)], ["pos", "neg", "zero"]);
assert.deepEqual([toneWord(1), toneWord(-1), toneWord(0)], ["net buying", "net selling", "no net flow"]);
assert.deepEqual([heatLevel(0, 10), heatLevel(1, 10), heatLevel(-10, 10), heatLevel(5, 0)], [0, 1, 4, 0]);

// Table fallback equals the chart series.
const data: DivergingDatum[] = [
  { key: "technology", label: "Technology", value: 2_500_000_000, sub: "5 funds buying, 2 selling", context: "Q3 2026 vs Q2 2026" },
  { key: "energy", label: "Energy", value: -900_000_000, context: "Q3 2026 vs Q2 2026" },
  { key: "unclassified", label: "Unclassified", value: 120_000_000 },
  { key: "utilities", label: "Utilities", value: 0 },
];
const table = divergingTable("Sector flow", "Estimated flow", data);
const order = divergingOrder(data);
assert.deepEqual(order.map((d) => d.key), ["technology", "energy", "unclassified", "utilities"]);
assert.deepEqual(table.rows.map((r) => r[0]), order.map((d) => d.label));
assert.deepEqual(table.rows.map((r) => r[1]), order.map((d) => signedUsd(d.value)));
const bars = renderToStaticMarkup(React.createElement(DivergingBars, { data, testId: "bars" }));
const barValues = [...bars.matchAll(/data-value="(-?[\d.e+]+)"/g)].map((m) => Number(m[1]));
assert.deepEqual(barValues, order.map((d) => d.value), "bars render in table order with the same values");
for (const d of order) assert.ok(bars.includes(signedUsd(d.value)), `${d.label} value shown with sign`);
assert.ok(bars.includes("▲") && bars.includes("▼"), "direction arrows, not color alone");
assert.ok(bars.includes('role="tooltip"') && bars.includes("Q3 2026 vs Q2 2026"), "tooltip carries the quarter pair");
assert.ok(bars.includes('tabindex="0"'), "non-interactive bars are still focusable");
const html = renderToStaticMarkup(React.createElement(DataTable, { table }));
const cells = [...html.matchAll(/<t[hd][^>]*>([^<]*)<\/t[hd]>/g)].map((m) => m[1]);
assert.deepEqual(cells.slice(0, table.columns.length), table.columns);
assert.deepEqual(cells.slice(table.columns.length), table.rows.flat().map((c) => c.replace(/&/g, "&amp;")));
const series = seriesTable("Buys and sells", "Quarter", [{ key: "buys", name: "Gross buys", tone: "pos" }, { key: "sells", name: "Gross sells", tone: "neg" }],
  [{ label: "Q3 2026", buys: 10, sells: -4 }, { label: "Q2 2026", buys: 2 }], (n) => String(n));
assert.deepEqual(series.rows, [["Q3 2026", "10", "-4"], ["Q2 2026", "2", "—"]]);
const heat = heatTable("Heat", [{ key: "t", label: "Technology" }], [{ key: "q3", label: "Q3" }, { key: "q2", label: "Q2" }], [{ row: "t", col: "q3", value: 5_000_000 }]);
assert.deepEqual(heat.rows, [["Technology", "+$5.0M", "—"]]);
const grid = renderToStaticMarkup(React.createElement(HeatGrid, { rows: [{ key: "t", label: "Technology" }], cols: [{ key: "q3", label: "Q3" }, { key: "q2", label: "Q2" }], cells: [{ row: "t", col: "q3", value: 5_000_000 }] }));
assert.ok(grid.includes("Technology, Q3: +$5.0M, net buying") && grid.includes("Technology, Q2: not compared"));

// States are first-class and the frame always names its unit.
const frame = (state: "ready" | "loading" | "empty" | "not-compared") => renderToStaticMarkup(React.createElement(ChartFrame, { title: "Sector map", unit: "Estimated trading flow, USD", table, state, testId: "f" }, React.createElement("p", null, "chart")));
assert.ok(frame("ready").includes("Estimated trading flow, USD") && frame("ready").includes("Show the numbers as a table"));
assert.ok(frame("loading").includes('role="status"') && !frame("loading").includes("chart</p>"));
assert.ok(frame("empty").includes('data-testid="f-empty"'));
assert.ok(frame("not-compared").includes('data-testid="f-not-compared"'));
assert.ok(component.includes("isAnimationActive={!reduced}") && component.includes("prefers-reduced-motion"), "reduced motion turns off chart animation");
const ordered = buysSellsSeries([
  { period: "2026-09-30", previousPeriod: "2026-06-30", buys: 2.5e9, sells: 2.3e9 },
  { period: "2026-06-30", previousPeriod: "2026-03-31", buys: 1e9, sells: 1e9 },
]);
assert.deepEqual(ordered.map((r) => r.period), ["2026-06-30", "2026-09-30"]);
assert.ok(ordered[1]!.context.includes("Estimated buys") && ordered[1]!.context.includes("Estimated sells"));
assert.equal(axisUsd(0), "$0");
assert.equal(axisUsd(0.5e9), "$0.5B");
assert.equal(finiteOrNull(Number.NaN), null);
assert.equal(finiteOrNull(Number.POSITIVE_INFINITY), null);
const fall = waterfallSeries(100, 130, [{ key: "add", label: "Adds", value: 40 }, { key: "cut", label: "Cuts", value: -20 }]);
assert.equal(fall.endMatches, true);
assert.equal(fall.steps.at(-1)!.value, 130);
assert.equal(100 + 40 - 20 + fall.steps.find((s) => s.key === "remainder")!.value, 130);
const csv = chartCsv(table);
assert.ok(csv.charCodeAt(0) === 0xfeff);
assert.ok(csv.includes("Technology"));
assert.equal(table.rows.length * table.columns.length > 0, true);

const ticks = niceTicks(-4e9, 4e9, 5);
assert.ok(ticks.includes(0), "a range across zero includes a zero tick");
assert.ok(ticks.every((t) => t >= -4e9 - 1 && t <= 4e9 + 1));
assert.deepEqual(niceTicks(2, 2, 4), [2]);
if (process.env.VERBOSE) console.log(lines.join("\n"));
console.log("verify-charts: PASS (tokens only, blue/orange flow pair AA in light and dark, heat tints, signed values and arrows, tooltips with quarter pair, table fallback = chart series, states, reduced motion)");
