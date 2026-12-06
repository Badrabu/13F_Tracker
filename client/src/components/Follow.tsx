// v1.9 follow UI: Follow button, empty desk, follow-list export/import and the header "Find a filer" search.
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CalendarClock, Check, Clock, Download, Loader2, Plus, Search, Upload, X } from "lucide-react";
import { apiRequest } from "../lib/queryClient";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import type { Investor, WorkspaceState } from "@shared/schema";
import {
  buildFollowExport, cikFromUrl, floorInvestors, isStale13F, mergeFollowImport, niceName, SUGGESTED_FOLLOWS,
  type FollowImport, type FollowStatus,
} from "@shared/follows";

const quarterOf = (d: string) => { const [y, m] = d.split("-"); return `Q${Math.ceil(Number(m) / 3)} ${y}`; };

/**
 * Follow / Following / Saving / Queued / Scheduled / Failed.
 * Queued, Scheduled and Failed open Pending funds. They do not spin and they do not call SEC.
 */
export function FollowButton({ status, name, onFollow, onUnfollow, onInfo, compact, testId }: {
  status: FollowStatus; name: string; onFollow: () => void; onUnfollow?: () => void; onInfo?: () => void; compact?: boolean; testId: string;
}) {
  const label = status === "Follow" ? "Follow" : status === "Following" ? "Following" : status === "Loading" ? "Saving…" : status === "Queued" ? "Queued" : status === "Scheduled" ? "Scheduled" : "Failed";
  const aria =
    status === "Follow" ? `Follow ${name}` : status === "Following" ? `Following ${name}. Unfollow` : status === "Loading" ? `Saving ${name}` : status === "Queued" ? `${name} is queued. Open Pending funds.` : status === "Scheduled" ? `${name} is scheduled. Open Pending funds.` : `Could not load ${name}. Open Pending funds.`;
  const Icon = status === "Follow" ? Plus : status === "Following" ? Check : status === "Loading" ? Loader2 : status === "Queued" ? Clock : status === "Scheduled" ? CalendarClock : AlertTriangle;
  const info = status === "Queued" || status === "Scheduled" || status === "Failed";
  return (
    <button
      type="button"
      data-testid={testId}
      data-state={status}
      className={`follow-button ${status.toLowerCase()} ${compact ? "compact" : ""}`}
      aria-label={aria}
      aria-busy={status === "Loading" || undefined}
      disabled={status === "Loading" || (status === "Following" && !onUnfollow)}
      onClick={() => (status === "Follow" ? onFollow() : status === "Following" ? onUnfollow?.() : info ? onInfo?.() : undefined)}
    >
      <Icon size={15} className={status === "Loading" ? "spin" : ""} aria-hidden="true" />
      {label}
    </button>
  );
}

export function EmptyDesk({ statusOf, onFollow, onFloor }: { statusOf: (id: string) => FollowStatus; onFollow: (id: string) => void; onFloor: () => void }) {
  const names = floorInvestors().filter((i) => SUGGESTED_FOLLOWS.includes(i.id));
  return (
    <section className="empty-desk" data-testid="empty-desk" aria-labelledby="empty-desk-title">
      <h2 id="empty-desk-title">Nothing on your desk yet.</h2>
      <p>Follow a fund or a member of Congress to see their moves.</p>
      <div className="suggest-grid">
        {names.map((i) => (
          <article key={i.id} className="suggest-card" data-testid={`suggest-${i.id}`}>
            <div>
              <strong>{i.name}</strong>
              <small>{i.firm} · {i.category === "13F" ? "13F filer" : "Congress disclosures"}</small>
            </div>
            <FollowButton status={statusOf(i.id)} name={i.name} onFollow={() => onFollow(i.id)} testId={`follow-${i.id}`} compact />
          </article>
        ))}
      </div>
      <button type="button" className="text-link" data-testid="browse-floor" onClick={onFloor}>
        Or browse The Floor: moves from all 15 starter names
      </button>
    </section>
  );
}

/** Small JSON follow list for moving between devices. Import only adds or restores follows. */
export function FollowListTools({ state, busy, onApply }: { state: WorkspaceState; busy: boolean; onApply: (r: FollowImport) => void }) {
  const [pending, setPending] = useState<FollowImport | null>(null), [error, setError] = useState("");
  function download() {
    const blob = new Blob([JSON.stringify(buildFollowExport(state), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = "filing-watch-follows.json"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  const count = (r: FollowImport) => r.added.length + r.restored.length;
  return (
    <div className="follow-tools">
      <button type="button" className="button" data-testid="export-follows" onClick={download}>
        <Download size={15} /> Export follows
      </button>
      <label className="button">
        <Upload size={15} /> Import follows
        <input
          data-testid="import-follows-file"
          aria-label="Choose a follow list to import"
          type="file"
          accept=".json,application/json"
          className="backup-input"
          onChange={async (e) => {
            const input = e.target;
            try {
              const f = input.files?.[0];
              if (!f) return;
              if (f.size > 200e3) throw Error("That file is too large for a follow list.");
              let raw: unknown;
              try { raw = JSON.parse(await f.text()); } catch { throw Error("That file isn't valid JSON."); }
              setPending(mergeFollowImport(state, raw));
              setError("");
            } catch (err) {
              setError((err as Error).message);
            } finally {
              input.value = "";
            }
          }}
        />
      </label>
      {error && <p role="alert" className="form-error" data-testid="import-follows-error">{error}</p>}
      <Dialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <DialogContent className="small-dialog">
          <DialogTitle>Import this follow list?</DialogTitle>
          <DialogDescription>
            Names in the file are followed. Nothing you follow now is unfollowed, and your thresholds, bookmarks and mutes stay as they are.
          </DialogDescription>
          {pending && (
            <ul className="import-summary" data-testid="import-summary">
              <li>{count(pending)} to follow</li>
              <li>{pending.already.length} already followed</li>
              {!!pending.skipped.length && <li>{pending.skipped.length} skipped: {pending.skipped.map((s) => `${s.name} (${s.reason})`).join(", ")}</li>}
            </ul>
          )}
          <div className="dialog-actions">
            <button className="button" data-testid="cancel-import-follows" onClick={() => setPending(null)}>Cancel</button>
            <button
              className="primary"
              data-testid="confirm-import-follows"
              disabled={busy || !pending || !count(pending)}
              onClick={() => { if (pending) onApply(pending); setPending(null); }}
            >
              Follow {pending ? count(pending) : 0} names
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

type SecMatch = { cik: string; entity: string; latest13F: { period: string; filed: string; form: string } | null };
/** Header search: starter names and followed names match locally; SEC EDGAR is searched by fund, manager or CIK. */
export function FindFiler({ state, statusOf, onFollowId, onFollowCik, onUnfollow, onInfo, onOpen }: {
  state: WorkspaceState;
  statusOf: (id: string | undefined, pendingKey?: string) => FollowStatus;
  onFollowId: (id: string) => void;
  onFollowCik: (m: SecMatch) => void;
  onUnfollow: (id: string) => void;
  onInfo: () => void;
  onOpen: (id: string) => void;
}) {
  const [query, setQuery] = useState(""), [open, setOpen] = useState(false);
  const [results, setResults] = useState<SecMatch[]>([]), [searching, setSearching] = useState(false), [searched, setSearched] = useState(""), [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const q = query.trim(), secQuery = q.length >= 3 || /^\d{1,10}$/.test(q);
  useEffect(() => {
    if (!secQuery) { setResults([]); setSearched(""); setError(""); return; }
    let live = true;
    const t = setTimeout(async () => {
      setSearching(true); setError("");
      try {
        const j = await (await apiRequest("GET", `/api/sec-search?q=${encodeURIComponent(q)}`)).json();
        if (live) { setResults(j.results || []); setSearched(q); }
      } catch (e) {
        if (live) setError((e as Error).message.replace(/^\d+:\s*/, "").replace(/^\{"message":"|"\}$/g, "") || "SEC search failed. Try again.");
      } finally { if (live) setSearching(false); }
    }, 550);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    // Escape closes even when focus moved off the search (e.g. a Follow button disabled while it loads).
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, []);
  // Local: starter set plus anything on this viewer's list (including removed names), by name, firm or CIK.
  const known = new Map<string, Investor>();
  for (const i of [...floorInvestors(), ...state.investors]) known.set(i.id, known.has(i.id) ? { ...known.get(i.id)!, ...i } : i);
  const lower = q.toLowerCase();
  const local = q.length >= 2 ? [...known.values()].filter((i) => `${i.name} ${i.firm} ${cikFromUrl(i.url) || ""}`.toLowerCase().includes(lower)).slice(0, 6) : [];
  const byCik = new Map([...known.values()].filter((i) => i.category === "13F").map((i) => [cikFromUrl(i.url), i] as const));
  const remote = results.filter((r) => !local.some((l) => cikFromUrl(l.url) === r.cik));
  const following = (id?: string) => !!id && state.investors.some((i) => i.id === id && !i.removed);
  return (
    <div className="find-filer" ref={box}>
      <label className="searchbox">
        <Search size={16} aria-hidden="true" />
        <input
          data-testid="find-filer"
          aria-label="Find a filer"
          aria-expanded={open && q.length >= 2}
          aria-controls="find-filer-results"
          value={query}
          maxLength={120}
          placeholder="Find a filer: fund, manager or CIK"
          onFocus={() => setOpen(true)}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
        />
        {query && <button type="button" className="clear-find" aria-label="Clear search" data-testid="find-filer-clear" onClick={() => { setQuery(""); setResults([]); }}><X size={14} /></button>}
      </label>
      {open && q.length >= 2 && (
        <div className="find-results" id="find-filer-results" data-testid="find-filer-results" role="region" aria-label="Filer search results">
          <p className="sec-hint" aria-live="polite">
            {searching ? <><Loader2 size={14} className="spin" /> Searching SEC EDGAR…</> : error ? "" : searched && !remote.length && !local.length ? `No filers match “${searched}”. Try the fund’s legal name or its SEC ID (CIK).` : ""}
          </p>
          {error && <p role="alert" className="form-error">{error}</p>}
          {local.map((i) => (
            <div className="find-row" key={i.id} data-testid={`find-local-${i.id}`}>
              <button type="button" className="find-name" onClick={() => { onOpen(i.id); setOpen(false); }}>
                <strong>{i.name}</strong>
                <small>{i.firm}{cikFromUrl(i.url) && i.category === "13F" ? ` · CIK ${cikFromUrl(i.url)}` : ""}{i.category === "Congress" ? " · Congress disclosures" : i.category === "Commentary" ? " · Commentary" : ""}{following(i.id) ? " · already following" : ""}</small>
              </button>
              <FollowButton compact status={statusOf(following(i.id) ? i.id : undefined, i.id)} name={i.name} testId={`find-follow-${i.id}`}
                onFollow={() => onFollowId(i.id)} onUnfollow={() => onUnfollow(i.id)} onInfo={onInfo} />
            </div>
          ))}
          {!searching && remote.map((r) => {
            const mine = byCik.get(r.cik), followed = following(mine?.id);
            const stale = r.latest13F && isStale13F(r.latest13F.filed);
            return (
              <div className="find-row" key={r.cik} data-testid={`find-sec-${r.cik}`}>
                <div className="find-name">
                  <strong>{niceName(r.entity)}</strong>
                  <small>
                    CIK {r.cik} · {r.latest13F ? `latest 13F filed ${r.latest13F.filed} (${quarterOf(r.latest13F.period)})` : "no 13F filings"}
                    {followed ? " · already following" : ""}
                  </small>
                  {stale && <em className="find-warn" data-testid={`find-stale-${r.cik}`}>No 13F in the last six months; it may have stopped filing.</em>}
                </div>
                {r.latest13F ? (
                  <FollowButton compact status={statusOf(followed ? mine!.id : undefined, `cik:${r.cik}`)} name={niceName(r.entity)} testId={`find-follow-${r.cik}`}
                    onFollow={() => onFollowCik(r)} onUnfollow={() => mine && onUnfollow(mine.id)} onInfo={onInfo} />
                ) : <span className="find-none">Not a 13F filer</span>}
              </div>
            );
          })}
          {q.length >= 2 && !secQuery && <p className="sec-hint">Type 3 or more letters, or a CIK, to search SEC EDGAR.</p>}
        </div>
      )}
    </div>
  );
}
