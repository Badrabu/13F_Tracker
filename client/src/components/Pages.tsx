// v1.12 Dossier (one 13F filer) and Name Check (one CUSIP). Read-only; built from stored 13F holdings.
import type { ReactNode } from "react";
import { ArrowRight, ExternalLink, Info } from "lucide-react";
import type { Coverage, DossierData, Investor, Move, NameCheckData, OptionBook, ResearchData, WorkspaceState } from "@shared/schema";
import { moveTag } from "@shared/labels";
import { FLOW_RULE, deltaKind, tradingFlow } from "@shared/delta";
import { SECTOR_SOURCE_LINE } from "@shared/sectors";
import { pairLabel, quarterLabel, seriesTable, signedUsd, type SeriesRow } from "@shared/charts";
import { moveId, nameStatus, qualifies } from "@shared/pages";
import { ChartFrame, DivergingBars, FlowLegend, LineSeries } from "./charts";

const num = (n: number) => n.toLocaleString("en-US");
const pct = (n: number) => `${n.toFixed(2)}%`;
const usd = (n: number) =>
  n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(0)}K` : `$${Math.round(n)}`;
const quarter = (s: string) => `Q${Math.ceil(Number(s.slice(5, 7)) / 3)} ${s.slice(0, 4)}`;
const edgar = (cik: string) => `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cik}&type=13F-HR&dateb=&owner=include&count=40`;

function Out({ url, children, testId }: { url: string; children: ReactNode; testId?: string }) {
  return (
    <a className="page-link" href={url} target="_blank" rel="noopener noreferrer" data-testid={testId}>
      {children} <ExternalLink size={13} aria-hidden="true" />
    </a>
  );
}
function Skeleton({ label }: { label: string }) {
  return (
    <div className="page-skeleton" role="status" aria-live="polite" data-testid="page-loading">
      <span className="sr-only">{label}</span>
      {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton-line" />)}
    </div>
  );
}
function Problem({ title, text, testId }: { title: string; text: string; testId: string }) {
  return (
    <div className="empty" data-testid={testId}>
      <Info size={22} aria-hidden="true" />
      <h2>{title}</h2>
      <p>{text}</p>
    </div>
  );
}
/** Reported quarter-end share counts per stored quarter. Not prices. */
export function Sparkline({ points, testId }: { points: { period: string; shares: number }[]; testId?: string }) {
  const w = 96, h = 28, max = Math.max(1, ...points.map((p) => p.shares));
  const xy = points.map((p, i) => [points.length === 1 ? w / 2 : (i / (points.length - 1)) * (w - 6) + 3, h - 3 - (p.shares / max) * (h - 6)]);
  const label = points.map((p) => `${quarter(p.period)} ${num(p.shares)}`).join(", ");
  return (
    <svg className="sparkline" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Reported shares: ${label}`} data-testid={testId}>
      <title>{`Reported shares: ${label}`}</title>
      <polyline points={xy.map((p) => p.join(",")).join(" ")} fill="none" stroke="var(--blue)" strokeWidth="1.75" />
      {xy.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.25" fill={points[i].shares ? "var(--blue)" : "var(--surface)"} stroke="var(--blue)" strokeWidth="1.25" />)}
    </svg>
  );
}

export function DossierView({ d, loading, failed, data, state, investor, coverage, book, onOpenMove, onOpenName, onMoves, onOptions }: {
  d?: DossierData; loading: boolean; failed?: string; data: ResearchData; state?: WorkspaceState; investor?: Investor; coverage?: Coverage; book?: OptionBook;
  onOpenMove: (m: Move, el: HTMLElement) => void; onOpenName: (cusip: string) => void; onMoves: () => void; onOptions: () => void;
}) {
  if (loading && !d) return <Skeleton label="Loading this filer's holdings" />;
  if (failed && !d) return <Problem testId="dossier-missing" title="No Dossier for this filer" text={failed} />;
  if (!d) return <Skeleton label="Loading this filer's holdings" />;
  const moves = state ? data.moves.filter((m) => m.investorId === d.id && qualifies(m, state.settings) && !state.mutedSecurities.includes(m.cusip)).sort((a, b) => b.relevance - a.relevance) : [];
  const maxW = Math.max(1, ...d.top.map((t) => Math.max(t.weight, t.previousWeight)));
  const statusNote = coverage && coverage.status !== "Compared" ? coverage.reason : d.error;
  return (
    <div className="page-grid" data-testid="dossier">
      <div className="page-main">
        <section className="page-card dossier-facts" aria-label="Filer details">
          <dl>
            <div><dt>Reporting entity</dt><dd data-testid="dossier-entity">{d.name}</dd></div>
            <div><dt>Manager</dt><dd>{investor ? `${investor.name}${investor.firm && investor.firm !== d.name ? ` · ${investor.firm}` : ""}` : "—"}</dd></div>
            <div><dt>CIK</dt><dd className="mono" data-testid="dossier-cik">{d.cik}</dd></div>
            <div><dt>Latest 13F filed</dt><dd>{d.quarters[0] ? `${d.quarters[0].filed} (${quarter(d.quarters[0].period)})` : "—"}</dd></div>
            <div><dt>Showing</dt><dd data-testid="dossier-showing">{d.shownPeriod ? `${quarter(d.shownPeriod)}${d.previousPeriod ? ` vs ${quarter(d.previousPeriod)}` : ""}` : "—"}</dd></div>
            <div><dt>Share book</dt><dd>{d.positions ? `${num(d.positions)} positions · ${usd(d.totalValue)}` : "—"}</dd></div>
          </dl>
          <div className="page-links">
            <Out url={edgar(d.cik)} testId="dossier-edgar">EDGAR filings</Out>
            {d.url && <Out url={d.url} testId="dossier-filing">{d.shownPeriod ? `${quarter(d.shownPeriod)} 13F filing` : "13F filing"}</Out>}
          </div>
          {statusNote && <p className="page-note" data-testid="dossier-status"><Info size={14} aria-hidden="true" /> {statusNote}</p>}
          {!d.compared && !statusNote && d.shownPeriod && (
            <p className="page-note" data-testid="dossier-status"><Info size={14} aria-hidden="true" /> {`Awaiting ${quarter(data.period)} filing. Showing the latest quarter on file.`}</p>
          )}
        </section>

        <section className="page-card" aria-labelledby="top10-h">
          <div className="page-card-head">
            <h2 id="top10-h">Top 10 holdings</h2>
            <span>Share-book weight{d.shownPeriod ? ` · ${quarter(d.shownPeriod)}` : ""} · shares only, options excluded</span>
          </div>
          {d.top.length ? (
            <ol className="top-list" data-testid="dossier-top">
              {d.top.map((t) => (
                <li key={t.cusip} data-testid={`top-${t.cusip}`}>
                  <span className="top-rank">{t.rank}</span>
                  <div className="top-name">
                    <button type="button" className="link-button" onClick={() => onOpenName(t.cusip)} data-testid={`top-name-${t.cusip}`}>{t.company}</button>
                    <small>{t.securityClass} · CUSIP <span className="mono">{t.cusip}</span></small>
                    <div className="weight-track" aria-hidden="true">
                      <div className="weight-fill" style={{ width: `${(t.weight / maxW) * 100}%` }} />
                      {d.previousPeriod && <div className="weight-was" style={{ left: `${(t.previousWeight / maxW) * 100}%` }} />}
                    </div>
                  </div>
                  <div className="top-nums">
                    <strong>{pct(t.weight)}</strong>
                    {d.previousPeriod && <small>{t.previousShares ? `was ${pct(t.previousWeight)}` : "new this quarter"}</small>}
                    <small>{num(t.shares)} sh · {usd(t.value)}</small>
                  </div>
                </li>
              ))}
            </ol>
          ) : <p className="page-empty">No complete share book on file for this filer.</p>}
          {d.previousPeriod && <p className="page-fine"><span className="was-key" aria-hidden="true" /> Marker shows the {quarter(d.previousPeriod)} weight. Weights are each position's reported value over the reported share book, not the whole portfolio.</p>}
        </section>

        <section className="page-card" aria-labelledby="dmoves-h">
          <div className="page-card-head">
            <h2 id="dmoves-h">This quarter's moves</h2>
            <span>{moves.length} meet your rules</span>
          </div>
          {moves.length ? (
            <ul className="dossier-moves" data-testid="dossier-moves">
              {moves.slice(0, 12).map((m) => (
                <li key={m.id}>
                  <span className={`tag ${["Addition", "New position"].includes(m.kind) ? "up" : "down"}`} title={m.label || m.kind}>{moveTag(m).text}</span>
                  <button type="button" className="link-button" onClick={e => onOpenMove(m,e.currentTarget)} data-testid={`dmove-${m.id}`}>{m.company}</button>
                  <small>{num(m.previous)} → {num(m.current)} sh · weight {pct(m.weightBefore)} → {pct(m.weightAfter)}</small>
                </li>
              ))}
            </ul>
          ) : <p className="page-empty">No moves meet your thresholds for this filer in {quarter(data.period)}.</p>}
          <button type="button" className="text-link" onClick={onMoves} data-testid="dossier-open-moves">
            {moves.length > 12 ? `See all ${moves.length} in The Moves` : "Open in The Moves"} <ArrowRight size={15} />
          </button>
        </section>
      </div>

      <aside className="page-rail">
        <section className="rail-section" aria-labelledby="dopt-h">
          <h2 id="dopt-h">Options</h2>
          {book ? (
            <p data-testid="dossier-options">
              {quarter(book.period)}: {book.lines} option line{book.lines === 1 ? "" : "s"} · calls {usd(book.callValue)} · puts {usd(book.putValue)}. {book.moves.length} option change{book.moves.length === 1 ? "" : "s"} vs {quarter(book.previousPeriod)}.
            </p>
          ) : <p data-testid="dossier-options">No call or put lines reported in the compared quarters.</p>}
          <p className="fine">Kept apart from shares: closing calls or buying puts isn't the same as selling the stock.</p>
          <button type="button" className="text-link" onClick={onOptions} data-testid="dossier-open-options">Open The Options Book <ArrowRight size={15} /></button>
        </section>
        <section className="rail-section" aria-labelledby="dq-h">
          <h2 id="dq-h">Retained quarters</h2>
          <ul className="quarter-list" data-testid="dossier-quarters">
            {d.quarters.map((q) => (
              <li key={q.period}>
                <Out url={q.url}>{quarter(q.period)} · filed {q.filed}</Out>
                <small>{num(q.positions)} positions · {usd(q.totalValue)} · {q.optionLines} option rows{q.amended ? " · amended" : ""}</small>
              </li>
            ))}
          </ul>
          <p className="fine">Only the latest quarters are kept here. Older filings are on <a href={edgar(d.cik)} target="_blank" rel="noopener noreferrer">SEC EDGAR</a>.</p>
        </section>
      </aside>
    </div>
  );
}

function NameCharts({ rows }: { rows: { r: NameCheckData["rows"][number]; who?: Investor }[] }) {
  const periods = [...new Set(rows.flatMap((x) => x.r.history.map((h) => h.period)))].sort();
  const pairs = periods.slice(1).map((period, i) => ({ period, previous: periods[i]! }));
  const flow = pairs.map((pair) => {
    let value = 0, valueChange = 0;
    const movers: { name: string; kind: string; shares: string; flow: number }[] = [];
    for (const { r, who } of rows) {
      const a = r.history.find((h) => h.period === pair.previous);
      const b = r.history.find((h) => h.period === pair.period);
      if (!a || !b) continue;
      const f = tradingFlow(a.shares, b.shares, a.value, b.value);
      value += f;
      valueChange += b.value - a.value;
      if (a.shares !== b.shares) movers.push({ name: who?.name || r.investorId, kind: deltaKind(a.shares, b.shares), shares: `${num(a.shares)} → ${num(b.shares)}`, flow: f });
    }
    movers.sort((a, z) => Math.abs(z.flow) - Math.abs(a.flow));
    return { ...pair, value, valueChange, movers };
  });
  const shareSeries = rows.map((x) => ({ key: x.r.investorId, name: x.who?.name || x.r.investorId }));
  const shareRows: SeriesRow[] = periods.map((period) => {
    const row: SeriesRow = { label: quarterLabel(period), context: "Reported quarter-end shares, not a price. SEC 13F." };
    for (const { r } of rows) {
      const h = r.history.find((p) => p.period === period);
      if (h) row[r.investorId] = h.shares;
    }
    return row;
  });
  return (
    <>
      <ChartFrame title="Net estimated flow for this CUSIP" headingLevel={2} unit="USD, implied 13F prices, funds in this view"
        legend={<FlowLegend />}
        state={flow.length ? "ready" : "empty"}
        stateText="This CUSIP needs two retained quarters in this view before a flow can be summed."
        table={seriesTable("Net estimated flow by quarter", "Quarter", [{ key: "flow", name: "Implied 13F price flow" }, { key: "valueChange", name: "Reported value change (includes price movement)" }], flow.map((f) => ({ label: pairLabel(f.period, f.previous), flow: f.value, valueChange: f.valueChange })), signedUsd)}
        note={<>The bar is the sum of implied-13F-price flow across the funds in this view. {FLOW_RULE} Options are not included.</>}
        testId="name-flow-chart">
        <DivergingBars testId="name-flow-bars" data={flow.map((f) => ({
          key: f.period, label: pairLabel(f.period, f.previous), value: f.value,
          sub: `Reported value change ${signedUsd(f.valueChange)}, includes price movement`,
          context: `${rows.length} funds in this view · SEC 13F`,
        }))} />
      </ChartFrame>

      <ChartFrame title="Reported shares by fund" unit="Shares, quarter-end, not a price"
        state={shareRows.length ? "ready" : "empty"}
        table={seriesTable("Reported quarter-end shares by fund", "Quarter", shareSeries, shareRows, (n) => num(n))}
        note="Each line is one fund's reported share count. A dash pattern repeats when there are more funds than colors, and the table has every number."
        testId="name-shares-chart">
        <LineSeries rows={shareRows} series={shareSeries} format={(n) => num(n)} context="Reported quarter-end shares. SEC 13F." testId="name-shares" />
      </ChartFrame>

      <section className="page-card" aria-labelledby="tl-h">
        <div className="page-card-head"><h2 id="tl-h">Who changed this name</h2><span>Filing history, not a trade tape</span></div>
        {flow.every((f) => f.movers.length === 0) ? <p className="page-empty" data-testid="name-timeline">No share count changed across the retained quarters in this view.</p> : (
          <div data-testid="name-timeline">
            {flow.filter((f) => f.movers.length).map((f) => (
              <div key={f.period} className="name-quarter">
                <h3>{pairLabel(f.period, f.previous)}</h3>
                <ul>
                  {f.movers.map((m) => (
                    <li key={m.name}><span>{m.name}</span><span>{m.kind} · {m.shares} sh</span><strong>{signedUsd(m.flow)}</strong></li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

export function NameCheckView({ n, loading, failed, data, state, scopedMap, investorMap, onOpenDossier, onOpenName, onOpenMove }: {
  n?: NameCheckData; loading: boolean; failed?: string; data: ResearchData; state?: WorkspaceState;
  scopedMap: Record<string, Investor>; investorMap: Record<string, Investor>;
  onOpenDossier: (id: string) => void; onOpenName: (cusip: string) => void; onOpenMove: (m: Move, el: HTMLElement) => void;
}) {
  if (loading && !n) return <Skeleton label="Checking who holds this security" />;
  if (failed && !n) return <Problem testId="name-missing" title="Can't check this name" text={failed} />;
  if (!n || !state) return <Skeleton label="Checking who holds this security" />;
  const moveById = new Map(data.moves.map((m) => [m.id, m]));
  const rows = n.rows
    .filter((r) => scopedMap[r.investorId] && !scopedMap[r.investorId].removed)
    .map((r) => {
      const move = moveById.get(moveId(r.investorId, n.cusip, r.period));
      return { r, move, status: nameStatus(r, move, state.settings), who: investorMap[r.investorId] };
    });
  const holders = rows.filter((x) => x.r.shares > 0).length;
  const options = rows.filter((x) => x.r.calls || x.r.puts || x.r.previousCalls || x.r.previousPuts);
  if (!rows.length)
    return (
      <Problem testId="name-empty" title="None of these funds report this CUSIP"
        text={`No fund in this view reports CUSIP ${n.cusip} in the retained quarters. Try The Floor, or check the CUSIP on SEC EDGAR.`} />
    );
  return (
    <div className="page-stack" data-testid="name-check">
      <section className="page-card name-summary">
        <dl>
          <div><dt>Issuer</dt><dd data-testid="name-company">{n.company || "—"}</dd></div>
          <div><dt>Class</dt><dd>{n.securityClass || "—"}</dd></div>
          <div><dt>CUSIP</dt><dd className="mono" data-testid="name-cusip">{n.cusip}</dd></div>
          <div><dt>Holding now</dt><dd data-testid="name-holders">{holders} of {rows.length} funds · {quarter(n.period)}</dd></div>
          <div><dt>Sector</dt><dd data-testid="name-sector">{n.sector.name}</dd></div>
        </dl>
        <p className="page-fine" data-testid="name-sector-source">{SECTOR_SOURCE_LINE} {n.sector.sic ? `SIC ${n.sector.sic}${n.sector.sicDescription ? `, ${n.sector.sicDescription}` : ""}, source ${n.sector.source}.` : (n.sector.note || "No SEC SIC found for this CUSIP.")}</p>
        <p className="page-fine">Matched by exact CUSIP, so other share classes are listed separately. No ticker is shown, because tickers aren't in 13F filings.</p>
      </section>

      <NameCharts rows={rows} />

      <section className="page-card" aria-labelledby="heat-h">
        <div className="page-card-head"><h2 id="heat-h">What each fund did</h2><span>Shares, {quarter(n.period)} vs prior quarter</span></div>
        <ul className="heat-row" data-testid="name-heat">
          {rows.map(({ r, status, who }) => (
            <li key={r.investorId}>
              <button type="button" className={`heat-chip ${status.tone}`} data-testid={`heat-${r.investorId}`} data-status={status.key} onClick={() => onOpenDossier(r.investorId)}>
                <strong>{who?.name || r.investorId}</strong>
                <span className={`tag ${status.tone}`}>{status.text}</span>
                {status.detail && <small>{status.detail}</small>}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="page-card" aria-labelledby="ev-h">
        <div className="page-card-head"><h2 id="ev-h">Evidence</h2><span>Reported quarter-end shares, not prices</span></div>
        <ul className="name-evidence" data-testid="name-evidence">
          {rows.map(({ r, move, who }) => (
            <li key={r.investorId} data-testid={`evidence-${r.investorId}`}>
              <div className="ne-who">
                <button type="button" className="link-button" onClick={() => onOpenDossier(r.investorId)}>{who?.name || r.investorId}</button>
                <small>{r.previousPeriod ? `${quarter(r.previousPeriod)} → ${quarter(r.period)}` : quarter(r.period)} · filed {r.filed}</small>
              </div>
              <div className="ne-nums">
                <span>Shares <strong>{num(r.previousShares)} → {num(r.shares)}</strong></span>
                <span>Weight <strong>{pct(r.previousWeight)} → {pct(r.weight)}</strong>{r.rank && r.shares ? ` · #${r.rank}` : ""}</span>
                <span>Value <strong>{usd(r.previousValue)} → {usd(r.value)}</strong></span>
                <span>Implied 13F price flow <strong data-testid={`flow-${r.investorId}`}>{r.flow == null ? "Not compared" : signedUsd(r.flow)}</strong></span>
              </div>
              <Sparkline points={r.history} testId={`spark-${r.investorId}`} />
              <div className="ne-links">
                <Out url={r.url}>13F filing</Out>
                {move && <button type="button" className="link-button" onClick={e => onOpenMove(move,e.currentTarget)} data-testid={`ne-evidence-${r.investorId}`}>View evidence</button>}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="page-card" aria-labelledby="nopt-h">
        <div className="page-card-head"><h2 id="nopt-h">Options at this CUSIP</h2><span>Calls and puts, separate from shares</span></div>
        {options.length ? (
          <ul className="name-options" data-testid="name-options">
            {options.map(({ r, who }) => (
              <li key={r.investorId}>
                <strong>{who?.name || r.investorId}</strong>
                <span>Calls {num(r.previousCalls)} → {num(r.calls)} underlying sh{r.callValue ? ` · ${usd(r.callValue)}` : ""}</span>
                <span>Puts {num(r.previousPuts)} → {num(r.puts)} underlying sh{r.putValue ? ` · ${usd(r.putValue)}` : ""}</span>
              </li>
            ))}
          </ul>
        ) : <p className="page-empty" data-testid="name-options">No call or put lines at this CUSIP for these funds.</p>}
      </section>

      {n.related.length > 0 && (
        <section className="page-card" aria-labelledby="rel-h">
          <div className="page-card-head"><h2 id="rel-h">Other classes of this issuer</h2><span>Same first six CUSIP characters, kept separate</span></div>
          <ul className="related-list" data-testid="name-related">
            {n.related.slice(0, 8).map((x) => (
              <li key={x.cusip}>
                <button type="button" className="link-button" onClick={() => onOpenName(x.cusip)}>{x.company} · {x.securityClass}</button>
                <small><span className="mono">{x.cusip}</span> · {x.funds} fund{x.funds === 1 ? "" : "s"} (all retained data)</small>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
