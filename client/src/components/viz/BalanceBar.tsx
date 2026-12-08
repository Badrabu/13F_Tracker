import { signedUsd } from "@shared/charts";
import { useWidth } from "./hooks";

/** One quarter's buying against its selling, with the net marked. Replaces a two-column chart that spent 250px on two numbers. */
export function BalanceBar({ buys, sells, testId }: { buys: number; sells: number; testId?: string }) {
  const [ref, W0] = useWidth<HTMLDivElement>();
  const W = W0 || 640;
  const B = Math.abs(buys), S = Math.abs(sells), M = Math.max(B, S, 1);
  const pad = 8, half = (W - pad * 2) / 2, ax = pad + half, k = half / M, y = 34, h = 24, net = B - S;
  const nx = ax + Math.max(-half + 2, Math.min(half - 2, net * k));
  return (
    <div className="viz" ref={ref} data-testid={testId}>
      {W0 > 0 && (<>
      <svg width={W} height={96} role="img" aria-label={`Estimated buys ${signedUsd(B)} against sells ${signedUsd(-S)}, net ${signedUsd(net)}.`}>
        <rect x={pad} y={y - 8} width={half} height={h + 16} rx={8} fill="var(--viz-tint-sell)" />
        <rect x={ax} y={y - 8} width={half} height={h + 16} rx={8} fill="var(--viz-tint-buy)" />
        <g className="viz-grow" style={{ transformOrigin: `${ax}px 0px` }}>
          <rect x={ax - S * k} y={y} width={Math.max(1, S * k)} height={h} rx={5} fill="var(--viz-sell-1)" />
          <rect x={ax} y={y} width={Math.max(1, B * k)} height={h} rx={5} fill="var(--viz-buy-1)" />
        </g>
        <line className="axis" x1={ax} x2={ax} y1={y - 10} y2={y + h + 10} />
        <line className="net-line" x1={nx} x2={nx} y1={y - 6} y2={y + h + 6} />
        <circle className="net-mark" cx={nx} cy={y - 7} r={3.8} />
        <text className="t-val sell" x={pad + 4} y={14}>Sold {signedUsd(-S)}</text>
        <text className="t-val buy" x={W - pad - 4} y={14} textAnchor="end">Bought {signedUsd(B)}</text>
        <text className={`t-val ${net > 0 ? "buy" : net < 0 ? "sell" : "flat"}`} x={nx} y={y + h + 28} textAnchor="middle">Net {signedUsd(net)}</text>
      </svg>
</>)}
    </div>
  );
}
