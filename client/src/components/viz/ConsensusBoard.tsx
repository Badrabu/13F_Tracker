import { useState } from "react";
import { signedUsd } from "@shared/charts";
import type { StockStat } from "@shared/stockStats";
import { clip } from "./scale";
import { useWidth, VizTip, type Tip } from "./hooks";

export function ConsensusLegend() {
  return (
    <ul className="viz-legend" aria-label="How to read the tug-of-war">
      <li><span className="l-dot sell" />Fund sold</li>
      <li><span className="l-ring" />Fund exited fully</li>
      <li><span className="l-dot" />Fund bought</li>
      <li><span className="l-new" />Fund opened a new position</li>
    </ul>
  );
}

const verdict = (r: StockStat) => {
  const base = r.bought >= 2 && r.sold >= 2 ? "Contested" : r.bought > r.sold ? "Crowd buying" : r.sold > r.bought ? "Crowd selling" : "Split";
  // Fund counts and dollars can disagree (four small buyers, one huge exit). Say so instead of leaving a puzzle.
  if (base === "Crowd buying" && r.flow < 0) return "Buying, but $ net selling";
  if (base === "Crowd selling" && r.flow > 0) return "Selling, but $ net buying";
  return base;
};

/**
 * Every dot is one fund. Sellers pull left, buyers pull right, so agreement looks like a lopsided
 * rope and a contested stock looks like a real tug-of-war. Sorted from strongest buying to
 * strongest selling.
 */
export function ConsensusBoard({ rows, limit = 16, compact = false, onOpen, testId }: {
  rows: StockStat[]; limit?: number; compact?: boolean; onOpen?: (cusip: string) => void; testId?: string;
}) {
  const [ref, W0] = useWidth<HTMLDivElement>();
  const W = W0 || 760;
  const [hover, setHover] = useState<number | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const uniq = [...new Map(rows.map((r) => [r.cusip, r])).values()];
  const net = (r: StockStat) => r.bought - r.sold;
  const list = uniq.sort((a, b) => net(b) - net(a) || b.flow - a.flow).slice(0, limit);
  const narrow = W < 600;
  const LW = narrow ? 118 : compact ? 170 : 210, VW = narrow ? 84 : 118, gap = 14, RH = compact ? 46 : 52, top = 8;
  const x0 = LW + gap, x1 = W - VW - gap, half = Math.max(80, (x1 - x0) / 2), axisX = x0 + half;
  const maxSide = Math.max(1, ...list.map((r) => Math.max(r.bought, r.sold)));
  const step = Math.min(compact ? 17 : 20, (half - 16) / maxSide), dr = Math.min(compact ? 6 : 7.5, step / 2 - 1.2);
  const H = top + list.length * RH + 4;

  return (
    <div className="viz" ref={ref} data-testid={testId} onMouseLeave={() => { setHover(null); setTip(null); }}>
      {W0 > 0 && (<>
        <svg width={W} height={H} role="img" aria-label={`Fund tug-of-war for ${list.length} stocks, strongest buying first. ${list.slice(0, 3).map((r) => `${r.company}: ${r.bought} funds bought, ${r.sold} sold`).join("; ")}.`}>
          <rect x={axisX - half} y={top} width={half} height={H - top - 2} rx={10} fill="var(--viz-tint-sell)" />
          <rect x={axisX} y={top} width={half} height={H - top - 2} rx={10} fill="var(--viz-tint-buy)" />
          <line className="axis" x1={axisX} x2={axisX} y1={top} y2={H - 2} />
          {list.map((r, i) => {
            const y = top + i * RH + RH / 2, v = verdict(r), f = r.flow;
            const tone = f > 0 ? "buy" : f < 0 ? "sell" : "flat";
            return (
              <g key={r.cusip}>
                <rect className={`row-bg${hover === i ? " on" : ""}`} x={0} y={y - RH / 2 + 1} width={W} height={RH - 2} rx={8} />
                <text className="t-label" x={8} y={y - 2}>{clip(r.company, Math.floor((LW - 8) / 6.6))}</text>
                <text className="t-mute" x={8} y={y + 13} style={{ fill: v === "Crowd buying" ? "var(--viz-buy-ink)" : v === "Crowd selling" ? "var(--viz-sell-ink)" : "var(--viz-ink-2)", fontWeight: 600 }}>{v}</text>
                <g className="viz-rise" style={{ animationDelay: `${i * 35}ms` }}>
                  {Array.from({ length: r.sold }).map((_, k) => {
                    const ring = k < r.exited, cx = axisX - 14 - k * step;
                    return ring
                      ? <circle key={`s${k}`} cx={cx} cy={y} r={dr - 1} fill="var(--viz-card)" stroke="var(--viz-sell-1)" strokeWidth={2.4} />
                      : <circle key={`s${k}`} cx={cx} cy={y} r={dr} fill="var(--viz-sell-1)" stroke="var(--viz-card)" strokeWidth={1.4} />;
                  })}
                  {Array.from({ length: r.bought }).map((_, k) => {
                    const cx = axisX + 14 + k * step, isNew = k < r.opened;
                    return (
                      <g key={`b${k}`}>
                        <circle cx={cx} cy={y} r={dr} fill="var(--viz-buy-1)" stroke="var(--viz-card)" strokeWidth={1.4} />
                        {isNew && <circle cx={cx} cy={y} r={dr * 0.36} fill="var(--viz-card)" />}
                      </g>
                    );
                  })}
                </g>
                <text className={`t-val ${tone}`} x={W - 8} y={y - 2} textAnchor="end">{f > 0 ? "▲" : f < 0 ? "▼" : ""} {signedUsd(f)}</text>
                {!narrow && <text className="t-mute" x={W - 8} y={y + 13} textAnchor="end">holds {r.holders} of {r.inScope}</text>}
              </g>
            );
          })}
        </svg>
        {list.map((r, i) => {
          const y = top + i * RH;
          const label = `${r.company}: ${r.bought} funds bought, ${r.sold} sold, ${r.opened} opened, ${r.exited} exited. Net ${signedUsd(r.flow)}. ${r.holders} of ${r.inScope} funds hold it.`;
          const show = () => { setHover(i); setTip({ x: axisX, y: y + 4, node: (
            <><strong>{r.company}</strong>
              <dl><dt>Funds buying</dt><dd className="buy">{r.bought}{r.opened ? ` (${r.opened} new)` : ""}</dd>
                <dt>Funds selling</dt><dd className="sell">{r.sold}{r.exited ? ` (${r.exited} exits)` : ""}</dd>
                <dt>Funds holding now</dt><dd>{r.holders} of {r.inScope}</dd>
                <dt>Net est. flow</dt><dd className={r.flow >= 0 ? "buy" : "sell"}>{signedUsd(r.flow)}</dd></dl>
              {onOpen && <small>Click for the stock page</small>}</>
          ) }); };
          const p = { className: "viz-hit", style: { top: y + 1, height: RH - 2 }, onMouseEnter: show, onMouseMove: show, onFocus: show, onBlur: () => { setHover(null); setTip(null); }, "aria-label": label };
          return onOpen ? <button key={r.cusip} type="button" onClick={() => onOpen(r.cusip)} {...p} /> : <div key={r.cusip} tabIndex={0} role="group" {...p} />;
        })}
        <VizTip tip={tip} width={W} />
      </>)}
    </div>
  );
}
