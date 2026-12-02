import { optionTag } from "@shared/labels";
import { useMemo, useState } from "react";
import { ExternalLink, Info } from "lucide-react";
import type { Exposure, Investor, OptionBook } from "@shared/schema";

const num = (n: number) => n.toLocaleString("en-US");
const usd = (n: number) =>
  n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(0)}K` : `$${n}`;
const quarter = (s: string) => `Q${Math.ceil(Number(s.slice(5, 7)) / 3)} ${s.slice(0, 4)}`;
const tone = (label: string) =>
  /^Calls added|^Calls increased|^Puts closed|^Puts reduced/.test(label) ? "up" : /^Puts added|^Puts increased/.test(label) ? "neutral" : "down";

export function ExposureLine({ exposure, compact }: { exposure: { previous: Exposure; current: Exposure }; compact?: boolean }) {
  const { previous: p, current: c } = exposure;
  const part = (e: Exposure) => `${num(e.shares)} sh${e.calls ? ` + ${num(e.calls)} calls` : ""}${e.puts ? ` − ${num(e.puts)} puts` : ""}`;
  if (compact)
    return (
      <p className="exposure-line" data-testid="exposure-line">
        Reported long underlying (heuristic; shares + calls − puts): <strong>{num(p.net)}</strong> → <strong>{num(c.net)}</strong>
      </p>
    );
  return (
    <div className="exposure-box" data-testid="exposure-box">
      <h3>Reported long underlying (heuristic)</h3>
      <div className="exposure-grid">
        <span>Before</span><span>{part(p)}</span><strong>{num(p.net)}</strong>
        <span>Now</span><span>{part(c)}</span><strong>{num(c.net)}</strong>
      </div>
      <p className="fine">Shares + call underlying − put underlying, as reported. Option rows count underlying shares, not delta or premium. Written options and short positions aren't reported on a 13F, so true net exposure can differ.</p>
    </div>
  );
}

export function OptionsView({ books, investors, onOpenDossier }: { books: OptionBook[]; investors: Investor[]; onOpenDossier?: (id: string) => void }) {
  const [showHighVolume, setShowHighVolume] = useState(false);
  const [type, setType] = useState("All");
  const active = useMemo(() => new Map(investors.filter((i) => !i.paused && !i.muted && !i.removed).map((i) => [i.id, i])), [investors]);
  const visible = books.filter((b) => active.has(b.investorId) && (showHighVolume || !b.highVolume));
  const hidden = books.filter((b) => active.has(b.investorId) && b.highVolume);
  const moves = visible
    .flatMap((b) => b.moves)
    .filter((m) => type === "All" || m.type === type)
    .sort((a, b) => Number(books.find((x) => x.investorId === a.investorId)?.highVolume) - Number(books.find((x) => x.investorId === b.investorId)?.highVolume) || Math.max(b.valueAfter, b.valueBefore) - Math.max(a.valueAfter, a.valueBefore));
  return (
    <section className="options-view">
      <div className="disclosure-note">
        <Info size={17} />
        <p>
          A drop in options isn't the same as selling the stock. Funds close calls to reduce leverage and buy puts to hedge. Each line below is the
          quarter-over-quarter change in reported calls or puts, measured in underlying shares. Written options and shorts aren't on a 13F.
        </p>
      </div>
      <div className="options-books">
        {visible.map((b) => (
          <article key={b.investorId} className="options-book" data-testid={`options-book-${b.investorId}`}>
            <strong>{active.get(b.investorId)?.name}</strong>
            <span>
              {b.lines ? <>{quarter(b.period)} · {num(b.lines)} option line{b.lines === 1 ? "" : "s"} · calls {usd(b.callValue)} · puts {usd(b.putValue)}</> : <>{quarter(b.period)} · no option lines now (had some in {quarter(b.previousPeriod)})</>}
            </span>
            {b.highVolume && <small>{b.note}</small>}
          </article>
        ))}
      </div>
      <div className="options-tools">
        <div className="move-tabs" role="tablist">
          {["All", "Call", "Put"].map((t) => (
            <button key={t} role="tab" aria-selected={type === t} className={type === t ? "selected" : ""} data-testid={`options-type-${t}`} onClick={() => setType(t)}>
              {t === "All" ? "All options" : `${t}s`}
            </button>
          ))}
        </div>
        {!!hidden.length && (
          <label className="hv-toggle">
            <input type="checkbox" data-testid="toggle-high-volume" checked={showHighVolume} onChange={(e) => setShowHighVolume(e.target.checked)} />
            Include high-volume books ({hidden.map((b) => active.get(b.investorId)?.name.split(" ").slice(-1)[0]).join(", ")})
          </label>
        )}
      </div>
      <div className="result-line">
        <span>{moves.length} option changes</span>
        <span>Largest first</span>
      </div>
      {moves.map((m) => (
        <article key={m.id} className="move-card option-card" data-testid={`option-${m.id}`}>
          <div className="move-top">
            <span className="investor-byline">
              {onOpenDossier ? (
                <button type="button" className="byline-link" onClick={() => onOpenDossier(m.investorId)}>{active.get(m.investorId)?.name}</button>
              ) : active.get(m.investorId)?.name}
              <span className="source-type">13F options</span>
            </span>
            <span className={`tag ${tone(m.label)}`} title={m.label} data-testid={`option-tag-${m.id}`}>{optionTag(m.label).text}</span>
            {optionTag(m.label).detail && <span className="tag neutral">{optionTag(m.label).detail}</span>}
          </div>
          <h2>{m.company}</h2>
          <div className="option-numbers">
            <span>
              {m.type}s: <strong>{num(m.previous)}</strong> → <strong>{num(m.current)}</strong> underlying sh
            </span>
            <span>
              Value {usd(m.valueBefore)} → {usd(m.valueAfter)}
            </span>
            <span>
              Shares held: {num(m.sharesBefore)} → {num(m.sharesAfter)}
            </span>
          </div>
          <div className="move-evidence">
            <span>
              {quarter(m.previousPeriod)} → {quarter(m.period)} · As of quarter-end {m.period} · Filed {m.filed}
            </span>
            <a href={m.url} target="_blank" rel="noopener noreferrer">
              13F filing <ExternalLink size={13} />
            </a>
          </div>
        </article>
      ))}
      {!moves.length && (
        <div className="empty">
          <h2>No option changes in this view</h2>
          <p>Most watched funds report few or no listed options. Turn on high-volume books to see Citadel and Point72.</p>
        </div>
      )}
      {visible.some((b) => b.truncated) && <p className="fine options-foot">High-volume books show their 60 largest changes; the full lists are in the filings.</p>}
    </section>
  );
}
