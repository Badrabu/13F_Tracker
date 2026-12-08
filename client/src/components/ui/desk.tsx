// Design-system pieces for the v3 desk. Colors are the existing flow tokens: blue buys, orange sells.
import { Fragment, useEffect, useId, useState, type ReactNode } from "react";
import { signedUsd, usd } from "@shared/charts";
import { tickerFor, type TickerEntry } from "@shared/tickers";

export function avatarHue(name: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193);
  return (h >>> 0) % 360;
}

/** Generated crest: a gradient and a geometric glyph seeded from the fund's name, so every fund is recognisable at a glance. */
export function FundAvatar({ name, size = 32 }: { name: string; size?: number }) {
  const id = `crest${useId().replace(/[^a-z0-9]/gi, "")}`;
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
  const h1 = avatarHue(name), h2 = (h1 + 38 + (avatarHue(name + "·") % 52)) % 360, glyph = avatarHue(name + "#") % 6;
  const g = "rgba(255,255,255,.2)";
  const shapes = [
    <circle key="a" cx="26" cy="6" r="13" fill={g} />,
    <path key="b" d="M0 24 L32 8 V0 H0Z" fill={g} />,
    <g key="c" fill={g}><rect x="-4" y="6" width="44" height="4" transform="rotate(-24 16 16)" /><rect x="-4" y="14" width="44" height="4" transform="rotate(-24 16 16)" /></g>,
    <path key="d" d="M16 -2 L34 16 L16 34 L-2 16Z" fill={g} />,
    <g key="e" fill={g}><circle cx="6" cy="6" r="3" /><circle cx="16" cy="6" r="3" /><circle cx="26" cy="6" r="3" /><circle cx="11" cy="14" r="3" /><circle cx="21" cy="14" r="3" /></g>,
    <path key="f" d="M0 32 A32 32 0 0 1 32 0 V32Z" fill={g} />,
  ];
  return (
    <svg className="fund-crest" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={`hsl(${h1} 58% 40%)`} /><stop offset="1" stopColor={`hsl(${h2} 62% 27%)`} /></linearGradient>
        <clipPath id={`${id}c`}><rect width="32" height="32" rx="9" /></clipPath>
      </defs>
      <g clipPath={`url(#${id}c)`}><rect width="32" height="32" fill={`url(#${id})`} />{shapes[glyph]}</g>
      <text x="16" y="20.6" textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#fff" style={{ fontFamily: "var(--font-sans)", letterSpacing: ".02em" }}>{initials}</text>
    </svg>
  );
}

export function StockChip({ name, cusip, tickers, href }: { name: string; cusip: string; tickers?: Record<string, TickerEntry>; href?: string }) {
  const ticker = tickerFor(tickers, cusip);
  const body = (
    <span className="stock-chip">
      <span className="stock-chip-name">{name}</span>
      {ticker && <span className="stock-badge">{ticker}</span>}
    </span>
  );
  return href ? <a href={href}>{body}</a> : body;
}

export function Sparkline({ values, tone = "neutral" }: { values: number[]; tone?: "buy" | "sell" | "neutral" }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const d = values.map((v, i) => `${i === 0 ? "M" : "L"}${((i / (values.length - 1)) * 72).toFixed(1)} ${(22 - ((v - min) / span) * 18).toFixed(1)}`).join(" ");
  return <svg className={`spark spark-${tone}`} viewBox="0 0 72 24" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>;
}

export function KpiCard({ label, value, note, series, testId }: { label: string; value: ReactNode; note?: ReactNode; series?: number[]; testId?: string }) {
  return (
    <article className="kpi-card" data-testid={testId}>
      <span>{label}</span>
      <strong className="num disp">{value}</strong>
      {series && series.length >= 2 ? <Sparkline values={series} /> : null}
      {note && <small>{note}</small>}
    </article>
  );
}

export function DivergingBars({ rows, max }: { rows: { id: string; label: string; value: number; previous?: number }[]; max?: number }) {
  const peak = max || Math.max(1, ...rows.flatMap((r) => [Math.abs(r.value), Math.abs(r.previous || 0)]));
  return (
    <div className="div-bars" role="img" aria-label="Sector flows">
      {rows.map((r, i) => {
        const width = `${(Math.abs(r.value) / peak) * 50}%`;
        const prev = r.previous == null ? undefined : `${(Math.abs(r.previous) / peak) * 50}%`;
        const buy = r.value >= 0;
        return (
          <div className="div-row" key={r.id}>
            <span>{r.label}</span>
            <span className="div-track">
              {prev && <i className={`div-ghost ${r.previous! >= 0 ? "right" : "left"}`} style={{ width: prev }} />}
              <i className={`div-bar bar-grow ${buy ? "buy" : "sell"} ${buy ? "right" : "left"}`} style={{ width, animationDelay: `${i * 20}ms` }} />
            </span>
            <span className={`num ${buy ? "buy" : "sell"}`}>{r.value >= 0 ? "▲" : "▼"} {signedUsd(r.value)}</span>
          </div>
        );
      })}
    </div>
  );
}

export function Waterfall({ parts }: { parts: { label: string; value: number }[] }) {
  return (
    <ol className="waterfall">
      {parts.map((p) => (
        <li key={p.label}>
          <span>{p.label}</span>
          <strong className={`num ${p.value >= 0 ? "buy" : "sell"}`}>{p.value >= 0 ? "▲ +" : "▼ "}{signedUsd(p.value).replace(/^\+/, "")}</strong>
        </li>
      ))}
    </ol>
  );
}

export function HeatGrid({ cells, onPick }: { cells: { id: string; label: string; value: number }[]; onPick?: (id: string) => void }) {
  const max = Math.max(1, ...cells.map((c) => Math.abs(c.value)));
  return (
    <div className="heat-grid">
      {cells.map((c) => {
        const alpha = Math.pow(Math.abs(c.value) / max, 0.45);
        const buy = c.value >= 0;
        return (
          <button key={c.id} type="button" className="heat-cell" onClick={() => onPick?.(c.id)} style={{ background: `color-mix(in srgb, ${buy ? "var(--flow-pos)" : "var(--flow-neg)"} ${Math.round(alpha * 100)}%, transparent)` }}>
            <span>{c.label}</span>
            {Math.abs(c.value) >= 1e8 && <strong className="num">{c.value >= 0 ? "▲" : "▼"} {signedUsd(c.value)}</strong>}
          </button>
        );
      })}
    </div>
  );
}

export function HeroInsight({ eyebrow, value, text, children, actions }: { eyebrow: string; value: string; text: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <section className="hero-insight">
      <span className="eyebrow">{eyebrow}</span>
      <p className="hero-value num disp">{value}</p>
      <p>{text}</p>
      {children}
      {actions && <div className="hero-actions">{actions}</div>}
    </section>
  );
}

export function Segmented({ value, options, onChange, label }: { value: string; options: { id: string; label: string }[]; onChange: (id: string) => void; label: string }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} className={value === o.id ? "selected" : ""} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  );
}

export function DataTable({ columns, rows, onOpen }: {
  columns: string[];
  rows: { id: string; cells: ReactNode[]; drawer?: ReactNode }[];
  onOpen?: (id: string) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="data-table-wrap">
      <table className="data-table">
        <thead><tr>{columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => {
            const expanded = open === r.id;
            return (
              <Fragment key={r.id}>
                <tr>
                  {r.cells.map((cell, i) => <td key={i}>{cell}</td>)}
                  <td>
                    <button type="button" aria-expanded={expanded} onClick={() => { setOpen(expanded ? null : r.id); onOpen?.(r.id); }} onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(expanded ? null : r.id); }
                    }}>Details</button>
                  </td>
                </tr>
                {expanded && r.drawer && <tr className="row-drawer"><td colSpan={columns.length + 1}>{r.drawer}</td></tr>}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function EmptyState({ title, text }: { title: string; text: string }) {
  return <div className="empty" role="status"><h2>{title}</h2><p>{text}</p></div>;
}

export function Footnotes({ items }: { items: string[] }) {
  return (
    <ol className="footnotes">
      {items.map((item) => <li key={item}>{item}</li>)}
    </ol>
  );
}

export function moneyOrBlank(value: number, suspect: boolean): string {
  return suspect ? "" : signedUsd(value);
}

export function usdOrBlank(value: number, suspect: boolean): string {
  return suspect ? "" : usd(value);
}

export function useDetailMode(): ["simple" | "pro", (next: "simple" | "pro") => void] {
  const [mode, setMode] = useState<"simple" | "pro">("simple");
  useEffect(() => {
    try {
      const saved = localStorage.getItem("filing-watch-detail");
      if (saved === "pro" || saved === "simple") setMode(saved);
    } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    document.documentElement.dataset.detail = mode;
    try { localStorage.setItem("filing-watch-detail", mode); } catch { /* ignore */ }
  }, [mode]);
  return [mode, setMode];
}

export function DetailToggle() {
  const [mode, setMode] = useDetailMode();
  const id = useId();
  return (
    <div className="segmented" role="group" aria-labelledby={id}>
      <span id={id} className="sr-only">How much detail to show</span>
      <button type="button" aria-pressed={mode === "simple"} className={mode === "simple" ? "selected" : ""} onClick={() => setMode("simple")}>Simple</button>
      <button type="button" aria-pressed={mode === "pro"} className={mode === "pro" ? "selected" : ""} onClick={() => setMode("pro")}>Pro</button>
    </div>
  );
}

export function DebugGallery() {
  return (
    <section className="debug-gallery" data-testid="debug-ui">
      <h2>Component gallery</h2>
      <FundAvatar name="Third Point LLC" size={56} />
      <StockChip name="Name with no ticker map" cusip="67066G104" />
      <KpiCard label="Example" value={signedUsd(1_000_000)} series={[1, 2, 3]} />
      <DivergingBars rows={[{ id: "a", label: "Up", value: 2 }, { id: "b", label: "Down", value: -1, previous: -0.4 }]} />
      <Waterfall parts={[{ label: "New", value: 1 }, { label: "Exits", value: -2 }]} />
      <HeatGrid cells={[{ id: "t", label: "Technology", value: -5 }, { id: "i", label: "Industrials", value: 2 }]} />
      <EmptyState title="Nothing here" text="This gallery row is the empty state." />
    </section>
  );
}
