import { useId, useState } from "react";
import { signedUsd, usd } from "@shared/charts";
import { clip, quantile, ticksTo } from "./scale";
import { useWidth, VizTip, type Tip } from "./hooks";

export type FlowRow = {
  key: string; label: string; flow: number;
  opened: number; added: number; trimmed: number; exited: number;
  valueBefore?: number; fundsBuying?: number; fundsSelling?: number; previous?: number;
};

/** Defs shared by every viz chart (gradients live once per SVG, ids are scoped per chart). */
export function VizDefs({ id }: { id: string }) {
  const g = (name: string, a: string, b: string) => (
    <linearGradient id={`${id}-${name}`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" style={{ stopColor: a }} /><stop offset="1" style={{ stopColor: b }} />
    </linearGradient>
  );
  return (
    <defs>
      {g("b1", "var(--viz-buy-1)", "var(--viz-buy-1)")}
      {g("b2", "var(--viz-buy-2)", "var(--viz-buy-2)")}
      {g("s1", "var(--viz-sell-1)", "var(--viz-sell-1)")}
      {g("s2", "var(--viz-sell-2)", "var(--viz-sell-2)")}
    </defs>
  );
}

export function AnatomyLegend(_props: { pips?: boolean }) {
  return (
    <ul className="viz-legend" aria-label="How to read the bars">
      <li><i className="l-s1" />Exits</li><li><i className="l-s2" />Trimmed</li>
      <li><i className="l-b2" />Added</li><li><i className="l-b1" />New positions</li>
      <li><i className="l-net" />Net</li>
    </ul>
  );
}

/**
 * Sector flow, with the story inside each bar: what was sold (exits, trims) goes left of the axis,
 * what was bought (adds, new) goes right, and the white marker is the net. A sector with huge
 * churn and no net move reads as a long two-sided bar instead of vanishing.
 */
export function FlowAnatomy({ rows, fundCount = 0, mode = "usd", selected, onSelect, compact = false, testId }: {
  rows: FlowRow[]; fundCount?: number; mode?: "usd" | "rel"; selected?: string; onSelect?: (key: string) => void; compact?: boolean; testId?: string;
}) {
  const [ref, W0] = useWidth<HTMLDivElement>();
  const W = W0 || 720;
  const [hover, setHover] = useState<number | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const uid = `fa${useId().replace(/[^a-z0-9]/gi, "")}`;
  const rel = mode === "rel";
  const val = (r: FlowRow, v: number) => (rel ? (r.valueBefore ? (v / r.valueBefore) * 100 : 0) : v);
  const fmt = (v: number) => (rel ? (Math.abs(v) < 0.05 ? "0%" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(Math.abs(v) < 10 ? 1 : 0)}%`) : signedUsd(v));
  const fmtAxis = (v: number) => (rel ? `${v}%` : usd(v).replace(/\.0([A-Za-z])/, "$1"));

  const sorted = [...rows].sort((a, b) => Math.abs(val(b, b.flow)) - Math.abs(val(a, a.flow)));
  const ext = sorted.map((r) => ({
    L: [Math.abs(val(r, r.exited)), Math.abs(val(r, r.trimmed))] as const,
    R: [Math.max(0, val(r, r.opened)), Math.max(0, val(r, r.added))] as const,
  }));
  const sides = ext.flatMap((e) => [e.L[0] + e.L[1], e.R[0] + e.R[1]]);
  const peak = Math.max(1e-9, ...sides);
  // Percent view: a tiny sector can swing +900%. Cap the axis at the 85th percentile and mark overflow.
  const M = rel ? Math.max(quantile(sides, 0.85) * 1.15, 1e-9) : peak;

  const narrow = W < 560;
  const showPips = !compact && !narrow && W >= 780 && fundCount > 0 && fundCount <= 16;
  const pipN = Math.min(fundCount, 12), pipStep = 8;
  const PW = showPips ? 2 * (8 + pipN * pipStep) : 0;
  const LW = narrow ? 112 : compact ? 140 : 184, VW = narrow ? 70 : 88, gap = 14;
  const barX0 = LW + gap;
  const barX1 = W - VW - (showPips ? PW + gap : 0) - gap;
  const barW = Math.max(140, barX1 - barX0), half = barW / 2, axisX = barX0 + half, k = half / M;
  const RH = compact ? 36 : 42, BH = compact ? 16 : 20, top = 30, H = top + sorted.length * RH + 6;
  const ticks = ticksTo(M, Math.max(1, Math.min(3, Math.floor(half / 105))));
  const pipC = W - PW / 2;

  const seg = (x0: number, x1: number, y: number, cls: string, i: number, side: "L" | "R") => {
    const a = Math.min(x0, x1), w = Math.abs(x1 - x0);
    if (w < 0.6) return null;
    const inset = w > 4 ? 0.75 : 0;
    return <rect key={`${side}${cls}${i}`} className={cls} x={a + inset} y={y - BH / 2} width={Math.max(0.5, w - inset * 2)} height={BH} rx={3.5} />;
  };

  return (
    <div className="viz" ref={ref} data-testid={testId} onMouseLeave={() => { setHover(null); setTip(null); }}>
      {W0 > 0 && (<>
      <svg width={W} height={H} role="img" aria-label={`Sector flow chart for ${sorted.length} sectors. ${sorted.slice(0, 3).map((r) => `${r.label} net ${fmt(val(r, r.flow))}`).join("; ")}.`}>
        <VizDefs id={uid} />
        <style>{`.${uid} .seg-b1{fill:url(#${uid}-b1)}.${uid} .seg-b2{fill:url(#${uid}-b2)}.${uid} .seg-s1{fill:url(#${uid}-s1)}.${uid} .seg-s2{fill:url(#${uid}-s2)}`}</style>
        <g className={uid}>
          <rect x={barX0} y={top - 8} width={half} height={H - top + 2} fill="var(--viz-tint-sell)" rx={8} />
          <rect x={axisX} y={top - 8} width={half} height={H - top + 2} fill="var(--viz-tint-buy)" rx={8} />
          {ticks.flatMap((t) => [-1, 1].map((s) => (
            <g key={`${s}${t}`}>
              <line className="grid" x1={axisX + s * t * k} x2={axisX + s * t * k} y1={top - 6} y2={H} strokeDasharray="2 4" />
              <text className="t-tick" x={axisX + s * t * k} y={top - 14} textAnchor="middle">{s < 0 ? "−" : "+"}{fmtAxis(t)}</text>
            </g>
          )))}
          {sorted.map((r, i) => {
            const y = top + i * RH + RH / 2, e = ext[i]!;
            const net = val(r, r.flow), tone = rel && Math.abs(net) < 0.05 ? "flat" : net > 0 ? "buy" : net < 0 ? "sell" : "flat";
            const netX = axisX + Math.max(-half + 2, Math.min(half - 2, net * k));
            let cl = axisX, cr = axisX;
            const parts: React.ReactNode[] = [];
            const L: [number, string][] = [[e.L[0], "seg-s1"], [e.L[1], "seg-s2"]];
            const R: [number, string][] = [[e.R[0], "seg-b1"], [e.R[1], "seg-b2"]];
            L.forEach(([v, c], j) => { const nx = Math.max(barX0, cl - v * k); parts.push(seg(cl, nx, y, c, j, "L")); cl = nx; });
            R.forEach(([v, c], j) => { const nx = Math.min(barX1, cr + v * k); parts.push(seg(cr, nx, y, c, j, "R")); cr = nx; });
            const overL = e.L[0] + e.L[1] > M * 1.0001, overR = e.R[0] + e.R[1] > M * 1.0001;
            const buyers = r.fundsBuying ?? 0, sellers = r.fundsSelling ?? 0;
            return (
              <g key={r.key}>
                <rect className={`row-bg${selected === r.key ? " sel" : hover === i ? " on" : ""}`} x={0} y={y - RH / 2 + 1} width={W} height={RH - 2} rx={8} />
                <text className="t-label" x={6} y={y + 4.5}>{clip(r.label, Math.floor((LW - 6) / 6.5))}</text>
                <g className="viz-grow" style={{ transformOrigin: `${axisX}px 0px`, animationDelay: `${i * 32}ms` }}>{parts}</g>
                {overL && <text className="t-tick" x={barX0 - 2} y={y + 4} textAnchor="end">»</text>}
                {overR && <text className="t-tick" x={barX1 + 3} y={y + 4}>»</text>}
                <g className="viz-rise" style={{ animationDelay: `${300 + i * 32}ms` }}>
                  <line className="net-line" x1={netX} x2={netX} y1={y - BH / 2 - 4} y2={y + BH / 2 + 4} />
                  <circle className="net-mark" cx={netX} cy={y - BH / 2 - 5} r={3.6} />
                </g>
                <text className={`t-val ${tone}`} x={barX1 + gap + VW - (showPips ? 0 : 0)} y={y + 4.5} textAnchor="end">{tone === "buy" ? "▲" : tone === "sell" ? "▼" : ""} {fmt(net)}</text>
                {showPips && Array.from({ length: Math.min(sellers, pipN) }).map((_, p) => <circle key={`s${p}`} className="pip-s" cx={pipC - 8 - p * pipStep} cy={y} r={2.9} />)}
                {showPips && Array.from({ length: Math.min(buyers, pipN) }).map((_, p) => <circle key={`b${p}`} className="pip-b" cx={pipC + 8 + p * pipStep} cy={y} r={2.9} />)}
              </g>
            );
          })}
          <line className="axis" x1={axisX} x2={axisX} y1={top - 6} y2={H} />
          {showPips && (
            <g>
              <text className="t-tick" x={pipC - 6} y={top - 14} textAnchor="end">funds selling</text>
              <text className="t-tick" x={pipC + 6} y={top - 14} textAnchor="start">buying</text>
            </g>
          )}
        </g>
      </svg>
      {sorted.map((r, i) => {
        const y = top + i * RH, net = val(r, r.flow);
        const label = `${r.label}: net ${fmt(net)}. New ${fmt(val(r, r.opened))}, added ${fmt(val(r, r.added))}, trimmed ${fmt(val(r, r.trimmed))}, exits ${fmt(val(r, r.exited))}.${r.fundsBuying != null ? ` ${r.fundsBuying} funds buying, ${r.fundsSelling ?? 0} selling.` : ""}`;
        const show = () => {
          setHover(i);
          setTip({ x: axisX, y: y + 2, node: (
            <>
              <strong>{r.label}</strong>
              <dl>
                <dt>Net</dt><dd className={net >= 0 ? "buy" : "sell"}>{fmt(net)}</dd>
                <dt>New positions</dt><dd className="buy">{fmt(val(r, r.opened))}</dd>
                <dt>Added</dt><dd className="buy">{fmt(val(r, r.added))}</dd>
                <dt>Trimmed</dt><dd className="sell">{fmt(val(r, r.trimmed))}</dd>
                <dt>Full exits</dt><dd className="sell">{fmt(val(r, r.exited))}</dd>
              </dl>
              {r.fundsBuying != null && <small>{r.fundsBuying} funds buying · {r.fundsSelling ?? 0} selling{fundCount ? ` · ${Math.max(0, fundCount - r.fundsBuying - (r.fundsSelling ?? 0))} unchanged` : ""}</small>}
            </>
          ) });
        };
        const common = { className: "viz-hit", style: { top: y + 1, height: RH - 2 }, onMouseEnter: show, onMouseMove: show, onFocus: show, onBlur: () => { setHover(null); setTip(null); }, "aria-label": label };
        return onSelect
          ? <button key={r.key} type="button" aria-pressed={selected === r.key} onClick={() => onSelect(r.key)} data-testid={testId ? `${testId}-${r.key}` : undefined} {...common} />
          : <div key={r.key} tabIndex={0} role="group" {...common} />;
      })}
      <VizTip tip={tip} width={W} />
</>)}
    </div>
  );
}
