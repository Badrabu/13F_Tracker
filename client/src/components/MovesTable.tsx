import { useEffect, useRef, useState } from "react";
import { ArrowRight, Bookmark, ExternalLink } from "lucide-react";
import { moveTag, outlierChips } from "@shared/labels";
import { signedUsd } from "@shared/charts";
import type { Investor, Move } from "@shared/schema";
import { quarterLabel as quarter, quarterArrow } from "@shared/charts";

const num = (n: number) => n.toLocaleString("en-US");
const pct = (n: number) => `${n.toFixed(1)}%`;

export function movesCsv(rows: Move[], names: Record<string, string>): string {
  const esc = (c: string) => /[",\n]/.test(c) ? `"${c.replaceAll('"', '""')}"` : c;
  const head = ["Fund", "Security", "Class", "CUSIP", "Action", "Share change %", "Shares before", "Shares after", "Weight before", "Weight after", "Est. flow USD", "Filed", "Source", "Period", "Previous period", "Accession link"];
  const body = rows.map((m) => [
    names[m.investorId] || m.investorId, m.company, m.securityClass, m.cusip, moveTag(m).text,
    m.change == null ? "" : m.change.toFixed(1), String(m.previous), String(m.current),
    m.weightBefore.toFixed(1), m.weightAfter.toFixed(1), m.flow == null ? "" : String(m.flow),
    m.filed, m.sources[0]?.label || "SEC filing", m.period, m.previousPeriod, m.sources[0]?.url || "",
  ].map(esc).join(","));
  return `\uFEFF${[head.join(","), ...body].join("\n")}\n`;
}

export function MovesTable({ rows, investorMap, saved, onOpen, onToggleSaved, shortName, initials }: {
  rows: Move[];
  investorMap: Record<string, Investor>;
  saved: string[];
  onOpen: (m: Move, el: HTMLElement) => void;
  onToggleSaved: (m: Move) => void;
  shortName: (name: string) => string;
  initials: (name: string) => string;
}) {
  const [active, setActive] = useState(0);
  const root = useRef<HTMLTableElement>(null);
  useEffect(() => { setActive(0); }, [rows]);
  function onKey(e: React.KeyboardEvent) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Enter") return;
    e.preventDefault();
    if (e.key === "Enter") {
      const row = rows[active];
      const el = root.current?.querySelectorAll<HTMLElement>("tbody tr")[active];
      if (row && el) onOpen(row, el);
      return;
    }
    const next = Math.max(0, Math.min(rows.length - 1, active + (e.key === "ArrowDown" ? 1 : -1)));
    setActive(next);
    root.current?.querySelectorAll<HTMLElement>("tbody tr")[next]?.focus();
  }
  return (
    <div className="moves-table-wrap">
      <table className="moves-table" ref={root} onKeyDown={onKey} data-testid="moves-table">
        <caption className="sr-only">Qualifying share changes, largest estimated flow first. Newest filings are not the default order.</caption>
        <thead>
          <tr>
            <th scope="col">Fund</th>
            <th scope="col">Security</th>
            <th scope="col">Action</th>
            <th scope="col" className="num">Shares</th>
            <th scope="col" className="num">Weight</th>
            <th scope="col" className="num">Est. flow</th>
            <th scope="col">Evidence</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m, i) => {
            const who = investorMap[m.investorId];
            return (
              <tr key={m.id} className="move-card" tabIndex={i === active ? 0 : -1} data-testid={`move-${m.id}`} aria-selected={i === active} onClick={(e) => onOpen(m, e.currentTarget)}>
                <td>
                  <span className="investor-byline">
                    <span className="mini-initial">{initials(who?.name || m.investorId)}</span>
                    <span className="byline-link">{shortName(who?.name || m.investorId)}</span>
                  </span>
                </td>
                <th scope="row" title={`CUSIP ${m.cusip}`}>{m.company}<small>{m.securityClass}</small></th>
                <td><span className="tag" data-testid={`tag-${m.id}`}>{moveTag(m).text}</span>{outlierChips(m).map((c) => <span key={c} className="tag neutral" title={c}>{c.startsWith("Small position") ? "Small base" : c.startsWith("Concentrated") ? "Concentrated" : c}</span>)}</td>
                <td className="num" data-testid={`facts-${m.id}`}>{num(m.previous)} → {num(m.current)}<small>{m.change == null ? "New or exit" : `${m.change > 0 ? "+" : ""}${m.change.toFixed(1)}%`}</small></td>
                <td className="num">{pct(m.weightBefore)} → {pct(m.weightAfter)}</td>
                <td className="num">{m.flow == null ? "Not available" : signedUsd(m.flow)}</td>
                <td className="move-evidence">
                  {m.sources[0] && <a className="card-source" href={m.sources[0].url} target="_blank" rel="noreferrer" data-testid={`source-${m.id}`} title="Open the SEC filing" aria-label={`SEC filing for ${m.company}`} onClick={(e) => e.stopPropagation()}><ExternalLink size={15} /></a>}
                  <button type="button" data-testid={`detail-${m.id}`} title="View evidence" aria-label={`View evidence for ${m.company}`} onClick={(e) => { e.stopPropagation(); onOpen(m, e.currentTarget); }}><ArrowRight size={15} /></button>
                  <button type="button" data-testid={`save-${m.id}`} title={saved.includes(m.id) ? "Saved" : "Save"} aria-pressed={saved.includes(m.id)} aria-label={`${saved.includes(m.id) ? "Unsave" : "Save"} ${m.company}`} onClick={(e) => { e.stopPropagation(); onToggleSaved(m); }}><Bookmark size={15} fill={saved.includes(m.id) ? "currentColor" : "none"} /></button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
