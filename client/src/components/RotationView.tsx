// Sector map (#/rotation): estimated trading flow by SIC-derived sector among the funds in view.
// Takes the precomputed /api/rotation aggregate only; the share books never reach the browser.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ExternalLink, Info } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import type { Investor } from "@shared/schema";
import { coverageBoth, coverageLine, heatColumnsOldestFirst, quadrantPoints, type RotationData } from "@shared/rotation";
import { FLOW_RULE } from "@shared/delta";
import { FUNDS, LOW_COVERAGE, UNCLASSIFIED } from "@shared/sectors";
import { chartCsv, divergingTable, formatMoneyTriplet, heatTable, pairLabel, pct1, quarterLabel, signedUsd, toneOf, toneWord, usd, type DivergingDatum } from "@shared/charts";
import { parseRoute, routeHash } from "@/lib/routes";
import { ChartFrame } from "./charts";
import { AnatomyLegend, FlowAnatomy } from "./viz/FlowAnatomy";
import { QuarterTrails, TrailsLegend } from "./viz/QuarterTrails";
import { Footnotes, KpiCard, Segmented, Waterfall } from "./ui/desk";

export const ROTATION_SUBTITLE = "Estimated trading flow among funds you follow, from quarter-end share-count changes. Sectors are SIC-derived (SEC), not GICS. 13F is not a trade feed.";
const nameOf = (m: Record<string, Investor>, id: string) => m[id]?.name || id;

export function RotationView({ scope, period, deskKey, investorMap, onOpenName, onOpenDossier }: {
  scope: "desk" | "floor"; period?: string; deskKey: string; investorMap: Record<string, Investor>;
  onOpenName: (cusip: string) => void; onOpenDossier: (id: string) => void;
}) {
  const initial = parseRoute(typeof window === "undefined" ? "" : window.location.hash);
  const [sector, setSector] = useState<string | undefined>(initial.sector);
  const [showPartial, setShowPartial] = useState(false);
  const [mode, setMode] = useState<"bars" | "heat" | "quad">(initial.rotationView || "bars");
  const [level, setLevel] = useState<"story" | "chart" | "data">("story");
  const [exitsOnly, setExitsOnly] = useState(false);
  const [flowMode, setFlowMode] = useState<"usd" | "rel">("usd");
  const [fund, setFund] = useState(initial.fund || "");
  const q = useQuery<RotationData>({
    queryKey: ["/api/rotation", scope, period, fund, scope === "desk" ? deskKey : ""],
    queryFn: async () => {
      const qs = new URLSearchParams({ scope });
      if (period) qs.set("period", period);
      if (fund) qs.set("fund", fund);
      const pending = apiRequest("GET", `/api/rotation?${qs}`).then((r) => r.json());
      const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("The sector map did not respond in time.")), 8000));
      return Promise.race([pending, timeout]);
    },
    placeholderData: (prev) => prev,
  });
  const detail = useQuery<RotationData>({
    queryKey: ["/api/rotation", scope, period, fund, sector, "positions"],
    enabled: !!sector,
    queryFn: async () => {
      const qs = new URLSearchParams({ scope, sector: sector! });
      if (period) qs.set("period", period);
      if (fund) qs.set("fund", fund);
      const pending = apiRequest("GET", `/api/rotation?${qs}`).then((r) => r.json());
      const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Positions did not respond in time.")), 8000));
      return Promise.race([pending, timeout]);
    },
  });
  const d = q.data;
  if (q.isError && !d) return <p className="chart-state" role="alert" data-testid="rotation-error">Couldn't load the Sector map. The filings on file are unchanged; try again.</p>;
  if (!d) return <ChartFrame title="Net estimated trading flow by sector" unit="USD" state="loading" testId="rotation-chart" />;

  const compared = d.filers.length;
  const pair = pairLabel(d.period, d.previousPeriod);
  const filed = [...new Set(d.filers.map((f) => f.filed))].sort();
  const filedText = filed.length ? (filed.length === 1 ? `filed ${filed[0]}` : `filed ${filed[0]} to ${filed[filed.length - 1]}`) : "";
  const data: DivergingDatum[] = d.sectors.map((s) => ({
    key: s.id, label: s.name, value: s.flow,
    sub: `New ${signedUsd(s.opened)} · Full exits ${signedUsd(s.exited)} · Added ${signedUsd(s.added)} · Trimmed ${signedUsd(s.trimmed)} · ${pct1(s.weight)} of this quarter`,
    context: `${pair} · ${compared} funds · ${filedText} · SEC 13F. Reported value ${usd(s.valueBefore)} → ${usd(s.valueAfter)} (${signedUsd(s.valueChange)}, includes price movement).`,
  }));
  const sel = d.sectors.find((s) => s.id === sector);
  const low = d.lowCoverage;
  const trip = formatMoneyTriplet(d.totals.buys, d.totals.sells);
  const unclassified = d.sectors.find((s) => s.id === UNCLASSIFIED);
  function pickMode(next: "bars" | "heat" | "quad") {
    setMode(next);
    const hash = routeHash("Rotation", "all", d!.period, scope, undefined, false, { rotationView: next, sector, fund: fund || undefined });
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${hash}`);
  }

  return (
    <div className="page-stack" data-testid="rotation">
      <RotationStory d={d} level={level} onLevel={setLevel} onPick={setSector} investorMap={investorMap} />

      {compared === 0 && d.notCompared.length === 0 ? (
        <section className="page-card" data-testid="rotation-empty">
          <h2>No 13F funds in this view</h2>
          <p>The Sector map counts 13F filers you follow. Follow a fund, or switch to The Floor for the starter set.</p>
        </section>
      ) : compared === 0 ? (
        <section className="page-card" data-testid="rotation-not-compared">
          <h2>No compared quarter for this view</h2>
          <p>The Sector map needs two complete 13F quarters for the same fund. None of the funds in view has both for {d.period ? quarterLabel(d.period) : "the selected quarter"}.</p>
          <NotCompared d={d} investorMap={investorMap} onOpenDossier={onOpenDossier} open />
        </section>
      ) : (
        <>
          <section className="page-card rotation-summary" aria-label="Sector map summary">
            <div className="filter-row">
              <div className="scope-toggle" role="group" aria-label="Sector map view">
                {(["bars", "heat", "quad"] as const).map((m) => (
                  <button key={m} type="button" className={mode === m ? "selected" : ""} aria-pressed={mode === m} onClick={() => pickMode(m)}>{m === "bars" ? "Anatomy" : m === "heat" ? "Trends" : "Quadrant"}</button>
                ))}
              </div>
              <label>One fund
                <select aria-label="Limit the sector map to one fund" value={fund} onChange={(e) => setFund(e.target.value)}>
                  <option value="">All funds in this scope ({compared})</option>
                  {d.filers.map((f) => <option key={f.investorId} value={f.investorId}>{nameOf(investorMap, f.investorId)}</option>)}
                </select>
              </label>
              <button type="button" className="button" onClick={() => downloadCsv(d, pair)}>Download CSV</button>
            </div>
            <dl>
              <div><dt>Compared</dt><dd data-testid="rotation-pair">{pair}</dd></div>
              <div><dt>Funds</dt><dd data-testid="rotation-funds">{compared}{d.notCompared.length ? ` of ${compared + d.notCompared.length}` : ""}</dd></div>
              <div><dt>Net estimated flow</dt><dd className={`flow-${toneOf(d.totals.flow)}`} data-testid="rotation-net">{trip.net}</dd></div>
              <div><dt>Gross buys / sells</dt><dd data-testid="rotation-buys-sells">{trip.buys} / {trip.sells}</dd></div>
            </dl>
            {trip.footnote && <p className="page-fine" data-testid="rotation-footnote">Figures are rounded separately; exact values are in the table.</p>}
            <p className={`rotation-coverage${low ? " low" : ""}`} data-testid="rotation-coverage" data-percent={d.coverage.percent.toFixed(1)}>{coverageLine(d.coverage.percent)}</p>
            <p className="page-fine" data-testid="rotation-coverage-both">{coverageBoth(d.coverage.percent, d.coverage.priorPercent)}</p>
            <p className="page-fine">{filedText ? `${filedText[0].toUpperCase()}${filedText.slice(1)} · ` : ""}Reported value {usd(d.totals.valueBefore)} → {usd(d.totals.valueAfter)} ({signedUsd(d.totals.valueChange)}, includes price movement).</p>
            {unclassified && (
              <p className="page-fine" data-testid="unclassified-note">
                <Info size={14} aria-hidden="true" /> These are names we cannot map to an SEC industry code (private companies, foreign shares, unmapped issuers). They are {pct1(unclassified.weight)} of what the funds hold now
                {d.totals.valueBefore ? `, and ${pct1(d.totals.valueBefore ? (unclassified.valueBefore / d.totals.valueBefore) * 100 : 0)} of last quarter's value` : ""}. The {signedUsd(unclassified.flow)} includes names that were sold out completely this quarter, so they no longer count in the {pct1(unclassified.weight)}.
                {" "}New {signedUsd(unclassified.opened)} · Full exits {signedUsd(unclassified.exited)} · Added {signedUsd(unclassified.added)} · Trimmed {signedUsd(unclassified.trimmed)}.
                <button type="button" className="link-button" onClick={() => { setSector(UNCLASSIFIED); setExitsOnly(true); }}>Why is this large?</button>
              </p>
            )}
          </section>

          {low && (
            <section className="page-card rotation-low" role="note" data-testid="rotation-low-coverage">
              <h2><AlertTriangle size={18} aria-hidden="true" /> Low sector coverage</h2>
              <p>Only {pct1(d.coverage.percent)} of the share-book value in view has an SEC SIC code, below the {LOW_COVERAGE}% this map needs to say much. Most of the flow lands in Unclassified, so read sector bars as partial.</p>
              {!showPartial && <button type="button" className="button" onClick={() => setShowPartial(true)} data-testid="rotation-show-partial">Show the partial map</button>}
            </section>
          )}

          {(!low || showPartial) && mode === "bars" && (
            <ChartFrame
              title="Net estimated trading flow by sector" headingLevel={2}
              unit={`USD, ${pair}, implied 13F prices`}
              legend={<AnatomyLegend pips />}
              table={divergingTable(`Net estimated trading flow by sector, ${pair}`, "Net flow", data)}
              state={data.length ? "ready" : "empty"}
              stateText="These funds report no share positions for this pair."
              note={<>Select a sector to see the positions behind it. {FLOW_RULE}</>}
              testId="rotation-chart"
            >
              <div className="viz-toolbar">
                <div className="viz-toggle" role="group" aria-label="Bar scale">
                  <button type="button" aria-pressed={flowMode === "usd"} onClick={() => setFlowMode("usd")}>Dollars</button>
                  <button type="button" aria-pressed={flowMode === "rel"} onClick={() => setFlowMode("rel")}>% of sector value</button>
                </div>
                <span className="page-fine">{flowMode === "usd" ? "Bars show gross buying and selling; the marker is the net." : "Same bars as a share of each sector's prior value, so small sectors can stand out."}</span>
              </div>
              <FlowAnatomy
                rows={d.sectors.map((x) => ({ key: x.id, label: x.name, flow: x.flow, opened: x.opened, added: x.added, trimmed: x.trimmed, exited: x.exited, valueBefore: x.valueBefore, fundsBuying: x.fundsBuying, fundsSelling: x.fundsSelling }))}
                fundCount={compared} mode={flowMode} selected={sector} onSelect={(k) => setSector(k === sector ? undefined : k)} testId="rotation-bars"
              />
            </ChartFrame>
          )}

          {(!low || showPartial) && mode === "heat" && d.history.length > 0 && <Heat d={d} onSelect={setSector} />}
          {(!low || showPartial) && mode === "quad" && <Quadrant d={d} onSelect={setSector} />}

          {sector && (
            <section className="page-card rotation-detail" aria-labelledby="rot-detail-h" data-testid="rotation-detail" data-sector={sector}>
              <div className="page-card-head">
                <h2 id="rot-detail-h">{sel?.name || "Sector"}</h2>
                <span>{pair} · net {signedUsd(sel?.flow || 0)}{sel ? ` · reported value change ${signedUsd(sel.valueChange)}, includes price movement` : ""}</span>
                <button type="button" className="link-button" onClick={() => setSector(undefined)}>Close</button>
              </div>
              {sector === UNCLASSIFIED && <p className="page-fine">No SEC SIC code was found for these CUSIPs, or the issuer isn't an SEC registrant. They still count in every total. {exitsOnly ? "Showing full exits only." : ""}</p>}
              {sector === FUNDS && <p className="page-fine">ETFs and other funds are shown apart from sectors because their holdings are many industries at once.</p>}
              {detail.isError ? (
                <p className="chart-state" role="alert" data-testid="rotation-detail-error">Couldn't load the positions in this sector. The sector totals above are unchanged.</p>
              ) : !detail.data?.constituents || detail.data.constituents.sector !== sector ? (
                <div className="chart-state" role="status"><span className="sr-only">Loading positions</span><div className="skeleton-line" /><div className="skeleton-line" /></div>
              ) : detail.data.constituents.rows.length === 0 ? (
                <p className="chart-state" data-testid="rotation-detail-empty">No share counts changed in this sector for this pair.</p>
              ) : (
                <>
                  <ul className="rot-list" data-testid="rotation-constituents">
                    {(exitsOnly && sector === UNCLASSIFIED ? detail.data.constituents.rows.filter((c) => c.funds.some((f) => f.kind === "Full exit")) : detail.data.constituents.rows).map((c) => (
                      <li key={c.cusip} data-testid={`rot-row-${c.cusip}`}>
                        <div className="rot-main">
                          <button type="button" className="link-button" onClick={() => onOpenName(c.cusip)}>{c.company || c.cusip}</button>
                          <small className="mono">{c.cusip}{c.securityClass ? ` · ${c.securityClass}` : ""}</small>
                        </div>
                        <div className="rot-nums">
                          <strong className={`flow-${toneOf(c.flow)}`} aria-label={`${signedUsd(c.flow)}, ${toneWord(c.flow)}`}>{c.flow > 0 ? "▲" : c.flow < 0 ? "▼" : "•"} {signedUsd(c.flow)}</strong>
                          <span>{c.added} added · {c.cut} cut</span>
                        </div>
                        <details className="rot-funds">
                          <summary>Funds ({c.funds.length})</summary>
                          <ul>
                            {c.funds.map((f) => (
                              <li key={f.investorId}>
                                <button type="button" className="link-button" onClick={() => onOpenDossier(f.investorId)}>{nameOf(investorMap, f.investorId)}</button>
                                <span>{f.kind} · {f.sharesBefore.toLocaleString("en-US")} → {f.sharesAfter.toLocaleString("en-US")} sh · {signedUsd(f.flow)}</span>
                              </li>
                            ))}
                          </ul>
                        </details>
                      </li>
                    ))}
                  </ul>
                  {detail.data.constituents.more > 0 && <p className="page-fine" data-testid="rotation-more">{detail.data.constituents.more} smaller changed positions in this sector aren't listed. They are included in the sector total.</p>}
                </>
              )}
            </section>
          )}

          <details className="page-card rotation-sources" data-testid="rotation-sources">
            <summary>Filings used ({compared})</summary>
            <ul>
              {d.filers.map((f) => (
                <li key={f.investorId}>
                  <button type="button" className="link-button" onClick={() => onOpenDossier(f.investorId)}>{nameOf(investorMap, f.investorId)}</button>
                  <span>{pairLabel(f.period, f.previousPeriod)} · filed {f.filed}</span>
                  {f.url && <a href={f.url} target="_blank" rel="noreferrer">SEC filing <ExternalLink size={13} aria-hidden="true" /></a>}
                </li>
              ))}
            </ul>
          </details>
          {d.notCompared.length > 0 && <NotCompared d={d} investorMap={investorMap} onOpenDossier={onOpenDossier} />}
        </>
      )}
    </div>
  );
}

function downloadCsv(d: RotationData, pair: string) {
  const table = {
    caption: `Sector rotation ${pair}`,
    columns: ["Sector", "Flow USD", "Buys USD", "Sells USD", "New USD", "Full exits USD", "Added USD", "Trimmed USD", "Value before USD", "Value after USD"],
    rows: d.sectors.map((s) => [s.name, String(s.flow), String(s.buys), String(s.sells), String(s.opened), String(s.exited), String(s.added), String(s.trimmed), String(s.valueBefore), String(s.valueAfter)]),
  };
  const blob = new Blob([chartCsv(table)], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `filing-watch_sector-rotation_${pair.replace(/\s+/g, "-")}_${d.scope}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

function Quadrant({ d, onSelect }: { d: RotationData; onSelect: (s: string) => void }) {
  const { plotted, aside } = quadrantPoints(d.sectors);
  return (
    <section className="page-card" data-testid="rotation-quadrant">
      <h2>Weight and flow rate</h2>
      <p className="page-fine">The horizontal axis is net estimated flow as a share of the sector's prior value. The vertical axis is the change in the sector's share of the book, in percentage points. Funds and ETPs and Unclassified stay in the totals and off this chart.</p>
      <ul className="rot-list">
        <li>Buying and growing</li>
        <li>Selling but growing (prices rose)</li>
        <li>Buying but shrinking (prices fell)</li>
        <li>Selling and shrinking</li>
      </ul>
      <ul className="rot-list">
        {plotted.map((p) => (
          <li key={p.id}>
            <button type="button" className="link-button" onClick={() => onSelect(p.id)}>{p.name}</button>
            <span>{pct1(p.weight)} of value · {p.rate == null ? "rate not available" : `${p.rate.toFixed(1)}% flow rate`}</span>
          </li>
        ))}
      </ul>
      {aside.length > 0 && <p className="page-fine">Shown apart: {aside.map((s) => s.name).join(", ")}.</p>}
    </section>
  );
}

function Heat({ d, onSelect }: { d: RotationData; onSelect: (s: string) => void }) {
  const cols = heatColumnsOldestFirst(d.history).map((h) => ({ key: h.period, label: pairLabel(h.period, h.previousPeriod), context: `${h.funds} funds compared` }));
  const rows = d.sectors.map((s) => ({ key: s.id, label: s.name }));
  const cells = d.history.flatMap((h) => Object.entries(h.sectors).map(([row, value]) => ({ row, col: h.period, value })));
  return (
    <ChartFrame title="Net flow by quarter" unit="USD, implied 13F prices, same funds" legend={<TrailsLegend />}
      table={heatTable("Net estimated trading flow by sector and quarter", rows, cols, cells)}
      note="Each column compares a quarter with the one before it. A fund appears only in columns where both quarters are on file." testId="rotation-heat">
      <QuarterTrails rows={rows} cols={cols} cells={cells} onSelect={onSelect} testId="rotation-heat-grid" />
    </ChartFrame>
  );
}

function RotationStory({ d, level, onLevel, onPick, investorMap }: {
  d: RotationData; level: "story" | "chart" | "data"; onLevel: (level: "story" | "chart" | "data") => void; onPick: (id: string) => void;
  investorMap: Record<string, Investor>;
}) {
  const sectors = d.sectors.filter((s) => s.id !== UNCLASSIFIED && s.id !== FUNDS);
  const sold = [...sectors].filter((s) => s.flow < 0).sort((a, b) => a.flow - b.flow)[0];
  const bought = [...sectors].filter((s) => s.flow > 0).sort((a, b) => b.flow - a.flow)[0];
  const swing = [...sectors].sort((a, b) => Math.abs(b.flow) - Math.abs(a.flow))[0];
  const headline = sold && bought ? `Money left ${sold.name} and moved into ${bought.name}` : "Sector rotation";
  const drivers = (swing && d.sectorFunds?.[swing.id] || []).filter((r) => Math.abs(r.flow) >= 100_000_000).sort((a, b) => Math.abs(b.flow) - Math.abs(a.flow)).slice(0, 8);
  return (
    <section className="rotation-story" data-testid="rotation-story">
      <h2>{headline}</h2>
      <Segmented label="How to read the sector map" value={level} onChange={(id) => onLevel(id as "story" | "chart" | "data")} options={[{ id: "story", label: "Story" }, { id: "chart", label: "Chart" }, { id: "data", label: "Data" }]} />
      <div className="kpi-row">
        <KpiCard label="Net" value={`${d.totals.flow >= 0 ? "▲" : "▼"} ${signedUsd(d.totals.flow)}`} />
        <KpiCard label="Bought" value={`▲ ${signedUsd(d.totals.buys)}`} />
        <KpiCard label="Sold" value={`▼ ${signedUsd(-Math.abs(d.totals.sells))}`} />
        <KpiCard label="Classified" value={pct1(d.coverage.percent)} note={d.lowCoverage ? "Low coverage. The rest is Unclassified." : "The rest is Unclassified."} />
      </div>
      {level === "story" && swing && (
        <div className="home-hero-grid">
          <div>
            <h3>Inside {swing.name}</h3>
            <Waterfall parts={[
              { label: "New", value: swing.opened },
              { label: "Added", value: swing.added },
              { label: "Trimmed", value: swing.trimmed },
              { label: "Exits", value: swing.exited },
              { label: "Net", value: swing.flow },
            ]} />
          </div>
          <div>
            <h3>Moves of $100M or more</h3>
            {d.sectorFunds && drivers.length ? (
              <ul className="driver-list" data-testid="rotation-drivers">
                {drivers.map((r) => (
                  <li key={r.investorId}><button type="button" className="link-button" onClick={() => onPick(swing.id)}>{nameOf(investorMap, r.investorId)}</button> <span className={`num ${r.flow >= 0 ? "buy" : "sell"}`}>{r.flow >= 0 ? "▲" : "▼"} {signedUsd(r.flow)}</span></li>
                ))}
              </ul>
            ) : d.sectorFunds ? <p>No fund in {swing.name} moved $100 million or more.</p> : <p>Fund-level moves for {swing.name} are not on this payload yet.</p>}
          </div>
        </div>
      )}
      <Footnotes items={["Sectors are the issuer's SEC SIC code, not GICS.", FLOW_RULE, "The previous quarter is the dashed comparison on the chart when that pair is on file."]} />
    </section>
  );
}

function NotCompared({ d, investorMap, onOpenDossier, open }: { d: RotationData; investorMap: Record<string, Investor>; onOpenDossier: (id: string) => void; open?: boolean }) {
  return (
    <details className="page-card rotation-sources" data-testid="rotation-skipped" open={open}>
      <summary>Not compared ({d.notCompared.length})</summary>
      <ul>
        {d.notCompared.map((n) => (
          <li key={n.investorId}>
            <button type="button" className="link-button" onClick={() => onOpenDossier(n.investorId)}>{nameOf(investorMap, n.investorId)}</button>
            <span>{n.reason}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
