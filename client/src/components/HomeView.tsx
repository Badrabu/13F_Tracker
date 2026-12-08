import { lazy, Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { pct1, signedUsd, usd } from "@shared/charts";
import type { HomeCard } from "@shared/home";
import type { HomeDesk } from "@shared/home";
import { DebugGallery, Footnotes, FundAvatar, HeroInsight, KpiCard, Segmented, StockChip } from "./ui/desk";
import { AnatomyLegend, FlowAnatomy } from "./viz/FlowAnatomy";
import { playbooks } from "@shared/playbook";
import type { StockStat } from "@shared/stockStats";
const ConsensusBoard = lazy(() => import("./viz/ConsensusBoard").then((m) => ({ default: m.ConsensusBoard })));
const ConsensusLegend = lazy(() => import("./viz/ConsensusBoard").then((m) => ({ default: m.ConsensusLegend })));

export type HomePayload = {
  period: string;
  previousPeriod: string;
  title: string;
  sentence: string;
  fundCount: number;
  cards: HomeCard[];
  desk?: HomeDesk;
  notes?: HomeDesk["notes"];
};

const FLOW = "Estimated flow is the share-count change times the implied 13F price. A new position counts its current reported value. A full exit counts the prior reported value, as a negative. Continuing positions use the current implied price.";

export function HomeView({ period, scope, onScope }: { period: string; scope: string; onScope?: (scope: "desk" | "floor") => void }) {
  const home = useQuery<HomePayload>({
    queryKey: ["/api/home", period, scope],
    queryFn: async () => (await apiRequest("GET", `/api/home?scope=${scope}${period ? `&period=${encodeURIComponent(period)}` : ""}`)).json(),
  });
  const tracked = useQuery<{ filers: { state: string }[] }>({ queryKey: ["/api/tracked"], staleTime: 60_000 });
  const crowd = useQuery<{ in: StockStat[]; out: StockStat[] }>({
    queryKey: ["/api/crowd", period, scope],
    queryFn: async () => (await apiRequest("GET", `/api/crowd?scope=${scope}${period ? `&period=${encodeURIComponent(period)}` : ""}`)).json(),
  });
  const loaded = (tracked.data?.filers || []).filter((f) => f.state === "ready").length;
  const debug = import.meta.env.DEV && typeof window !== "undefined" && window.location.hash.includes("debug=ui");
  if (home.isLoading) return <p data-testid="home-loading">Reading the stored filings…</p>;
  if (home.isError || !home.data) return <p>This quarter's summary is not available. The filings pages are unchanged.</p>;
  const data = home.data;
  const desk = data.desk;
  const notes = desk?.notes || [];
  return (
    <section className="home-desk" data-testid="home-view">
      {debug && <DebugGallery />}
      <p className="eyebrow">{desk?.eyebrow || data.title}</p>
      <h1>{desk?.headline || data.title}</h1>
      <p className="lede">{desk?.sentence || data.sentence}</p>
      {scope === "floor" && loaded > 0 && (
        <p className="page-fine" data-testid="loaded-funds-note">
          {loaded} more funds are loaded. These Floor totals stay the original {data.fundCount}.{" "}
          <button type="button" className="text-link" data-testid="show-on-desk" onClick={() => onScope?.("desk")}>Show them on My Desk</button>
        </p>
      )}
      {onScope && (
        <Segmented label="Whose filings to summarize" value={scope} onChange={(id) => onScope(id as "desk" | "floor")} options={[{ id: "desk", label: "My Desk" }, { id: "floor", label: "The Floor" }]} />
      )}
      {desk?.hero ? (
        <div className="home-hero-grid">
          <HeroInsight
            eyebrow={`Biggest swing · ${desk.hero.funds} funds`}
            value={`${desk.hero.flow >= 0 ? "▲" : "▼"} ${signedUsd(desk.hero.flow)}`}
            text={concentrationText(desk, data.fundCount)}
            actions={
              <>
                <a href={`#/rotation?sector=${encodeURIComponent(desk.hero.sectorId)}`}>See sector rotation →</a>
                <a href={`#/rotation?sector=${encodeURIComponent(desk.hero.sectorId)}`}>Who sold {desk.hero.sector}</a>
              </>
            }
          >
            <FlowAnatomy compact testId="home-flow" rows={desk.hero.bars.map((b) => ({ key: b.id, label: b.name, flow: b.flow, opened: b.opened ?? Math.max(0, b.flow), added: b.added ?? 0, trimmed: b.trimmed ?? Math.min(0, b.flow), exited: b.exited ?? 0 }))} />
            <AnatomyLegend />
          </HeroInsight>
          <div className="home-side">
            {desk.inflow && (
              <article className="kpi-card">
                <span>Biggest inflow</span>
                <strong>{desk.inflow.sector}</strong>
                <p className="num buy">▲ {signedUsd(desk.inflow.flow)}</p>
                <small>{desk.inflow.funds} of {data.fundCount} funds traded it</small>
                <small>{desk.inflow.top.map((f) => f.name).join(" · ") || "Contributing funds are not listed for this sector."}</small>
              </article>
            )}
            <article className="kpi-card">
              <span>All funds, net</span>
              <strong className={`num ${desk.totals.net >= 0 ? "buy" : "sell"}`}>{desk.totals.net >= 0 ? "▲" : "▼"} {signedUsd(desk.totals.net)}</strong>
              <small>Bought {usd(desk.totals.bought)} · sold {usd(desk.totals.sold)}</small>
              {desk.totals.books.length >= 2 && <span className="fine">Share book across stored quarters</span>}
            </article>
          </div>
        </div>
      ) : (
        <div className="home-cards">
          {data.cards.map((card) => (
            <article key={card.id} className="home-card" data-testid={`home-${card.id}`}>
              <p>{card.sentence}</p>
              <strong className="num">{signedUsd(card.value)}</strong>
              <a href={card.href}>See the chart</a>
              <a href={card.filingsHref}>See the filings</a>
            </article>
          ))}
        </div>
      )}
      {desk && (
        <div className="kpi-row">
          <KpiCard testId="home-bought" label="Most bought" value={desk.bought ? `▲ ${signedUsd(desk.bought.flow)}` : "Not available"} note={desk.bought?.company} />
          <KpiCard testId="home-sold" label="Most sold" value={desk.sold ? `▼ ${signedUsd(desk.sold.flow)}` : "Not available"} note={desk.sold?.company} />
          <KpiCard testId="home-fund" label="Most active" value={desk.active ? `${(desk.active.turnover * 100).toFixed(0)}%` : "Not available"} note={desk.active ? `${desk.active.name}${desk.active.priorTurnover != null ? ` · prior pair ${(desk.active.priorTurnover * 100).toFixed(0)}%` : ""}${desk.active.runnerUp ? ` · next ${desk.active.runnerUp.name} ${(desk.active.runnerUp.turnover * 100).toFixed(0)}%` : ""} · among funds with ≥10 positions` : "Needs at least 10 positions"} />
          <KpiCard testId="home-crowd" label="Crowd move" value={desk.crowd ? `${desk.crowd.added.count} of ${data.fundCount}` : "Not available"} note={desk.crowd ? `added ${desk.crowd.added.company}. ${desk.crowd.cut.count} of ${data.fundCount} cut ${desk.crowd.cut.company}.` : undefined} />
        </div>
      )}
      {desk && crowd.data && (crowd.data.in.length > 0 || crowd.data.out.length > 0) && (
        <section className="page-card home-crowd" data-testid="home-crowd-board" aria-labelledby="home-crowd-h">
          <div className="page-card-head"><h2 id="home-crowd-h">Where the crowd agrees</h2><a href="#/crowd">See every stock →</a></div>
          <Suspense fallback={null}>
            <ConsensusLegend />
            <ConsensusBoard compact limit={8} rows={[...crowd.data.in.slice(0, 6), ...crowd.data.out.slice(0, 6)]} onOpen={(c) => { window.location.hash = `#/names/${c}`; }} />
          </Suspense>
        </section>
      )}
      {desk && (
        <div className="home-lower">
          <section>
            <h2>Biggest moves</h2>
            <ol className="move-board">
              {desk.moves.map((m) => (
                <li key={m.cusip}>
                  <StockChip name={m.company} cusip={m.cusip} href={`#/names/${m.cusip}`} />
                  <span className="side-count" aria-label={`${m.up} funds up, ${m.down} funds down`}>{[m.up > 0 && `${m.up} buying`, m.down > 0 && `${m.down} selling`].filter(Boolean).join(" · ")}</span>
                  <span className={`num ${m.flow >= 0 ? "buy" : "sell"}`}>{m.flow >= 0 ? "▲" : "▼"} {signedUsd(m.flow)}</span>
                </li>
              ))}
            </ol>
          </section>
          <section>
            <h2>Funds this quarter</h2>
            <ol className="fund-board">
              <li className="board-head" aria-hidden="true"><span /><span>Fund</span><span className="num">Turnover</span><span className="num">Net flow</span></li>
              {desk.funds.map((f) => (
                <li key={f.id}>
                  <FundAvatar name={f.name} />
                  <div className="fund-id">
                    <a href={`#/funds/${f.id}`}>{f.name}</a>
                    {((f.manager && f.manager !== f.name) || playbooks(f).length > 0) && (
                      <small>
                        {f.manager && f.manager !== f.name && <span>{f.manager}</span>}
                        {playbooks(f).slice(0, 2).map((p) => <span key={p.id} className={`playbook ${p.id}`} title={p.why}>{p.label}</span>)}
                      </small>
                    )}
                  </div>
                  <span className="num" title="One-way turnover">{(f.turnover * 100).toFixed(0)}%</span>
                  <span className={`num ${f.net >= 0 ? "buy" : "sell"}`}>{signedUsd(f.net)}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
      <Footnotes items={[
        FLOW,
        "The biggest swing excludes Unclassified. If one fund is at least half of that sector's flow, the line says so and shows the sector without that fund.",
        "Most active is one-way turnover among funds with at least 10 positions. The prior figure is the previous quarter pair.",
        "Crowd ties use the larger dollar flow. Other names with the same count are listed beside the card when they exist.",
        notes.length ? `${notes.map((n) => n.name).join(" and ")} still have a median implied price under $1 after the value unit is applied.` : "Reported values are shown in dollars. A filing stored in thousands is scaled when it is read.",
        "Share-book sparklines are drawn only when at least two stored quarters exist.",
      ]} />
      <div className="home-explore">
        <a href="#/rotation">Sectors</a>
        <a href="#/stocks">Stocks</a>
        <a href="#/funds">Funds</a>
      </div>
    </section>
  );
}

function concentrationText(desk: HomeDesk, fundCount: number): string {
  const hero = desk.hero!;
  const base = `${hero.sector} net ${hero.flow >= 0 ? "buying" : "selling"} of ${signedUsd(hero.flow)} across ${hero.funds} of ${fundCount} funds.`;
  const c = hero.concentration;
  if (!c) return base;
  return `${base} ${c.fund} was ${pct1(c.share * 100)} of it. Its ${hero.sector} holdings went from ${usd(c.bookBefore)} to ${usd(c.bookAfter)}. Without it, ${hero.sector} was ${signedUsd(c.without)}.`;
}
