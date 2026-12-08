import { useState } from "react";
import { clip, spread } from "./scale";
import { useWidth } from "./hooks";

export type SlopeItem = { key: string; label: string; before: number | null; after: number };

/**
 * Top holdings, last quarter to this one. Each line is one position: it leans up where the fund
 * put more of its book into it, down where it took some out, and starts from the floor when the
 * position is new. Line weight follows the current position size.
 */
export function SlopeChart({ items, beforeLabel, afterLabel, onSelect, testId }: {
  items: SlopeItem[]; beforeLabel: string; afterLabel: string; onSelect?: (key: string) => void; testId?: string;
}) {
  const [ref, W0] = useWidth<HTMLDivElement>();
  const W = W0 || 760;
  const [hot, setHot] = useState<string | null>(null);
  const narrow = W < 560;
  const LW = narrow ? 112 : 196, RW = narrow ? 112 : 196, pad = 18;
  const x0 = LW + pad, x1 = W - RW - pad, top = 34, plotH = Math.max(260, items.length * 30);
  const H = top + plotH + 26;
  const maxV = Math.max(1, ...items.flatMap((i) => [i.before ?? 0, i.after]));
  const Y = (v: number) => top + 6 + (1 - Math.sqrt(Math.max(0, v) / maxV)) * (plotH - 12);
  const yb = items.map((i) => Y(i.before ?? 0)), ya = items.map((i) => Y(i.after));
  const lb = spread(yb, 16, top, top + plotH), la = spread(ya, 16, top, top + plotH);
  const dir = (i: SlopeItem) => (i.before == null ? 1 : i.after - i.before > 0.15 ? 1 : i.after - i.before < -0.15 ? -1 : 0);
  const col = (d: number) => (d > 0 ? "var(--viz-buy-1)" : d < 0 ? "var(--viz-sell-1)" : "var(--viz-flat)");
  const txt = (d: number) => (d > 0 ? "var(--viz-buy-ink)" : d < 0 ? "var(--viz-sell-ink)" : "var(--viz-ink-2)");
  const chars = Math.floor((LW - 56) / 6.6);
  const mid = (x0 + x1) / 2;

  return (
    <div className="viz" ref={ref} data-testid={testId} onMouseLeave={() => setHot(null)}>
      {W0 > 0 && (<>
      <svg width={W} height={H} role="img" aria-label={`Slope chart of ${items.length} top holdings, share of the fund's book from ${beforeLabel} to ${afterLabel}.`}>
        <text className="t-tick" x={x0} y={top - 16} textAnchor="middle" style={{ fontWeight: 600 }}>{beforeLabel}</text>
        <text className="t-tick" x={x1} y={top - 16} textAnchor="middle" style={{ fontWeight: 600 }}>{afterLabel}</text>
        <line className="grid" x1={x0} x2={x0} y1={top - 4} y2={top + plotH} />
        <line className="grid" x1={x1} x2={x1} y1={top - 4} y2={top + plotH} />
        {items.map((it, i) => {
          const d = dir(it), on = hot === it.key, dim = hot && !on;
          const w = 1.6 + 3.4 * Math.sqrt(it.after / maxV);
          return (
            <g key={it.key} className={`dot${dim ? " dim" : ""}`} onMouseEnter={() => setHot(it.key)} onClick={() => onSelect?.(it.key)} style={{ cursor: onSelect ? "pointer" : "default" }}>
              <path d={`M${x0},${yb[i]} C${mid},${yb[i]} ${mid},${ya[i]} ${x1},${ya[i]}`} fill="none" stroke={col(d)} strokeWidth={on ? w + 1.5 : w} strokeOpacity={on ? 1 : 0.85} strokeLinecap="round" strokeDasharray={it.before == null ? "5 5" : undefined} className="viz-rise" style={{ animationDelay: `${i * 40}ms` }} />
              <circle cx={x0} cy={yb[i]} r={on ? 5 : 3.6} fill={col(d)} stroke="var(--viz-card)" strokeWidth={1.5} />
              <circle cx={x1} cy={ya[i]} r={on ? 5.5 : 4.2} fill={col(d)} stroke="var(--viz-card)" strokeWidth={1.5} />
              {Math.abs(lb[i]! - yb[i]!) > 2 && <line className="grid" x1={x0 - 6} x2={x0} y1={lb[i]} y2={yb[i]} />}
              {Math.abs(la[i]! - ya[i]!) > 2 && <line className="grid" x1={x1} x2={x1 + 6} y1={ya[i]} y2={la[i]} />}
              <text className="t-label" x={x0 - 12} y={lb[i]! + 4.5} textAnchor="end" style={{ fontWeight: on ? 700 : 500 }}>
                {clip(it.label, chars)}<tspan className="t-mute" dx={8} style={{ fontFamily: "var(--font-mono)" }}>{it.before == null ? "new" : `${it.before.toFixed(1)}%`}</tspan>
              </text>
              <text className="t-label" x={x1 + 12} y={la[i]! + 4.5} style={{ fontWeight: on ? 700 : 500 }}>
                <tspan style={{ fill: txt(d), fontFamily: "var(--font-mono)", fontWeight: 700 }}>{it.after.toFixed(1)}%</tspan><tspan dx={8}>{clip(it.label, chars)}</tspan>
              </text>
            </g>
          );
        })}
      </svg>
</>)}
    </div>
  );
}
