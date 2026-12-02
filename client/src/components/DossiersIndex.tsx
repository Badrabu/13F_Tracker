import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, Search } from "lucide-react";
import { cikFromUrl } from "@shared/follows";
import type { Coverage, Investor } from "@shared/schema";
import { routeHash, type Scope } from "../lib/routes";

type ReturnPoint = { query: string; y: number; id: string };
export function DossiersIndex({ investors, coverage, scope, period, onFloor, onOpen, follow }: {
  investors: Investor[]; coverage: Coverage[]; scope: Scope; period: string; onFloor: () => void;
  onOpen: (id: string) => void; follow: (id: string) => ReactNode;
}) {
  // Keep the search and scroll position on this browser-history entry only.
  const saved = useRef<ReturnPoint | undefined>(history.state?.directory);
  const list = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(saved.current?.query || "");
  useLayoutEffect(() => {
    const point = saved.current;
    if (!point) return;
    list.current?.querySelector<HTMLElement>(`[data-filer="${CSS.escape(point.id)}"]`)?.focus({preventScroll:true});
    const frame = requestAnimationFrame(() => window.scrollTo(0, point.y));
    return () => cancelAnimationFrame(frame);
  }, []);
  const all = investors.filter(i => i.category === "13F" && !i.removed).sort((a,b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const term = query.trim().toLowerCase();
  const rows = all.filter(i => {
    const cik = cikFromUrl(i.url);
    return `${i.name} ${i.firm}`.toLowerCase().includes(term) || !!cik && (cik.includes(term) || /^\d+$/.test(term) && String(Number(term)) === cik);
  });
  const byId = new Map(coverage.map(c=>[c.investorId,c]));
  return <section ref={list} className="page-card dossier-directory" data-testid="dossiers-index" aria-label="13F filer directory">
    <div className="directory-tools">
      <label className="searchbox"><Search size={16} aria-hidden="true"/><input ref={input} type="search" aria-label="Search Dossiers"
        placeholder="Search by name, firm or CIK" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <span className="directory-count" role="status">{rows.length} of {all.length} filers</span>
    </div>
    {!all.length ? <div className="directory-empty"><h2>No 13F filers on your desk</h2><p>Browse the starter funds or use Find a filer to add one.</p>
      <button className="button" onClick={onFloor}>Browse The Floor</button></div> :
      !rows.length ? <div className="directory-empty"><h2>No matching filers</h2><p>Try a different name, firm or CIK in this list.</p>
        <button className="button" onClick={()=>{setQuery("");input.current?.focus();}}>Clear search</button></div> :
      <ul className="directory-list">{rows.map(i=>{
        const c = byId.get(i.id), cik = cikFromUrl(i.url);
        const available = !!c?.filings.length;
        return <li key={i.id} data-testid={`dir-row-${i.id}`}>
          <div className="directory-filer">{available ?
            <a data-filer={i.id} href={routeHash("Dossier",undefined,period,undefined,i.id)} onClick={e=>{
              if(e.button!==0||e.ctrlKey||e.shiftKey||e.metaKey||e.altKey) return;
              e.preventDefault();
              history.replaceState({...history.state,directory:{query,y:window.scrollY,id:i.id}}, "");
              onOpen(i.id);
            }}>{i.name}<ArrowUpRight size={15} aria-hidden="true"/></a> : <strong>{i.name}</strong>}
            <span>{i.firm}{cik && <> · <span className="mono">CIK {cik}</span></>}</span>
            {!available && <small>No filing available to open</small>}
            {scope==="desk" && (i.paused || i.muted) && <small>{[i.paused && "Paused",i.muted && "Muted"].filter(Boolean).join(" · ")}</small>}
          </div>{follow(i.id)}
        </li>;
      })}</ul>}
  </section>;
}
