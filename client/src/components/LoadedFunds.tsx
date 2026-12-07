import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import type { TrackedView } from "@shared/tracked";
import { routeHash } from "../lib/routes";

/** Filings stored by the data refresh. They stay off The Floor totals. */
export function LoadedFunds({ filers, period, onOpen, follow }: {
  filers: TrackedView[];
  period: string;
  onOpen: (id: string) => void;
  follow: (id: string) => ReactNode;
}) {
  const rows = [...filers].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  if (!rows.length) return null;
  const ready = rows.filter((r) => r.state === "ready").length;
  return (
    <section id="loaded-funds" className="page-card dossier-directory" data-testid="loaded-funds" aria-label="Loaded funds">
      <h2>Loaded funds</h2>
      <p className="page-fine">{ready} of {rows.length} have filings stored. They are not included in The Floor totals on Home.</p>
      <ul className="directory-list">
        {rows.map((t) => {
          const open = t.state === "ready";
          return (
            <li key={t.id} data-testid={`loaded-${t.id}`}>
              <div className="directory-filer">
                {open ? (
                  <a data-filer={t.id} href={routeHash("Dossier", undefined, period, undefined, t.id)} onClick={(e) => {
                    if (e.button !== 0 || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return;
                    e.preventDefault();
                    onOpen(t.id);
                  }}>{t.name}<ArrowUpRight size={15} aria-hidden="true" /></a>
                ) : <strong>{t.name}</strong>}
                <span><span className="mono">CIK {String(Number(t.cik))}</span></span>
                {!open && <small>{t.reason || "Not loaded"}</small>}
              </div>
              {follow(t.id)}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
