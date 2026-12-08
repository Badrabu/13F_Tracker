import { useMemo, useState } from "react";
import { signedUsd } from "@shared/charts";
import type { Move } from "@shared/schema";
import { clip, symlog } from "./scale";
import { useWidth, VizTip, type Tip } from "./hooks";

type Dot = { m: Move; x: number; y: number; r: number; dw: number; flow: number; id: string };
const TICKS = [-30, -20, -10, -5, -2, -1, -0.5, 0, 0.5, 1, 2, 5, 10, 20];
const short = (s: string) => s.replace(/\b(inc|corp|corporation|incorporated|holdings?|ltd|plc|co|company|class [a-z]|cl [a-z])\b\.?/gi, "").replace(/\s+/g, " ").trim().split(" ").slice(0, 2).join(" ") || s;

export function ConvictionLegend() {
  return (
    <ul className="viz-legend" aria-label="How to read the dots">
      <li><span className="l-dot" />Added</li>
      <li><span className="l-dot sell" />Trimmed</li>
      <li><span className="l-new" />New position</li>
      <li><span className="l-ring" />Full exit</li>
      <li>Dot area = estimated dollars</li>
    </ul>
  );
}

/**
 * One row per fund, one dot per move. Horizontal position is how many percentage points of the
 * fund's own book the move shifted (log-scaled so a 0.3 pp trim and a 28 pp exit both read).
 * Size is estimated dollars. Big dots far from zero are real conviction; big dots near zero are
 * large funds making routine moves.
 */
export function ConvictionStrips({ moves, names, onOpen, maxFunds = 10, testId }: {
  moves: Move[]; names: Record<string, string>; onOpen?: (m: Move, el: HTMLElement) => void; maxFunds?: number; testId?: string;
}) {
  const [ref, W0] = useWidth<HTMLDivElement>();
  const W = W0 || 900;
  const [tip, setTip] = useState<Tip | null>(null);
  const [hot, setHot] = useState<string | null>(null);
  const narrow = W < 620;
  const LW = narrow ? 92 : 168, R = 14, top = 34;

  const layout = useMemo(() => {
    const usable = moves.filter((m) => m.flow != null && Number.isFinite(m.weightBefore) && Number.isFinite(m.weightAfter));
    if (!usable.length) return null;
    const byFund = new Map<string, Move[]>();
    usable.forEach((m) => byFund.set(m.investorId, [...(byFund.get(m.investorId) || []), m]));
    const funds = [...byFund.entries()]
      .map(([id, ms]) => ({ id, ms, gross: ms.reduce((s, m) => s + Math.abs(m.flow!), 0) }))
      .sort((a, b) => b.gross - a.gross).slice(0, maxFunds);
    const shown = funds.flatMap((f) => f.ms);
    const maxFlow = Math.max(1, ...shown.map((m) => Math.abs(m.flow!)));
    const sx = shown.map((m) => symlog(m.weightAfter - m.weightBefore, 0.5));
    const sMin = Math.min(-0.6, ...sx), sMax = Math.max(0.6, ...sx);
    return { funds, maxFlow, sMin, sMax };
  }, [moves, maxFunds]);

  if (!layout) return <p className="page-fine">No moves with an estimated dollar flow in this view.</p>;
  const { funds, maxFlow, sMin, sMax } = layout;
  const x0 = LW + 10, x1 = W - R, plotW = Math.max(160, x1 - x0);
  const X = (dw: number) => x0 + ((symlog(dw, 0.5) - sMin) / (sMax - sMin)) * plotW;
  const radius = (flow: number) => 3.2 + 12 * Math.sqrt(Math.abs(flow) / maxFlow);

  // Beeswarm: biggest dots first, nudge each along y until it clears the ones already placed.
  let yCursor = top;
  const rows = funds.map((f) => {
    const placed: Dot[] = [];
    [...f.ms].sort((a, b) => Math.abs(b.flow!) - Math.abs(a.flow!)).forEach((m) => {
      const dw = m.weightAfter - m.weightBefore, r = radius(m.flow!), x = X(dw);
      let y = 0;
      for (let s = 0; s < 90; s++) {
        y = Math.ceil(s / 2) * 2.4 * (s % 2 ? 1 : -1);
        if (!placed.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + r + 0.8)) break;
      }
      placed.push({ m, x, y, r, dw, flow: m.flow!, id: m.id });
    });
    const ext = Math.max(...placed.map((p) => Math.abs(p.y) + p.r));
    const h = Math.min(120, Math.max(46, ext * 2 + 16));
    const cy = yCursor + h / 2; yCursor += h;
    return { f, placed, cy, h, top: cy - h / 2 };
  });
  const H = yCursor + 28;
  const zeroX = X(0);
  const ticks = TICKS.filter((t) => symlog(t, 0.5) >= sMin && symlog(t, 0.5) <= sMax).filter((t, i, a) => i === 0 || Math.abs(X(t) - X(a[i - 1]!)) >= 40);

  // Label only the standout dots, and only where the label has room.
  const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const labels: { d: Dot; cy: number; text: string; anchor: "start" | "end"; x: number }[] = [];
  rows.flatMap((r) => r.placed.map((d) => ({ d, cy: r.cy }))).sort((a, b) => Math.abs(b.d.flow) - Math.abs(a.d.flow)).slice(0, narrow ? 4 : 9).forEach(({ d, cy }) => {
    const text = `${clip(short(d.m.company), 16)} ${signedUsd(d.flow)}`, w = text.length * 6.4;
    const right = d.x + d.r + 6 + w < W - 4, x = right ? d.x + d.r + 6 : d.x - d.r - 6;
    const bx = right ? { x0: x, x1: x + w } : { x0: x - w, x1: x };
    const y = cy + d.y;
    const box = { ...bx, y0: y - 8, y1: y + 8 };
    if (boxes.some((b) => b.x0 < box.x1 && b.x1 > box.x0 && b.y0 < box.y1 && b.y1 > box.y0)) return;
    boxes.push(box); labels.push({ d, cy, text, anchor: right ? "start" : "end", x });
  });

  const kind = (m: Move) => (m.kind === "Full exit" ? "exit" : m.kind === "New position" ? "new" : "move");
  const show = (d: Dot, cy: number, fund: string) => {
    setHot(d.id);
    setTip({ x: d.x, y: cy + d.y - d.r, node: (
      <>
        <strong>{d.m.company}</strong>
        <dl>
          <dt>Fund</dt><dd>{fund}</dd>
          <dt>Action</dt><dd>{d.m.kind}</dd>
          <dt>Share of its book</dt><dd>{d.m.weightBefore.toFixed(1)}% → {d.m.weightAfter.toFixed(1)}%</dd>
          <dt>Shift</dt><dd className={d.dw >= 0 ? "buy" : "sell"}>{d.dw >= 0 ? "+" : "−"}{Math.abs(d.dw).toFixed(1)} pp</dd>
          <dt>Est. flow</dt><dd className={d.flow >= 0 ? "buy" : "sell"}>{signedUsd(d.flow)}</dd>
        </dl>
        {onOpen && <small>Click to open the evidence</small>}
      </>
    ) });
  };

  return (
    <div className="viz" ref={ref} data-testid={testId} onMouseLeave={() => { setHot(null); setTip(null); }}>
      {W0 > 0 && (<>
      <svg width={W} height={H} role="img" aria-label={`Strip chart of ${rows.reduce((n, r) => n + r.placed.length, 0)} moves across ${rows.length} funds, positioned by how much of each fund's book they shifted. The table below lists every move.`}>
        <rect x={x0} y={top - 6} width={Math.max(0, zeroX - x0)} height={H - top - 18} fill="var(--viz-tint-sell)" rx={8} />
        <rect x={zeroX} y={top - 6} width={Math.max(0, x1 - zeroX)} height={H - top - 18} fill="var(--viz-tint-buy)" rx={8} />
        <text className="t-tick" x={zeroX - 8} y={top - 14} textAnchor="end">◀ smaller share of the book</text>
        <text className="t-tick" x={zeroX + 8} y={top - 14} textAnchor="start">larger share of the book ▶</text>
        {ticks.filter((t) => t !== 0).map((t) => (
          <g key={t}>
            <line className="grid" x1={X(t)} x2={X(t)} y1={top - 6} y2={H - 24} strokeDasharray="2 4" />
            <text className="t-tick" x={X(t)} y={H - 8} textAnchor="middle">{t > 0 ? "+" : "−"}{Math.abs(t)} pp</text>
          </g>
        ))}
        <text className="t-tick" x={zeroX} y={H - 8} textAnchor="middle">0</text>
        {rows.map((r, i) => (
          <g key={r.f.id}>
            {i > 0 && <line className="grid" x1={0} x2={W} y1={r.top} y2={r.top} />}
            <text className="t-label" x={6} y={r.cy + 4.5}>{clip(names[r.f.id] || r.f.id, narrow ? 12 : 24)}</text>
            <line x1={x0} x2={x1} y1={r.cy} y2={r.cy} className="grid" />
          </g>
        ))}
        <line className="axis" x1={zeroX} x2={zeroX} y1={top - 6} y2={H - 24} />
        {rows.map((r) => r.placed.map((d) => {
          const k = kind(d.m), buy = d.flow >= 0, col = buy ? "var(--viz-buy-1)" : "var(--viz-sell-1)";
          const on = hot === d.id, dim = hot && !on;
          return (
            <g key={d.id} className={`dot${dim ? " dim" : ""}`} style={{ cursor: onOpen ? "pointer" : "default" }}
              onMouseEnter={() => show(d, r.cy, names[r.f.id] || r.f.id)} onMouseMove={() => show(d, r.cy, names[r.f.id] || r.f.id)}
              onClick={(e) => onOpen?.(d.m, e.currentTarget as unknown as HTMLElement)}>
              {k === "exit"
                ? <circle cx={d.x} cy={r.cy + d.y} r={Math.max(2.5, d.r - 1.1)} fill="var(--viz-card)" stroke={col} strokeWidth={2.3} />
                : <circle cx={d.x} cy={r.cy + d.y} r={d.r} fill={col} fillOpacity={buy ? 0.9 : 0.88} stroke={on ? "var(--viz-ink)" : "var(--viz-card)"} strokeWidth={on ? 2 : 1.4} />}
              {k === "new" && d.r > 5 && <circle cx={d.x} cy={r.cy + d.y} r={d.r * 0.34} fill="var(--viz-card)" />}
            </g>
          );
        }))}
        {labels.map(({ d, cy, text, anchor, x }) => (
          <text key={d.id} className="t-label" style={{ fontSize: 11.5, fontWeight: 600, paintOrder: "stroke", stroke: "var(--viz-card)", strokeWidth: 3.5 }} x={x} y={cy + d.y + 4} textAnchor={anchor} pointerEvents="none">{text}</text>
        ))}
      </svg>
      <VizTip tip={tip} width={W} />
</>)}
    </div>
  );
}

export function ConvictionPanel({ moves, names, onOpen }: { moves: Move[]; names: Record<string, string>; onOpen?: (m: Move, el: HTMLElement) => void }) {
  return (
    <details className="viz-panel" open data-testid="conviction-panel">
      <summary><span>Conviction map</span><small>Where the biggest bets are. It follows the filters above.</small></summary>
      <ConvictionLegend />
      <ConvictionStrips moves={moves} names={names} onOpen={onOpen} testId="conviction-strips" />
      <p className="page-fine">Position is the change in a move's share of the fund's own book, in percentage points, on a log scale. Size is estimated dollars at implied 13F prices. Hover a dot, click to open the evidence. Every move is also in the table below.</p>
    </details>
  );
}
