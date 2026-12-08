import { useState } from "react";
import { signedUsd } from "@shared/charts";
import { clip, symlog } from "./scale";
import { useWidth, VizTip, type Tip } from "./hooks";

export function TrailsLegend() {
  return (
    <ul className="viz-legend" aria-label="How to read the trails">
      <li><i className="l-b1" />Net buying</li><li><i className="l-s1" />Net selling</li>
      <li>● this quarter</li><li>○ earlier quarter</li><li>→ momentum</li><li>↻ reversed direction</li>
    </ul>
  );
}

export type TrailCol = { key: string; label: string; context?: string };
export type TrailCell = { row: string; col: string; value: number };

/**
 * Net flow per sector across the quarters on file, oldest to newest. Bars share one square-root
 * scale (so small sectors stay visible without lying about order). A hollow marker flags a sector
 * that reversed direction in the latest quarter.
 */
export function QuarterTrails({ rows, cols, cells, onSelect, testId }: {
  rows: { key: string; label: string }[]; cols: TrailCol[]; cells: TrailCell[]; onSelect?: (key: string) => void; testId?: string;
}) {
  const [ref, W0] = useWidth<HTMLDivElement>();
  const W = W0 || 760;
  const [tip, setTip] = useState<Tip | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const get = new Map(cells.map((c) => [`${c.row}|${c.col}`, c.value]));
  const last = cols[cols.length - 1]?.key, prev = cols[cols.length - 2]?.key;
  const ordered = [...rows].sort((a, b) => Math.abs(get.get(`${b.key}|${last}`) || 0) - Math.abs(get.get(`${a.key}|${last}`) || 0));
  const peak = Math.max(1, ...cells.map((c) => Math.abs(c.value)));
  const narrow = W < 560, LW = narrow ? 104 : 168, VW = narrow ? 76 : 96, top = 34, RH = 44, ph = 15;
  const momentum = cols.length <= 3;
  const mc = Math.max(1, peak / 80), mx0 = LW + 16, mx1 = W - VW - 18, mhalf = (mx1 - mx0) / 2, mid = mx0 + mhalf;
  const MX = (v: number) => mid + (symlog(v, mc) / symlog(peak, mc)) * mhalf;
  const mticks = [1e8, 1e9, 1e10, 1e11].filter((v) => v <= peak * 1.05 && Math.abs(MX(v) - mid) >= 46);
  const cw = Math.max(34, Math.min(86, (W - LW - VW - 24) / Math.max(1, cols.length)));
  const x0 = LW + 12, H = top + ordered.length * RH + 6;
  const hgt = (v: number) => ph * Math.sqrt(Math.abs(v) / peak);

  return (
    <div className="viz" ref={ref} data-testid={testId} onMouseLeave={() => { setTip(null); setHover(null); }}>
      {W0 > 0 && (<>
      <svg width={W} height={H} role="img" aria-label={`Net flow by sector for ${cols.length} quarters, oldest to newest.`}>
        <defs><marker id="qt-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" fill="var(--viz-ink-2)" /></marker></defs>
        {momentum && (
          <g>
            <rect x={mx0} y={top - 8} width={mhalf} height={H - top} fill="var(--viz-tint-sell)" rx={8} />
            <rect x={mid} y={top - 8} width={mhalf} height={H - top} fill="var(--viz-tint-buy)" rx={8} />
            {mticks.flatMap((v) => [-1, 1].map((sg) => (
              <g key={`${sg}${v}`}><line className="grid" x1={MX(sg * v)} x2={MX(sg * v)} y1={top - 6} y2={H} strokeDasharray="2 4" />
                <text className="t-tick" x={MX(sg * v)} y={top - 16} textAnchor="middle">{sg < 0 ? "−" : "+"}{signedUsd(v).slice(1)}</text></g>
            )))}
            <line className="axis" x1={mid} x2={mid} y1={top - 6} y2={H} />
          </g>
        )}
        {!momentum && cols.map((c, j) => (
          <text key={c.key} className="t-tick" x={x0 + j * cw + cw / 2} y={top - 12} textAnchor="middle" style={{ fontWeight: c.key === last ? 700 : 400 }}>
            {c.label.replace(/^(Q\d) (\d{2})(\d{2})\b.*$/, "$1 ’$3")}
          </text>
        ))}
        {ordered.map((r, i) => {
          const cy = top + i * RH + RH / 2, v = get.get(`${r.key}|${last}`) || 0, pv = prev ? get.get(`${r.key}|${prev}`) : undefined;
          const flipped = pv != null && pv !== 0 && v !== 0 && Math.sign(pv) !== Math.sign(v) && Math.min(Math.abs(pv), Math.abs(v)) > peak * 0.01;
          return (
            <g key={r.key}>
              <rect className={`row-bg${hover === r.key ? " on" : ""}`} x={0} y={cy - RH / 2 + 1} width={W} height={RH - 2} rx={8} />
              <text className="t-label" x={6} y={cy + 4.5}>{clip(r.label, Math.floor((LW - 8) / 6.5))}</text>
              {momentum ? (
                <g>
                  <line className="grid" x1={mx0} x2={mx1} y1={cy} y2={cy} />
                  {(() => {
                    const pts = cols.map((c) => ({ c, v: get.get(`${r.key}|${c.key}`) })).filter((p): p is { c: TrailCol; v: number } => p.v != null);
                    const col = (v: number) => (v >= 0 ? "var(--viz-buy-1)" : "var(--viz-sell-1)");
                    return (
                      <>
                        {pts.slice(1).map((p, j) => {
                          const a = MX(pts[j]!.v), b = MX(p.v), dx = b - a, dir = Math.sign(dx) || 1, short = Math.abs(dx) < 14;
                          return <line key={p.c.key} className="viz-rise" x1={a + (short ? 0 : dir * 6)} x2={b - (short ? 0 : dir * 9)} y1={cy} y2={cy} stroke="var(--viz-ink-2)" strokeOpacity={flipped ? 0.95 : 0.5} strokeWidth={flipped ? 2.2 : 1.6} markerEnd={short ? undefined : "url(#qt-arrow)"} />;
                        })}
                        {pts.map((p) => p.c.key === last
                          ? <circle key={p.c.key} className="viz-rise" cx={MX(p.v)} cy={cy} r={7} fill={col(p.v)} stroke="var(--viz-card)" strokeWidth={2} />
                          : <circle key={p.c.key} cx={MX(p.v)} cy={cy} r={5} fill="var(--viz-card)" stroke={col(p.v)} strokeWidth={2.2} />)}
                      </>
                    );
                  })()}
                </g>
              ) : (<g><line className="grid" x1={x0} x2={x0 + cols.length * cw} y1={cy} y2={cy} />
              {cols.map((c, j) => {
                const val = get.get(`${r.key}|${c.key}`);
                if (val == null) return <text key={c.key} className="t-tick" x={x0 + j * cw + cw / 2} y={cy + 3.5} textAnchor="middle">–</text>;
                const h = Math.max(1.5, hgt(val)), bw = Math.min(26, cw * 0.46), x = x0 + j * cw + cw / 2 - bw / 2;
                const latest = c.key === last, buy = val >= 0;
                return (
                  <rect key={c.key} className="viz-rise" style={{ animationDelay: `${j * 70 + i * 20}ms` }}
                    x={x} y={buy ? cy - h : cy} width={bw} height={h} rx={3}
                    fill={buy ? "var(--viz-buy-1)" : "var(--viz-sell-1)"} fillOpacity={latest ? 1 : 0.5} />
                );
              })}</g>)}
              <text className={`t-val ${v > 0 ? "buy" : v < 0 ? "sell" : "flat"}`} x={W - 6} y={cy + 4.5} textAnchor="end">{v > 0 ? "▲" : v < 0 ? "▼" : ""} {signedUsd(v)}</text>
              {flipped && <text className="t-tick" x={momentum ? W - VW - 10 : x0 + cols.length * cw + 4} y={cy + 4} style={{ fill: "var(--viz-ink-2)" }}>↻</text>}
            </g>
          );
        })}
      </svg>
      {ordered.map((r, i) => {
        const y = top + i * RH;
        const detail = cols.map((c) => `${c.label}: ${signedUsd(get.get(`${r.key}|${c.key}`) || 0)}`).join(" · ");
        const show = () => {
          setHover(r.key);
          setTip({ x: x0 + (cols.length * cw) / 2, y: y + 4, node: (
            <><strong>{r.label}</strong><dl>{cols.map((c) => { const val = get.get(`${r.key}|${c.key}`); return val == null ? null : <><dt>{c.label.replace(/ vs .*/, "")}</dt><dd className={val >= 0 ? "buy" : "sell"}>{signedUsd(val)}</dd></>; })}</dl></>
          ) });
        };
        const p = { className: "viz-hit", style: { top: y + 1, height: RH - 2 }, onMouseEnter: show, onMouseMove: show, onFocus: show, onBlur: () => { setHover(null); setTip(null); }, "aria-label": `${r.label}. ${detail}` };
        return onSelect ? <button key={r.key} type="button" onClick={() => onSelect(r.key)} {...p} /> : <div key={r.key} tabIndex={0} role="group" {...p} />;
      })}
      <VizTip tip={tip} width={W} />
</>)}
    </div>
  );
}
