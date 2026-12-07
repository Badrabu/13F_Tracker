// Shared chart system: one frame (title, unit, legend, states, table fallback) and four chart types.
// Diverging bars and the heat grid are HTML so labels wrap instead of clipping and every row is keyboard-reachable.
// Line and column series use Recharts (already a dependency). Colors are CSS tokens; values always carry a sign.
// Charts only take precomputed aggregates from the APIs, never a raw share book.
import { useEffect, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  TONE_VAR, barShare, chartCsv, divergingOrder, heatLevel, signedUsd, toneOf, toneWord,
  type ChartTable, type DivergingDatum, type HeatCell, type Series, type SeriesRow,
} from "@shared/charts";

function downloadText(text: string, name: string) {
  const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

export function useReducedMotion(): boolean {
  const query = "(prefers-reduced-motion: reduce)";
  const [reduced, setReduced] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}

export function DataTable({ table, testId }: { table: ChartTable; testId?: string }) {
  return (
    <div className="chart-table-scroll">
      <table className="chart-data" data-testid={testId}>
        <caption className="sr-only">{table.caption}</caption>
        <thead><tr>{table.columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>
          {table.rows.map((r, i) => (
            <tr key={i}>{r.map((cell, j) => (j === 0 ? <th key={j} scope="row">{cell}</th> : <td key={j}>{cell}</td>))}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export type ChartState = "ready" | "loading" | "empty" | "not-compared";
/** Title, unit, legend, the chart, and the same numbers as a table. Empty, loading and not-compared are first-class. */
export function ChartFrame({ title, unit, legend, note, table, state = "ready", stateText, children, testId, headingLevel = 3 }: {
  title: string; unit: string; legend?: ReactNode; note?: ReactNode; table?: ChartTable; state?: ChartState; stateText?: string;
  children?: ReactNode; testId?: string; headingLevel?: 2 | 3;
}) {
  const H = headingLevel === 2 ? "h2" : "h3";
  return (
    <figure className="chart" data-testid={testId} data-state={state}>
      <div className="chart-head">
        <H className="chart-title">{title}</H>
        <span className="chart-unit">{unit}</span>
      </div>
      {state === "ready" && legend}
      {state === "loading" ? (
        <div className="chart-state" role="status" aria-live="polite"><span className="sr-only">Loading {title}</span><div className="skeleton-line" /><div className="skeleton-line" /></div>
      ) : state !== "ready" ? (
        <p className="chart-state" data-testid={testId ? `${testId}-${state}` : undefined}>{stateText || (state === "empty" ? "Nothing to chart for this view." : "This quarter isn't compared for this view.")}</p>
      ) : (
        children
      )}
      {state === "ready" && table && table.rows.length > 0 && (
        <details className="chart-table">
          <summary>Show the numbers as a table</summary>
          <DataTable table={table} testId={testId ? `${testId}-table` : undefined} />
        </details>
      )}
      {state === "ready" && table && table.rows.length > 0 && (
        <button type="button" className="link-button" onClick={() => downloadText(chartCsv(table), "filing-watch-chart.csv")}>Download CSV</button>
      )}
      {note && <figcaption className="chart-note">{note}</figcaption>}
    </figure>
  );
}

export function FlowLegend() {
  return (
    <ul className="chart-legend" aria-label="Legend">
      <li><span className="swatch pos" aria-hidden="true" />▲ Net buying (+)</li>
      <li><span className="swatch neg" aria-hidden="true" />▼ Net selling (−)</li>
    </ul>
  );
}
const arrow = (n: number) => (n > 0 ? "▲" : n < 0 ? "▼" : "•");

/** Signed horizontal bars around a zero axis. Rows are buttons when onSelect is given. */
export function DivergingBars({ data, onSelect, selected, testId, format = signedUsd }: {
  data: DivergingDatum[]; onSelect?: (key: string) => void; selected?: string; testId?: string; format?: (n: number) => string;
}) {
  const rows = divergingOrder(data);
  return (
    <ol className="dbars" data-testid={testId}>
      {rows.map((d) => {
        const tone = toneOf(d.value), w = barShare(d.value, rows) / 2;
        const label = `${d.label}: ${format(d.value)}, ${toneWord(d.value)}${d.sub ? `. ${d.sub}` : ""}${d.context ? `. ${d.context}` : ""}`;
        const body = (
          <>
            <span className="dbar-label">{d.label}{d.sub && <small>{d.sub}</small>}</span>
            <span className="dbar-track" aria-hidden="true">
              <span className="dbar-axis" />
              {w > 0 && <span className={`dbar-fill ${tone}`} style={tone === "pos" ? { left: "50%", width: `${w}%` } : { right: "50%", width: `${w}%` }} />}
            </span>
            <span className={`dbar-value ${tone}`}>{arrow(d.value)} {format(d.value)}</span>
            {d.context && <span className="chart-tip" role="tooltip">{d.context}</span>}
          </>
        );
        return (
          <li key={d.key} data-testid={testId ? `${testId}-${d.key}` : undefined} data-value={d.value}>
            {onSelect ? (
              <button type="button" className={`dbar${selected === d.key ? " selected" : ""}`} aria-pressed={selected === d.key} aria-label={label} onClick={() => onSelect(d.key)}>{body}</button>
            ) : (
              <div className="dbar" tabIndex={0} aria-label={label}>{body}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function SeriesTooltip({ active, payload, label, format, context }: { active?: boolean; payload?: { name: string; value: number; color: string; payload: SeriesRow }[]; label?: string; format: (n: number) => string; context?: string }) {
  if (!active || !payload?.length) return null;
  const ctx = payload[0]?.payload.context || context;
  return (
    <div className="chart-tooltip">
      <strong>{label}</strong>
      {payload.map((p) => <span key={p.name}>{p.name}: {format(p.value)}</span>)}
      {ctx && <small>{ctx}</small>}
    </div>
  );
}
const SERIES_COLORS = ["var(--flow-pos)", "var(--warn)", "var(--flow-neg)", "var(--text-soft)", "var(--green)", "var(--bar)"];
const DASHES = ["", "6 3", "2 3", "8 3 2 3", "", "4 4"];
const colorFor = (s: Series, i: number) => (s.tone ? TONE_VAR[s.tone] : SERIES_COLORS[i % SERIES_COLORS.length]);
const axis = { stroke: "var(--line)", tick: { fill: "var(--text-muted)", fontSize: 12 } };

/** Grouped columns by category (for example, gross buys and gross sells per quarter). */
export function ColumnSeries({ rows, series, format, axisFormat, height = 220, context, testId }: {
  rows: SeriesRow[]; series: Series[]; format: (n: number) => string; axisFormat?: (n: number) => string; height?: number; context?: string; testId?: string;
}) {
  const reduced = useReducedMotion();
  const pattern = `sell-hatch-${testId || "chart"}`;
  return (
    <div className="chart-canvas" style={{ height }} data-testid={testId} role="img" aria-label={context || "Column chart. The table under the chart has the same numbers."}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <pattern id={pattern} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
              <rect width="6" height="6" fill="var(--flow-neg)" />
              <line x1="0" y1="0" x2="0" y2="6" stroke="var(--surface)" strokeWidth="2" />
            </pattern>
          </defs>
          <CartesianGrid stroke="var(--line-soft)" vertical={false} />
          <XAxis dataKey="label" {...axis} />
          <YAxis {...axis} width={64} tickFormatter={(v: number) => (axisFormat || format)(v)} />
          <Tooltip cursor={{ fill: "var(--surface-2)" }} content={<SeriesTooltip format={format} context={context} />} />
          {series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.tone === "neg" ? `url(#${pattern})` : colorFor(s, i)} isAnimationActive={!reduced} radius={[3, 3, 0, 0]} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** One line per series across categories (for example, reported shares per fund by quarter). */
export function LineSeries({ rows, series, format, height = 220, context, testId }: { rows: SeriesRow[]; series: Series[]; format: (n: number) => string; height?: number; context?: string; testId?: string }) {
  const reduced = useReducedMotion();
  return (
    <>
      <ul className="chart-legend" aria-hidden="true">
        {series.map((s, i) => (
          <li key={s.key}>
            <svg width="22" height="8" aria-hidden="true"><line x1="1" y1="4" x2="21" y2="4" stroke={colorFor(s, i)} strokeWidth="2.5" strokeDasharray={DASHES[i % DASHES.length]} /></svg>
            {s.name}
          </li>
        ))}
      </ul>
      <div className="chart-canvas" style={{ height }} data-testid={testId} aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--line-soft)" vertical={false} />
            <XAxis dataKey="label" {...axis} />
            <YAxis {...axis} width={64} tickFormatter={(v: number) => format(v)} />
            <Tooltip content={<SeriesTooltip format={format} context={context} />} />
            {series.map((s, i) => (
              <Line key={s.key} dataKey={s.key} name={s.name} type="linear" stroke={colorFor(s, i)} strokeWidth={2.25} strokeDasharray={DASHES[i % DASHES.length]}
                dot={{ r: 3.5, fill: "var(--surface)", strokeWidth: 2 }} isAnimationActive={!reduced} connectNulls={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

/** Sector x quarter grid of signed values. Becomes a stacked list on phones. */
export function HeatGrid({ rows, cols, cells, onSelect, testId }: {
  rows: { key: string; label: string }[]; cols: { key: string; label: string; context?: string }[]; cells: HeatCell[]; onSelect?: (row: string) => void; testId?: string;
}) {
  const at = new Map(cells.map((c) => [`${c.row}|${c.col}`, c.value]));
  const max = Math.max(0, ...cells.map((c) => Math.abs(c.value)));
  return (
    <div className="heat-grid" style={{ ["--heat-cols" as string]: cols.length }} data-testid={testId} role="presentation">
      <span className="heat-corner" aria-hidden="true" />
      {cols.map((c) => <span key={c.key} className="heat-col" aria-hidden="true">{c.label}</span>)}
      {rows.map((r) => (
        <div key={r.key} className="heat-line">
          {onSelect ? <button type="button" className="heat-label link-button" onClick={() => onSelect(r.key)}>{r.label}</button> : <span className="heat-label">{r.label}</span>}
          {cols.map((c) => {
            const v = at.get(`${r.key}|${c.key}`);
            const lvl = v === undefined ? 0 : heatLevel(v, max);
            return (
              <span key={c.key} className={`heat-cell ${v === undefined ? "none" : toneOf(v)} l${lvl}`} tabIndex={0}
                aria-label={`${r.label}, ${c.label}: ${v === undefined ? "not compared" : `${signedUsd(v)}, ${toneWord(v)}`}`}>
                <small className="heat-cell-col" aria-hidden="true">{c.label}</small>
                <span aria-hidden="true">{v === undefined ? "—" : `${arrow(v)} ${signedUsd(v)}`}</span>
                {c.context && <span className="chart-tip" role="tooltip">{c.context}</span>}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}
