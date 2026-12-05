import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { RefreshCw, Download, Upload, Info, ExternalLink } from "lucide-react";
import { apiRequest, queryClient } from "../lib/queryClient";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";
import {
  workspaceStateSchema,
  type WorkspaceState,
  type RefreshState,
  type CongressData,
  type ReadoutData,
  READOUT_DISCLOSURE,
  type CommentaryData,
  type Investor,
} from "@shared/schema";

const stamp = (s?: string) =>
  s
    ? new Date(s).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "not recorded";
export function SourceRefresh({ observedAt }: { observedAt?: string }) {
  const status = useQuery<RefreshState>({
    queryKey: ["/api/refresh"],
    refetchInterval: (q) => (q.state.data?.running ? 1500 : 10000),
  });
  const prior = useRef("");
  useEffect(() => {
    if (status.data?.finishedAt && prior.current !== status.data.finishedAt) {
      prior.current = status.data.finishedAt;
      queryClient.invalidateQueries({ queryKey: ["/api/research"] });
    }
  }, [status.data?.finishedAt]);
  const refresh = useMutation({
    mutationFn: async () =>
      (await apiRequest("POST", "/api/refresh", {})).json(),
    onSuccess: (s) => queryClient.setQueryData(["/api/refresh"], s),
  });
  const storage = useQuery<{ mode: string }>({ queryKey: ["/api/storage"] });
  const hosted = storage.data?.mode === "cloudflare";
  const checked = observedAt?.slice(0, 10);
  const s = status.data,
    failed = s?.results.filter((r) => r.status === "Error") || [];
  return (
    <section className="refresh-strip" aria-label="Source updates">
      <div>
        <strong>
          {s?.running
            ? `Checking ${s.current} (${s.completed}/${s.total})`
            : "Data last checked"}
        </strong>
        <small>
          {s?.running
            ? "Existing results remain available during the check."
            : checked
              ? <>Data last checked <strong>{checked}</strong> against SEC EDGAR.{hosted ? " Updates are run by the site owner." : s?.finishedAt ? ` Last completed ${stamp(s.finishedAt)}.` : ""}</>
              : "The check date is not in this payload yet."}
        </small>
      </div>
      {!hosted && <button
        className="button"
        data-testid="refresh-sources"
        disabled={!!s?.running || refresh.isPending}
        onClick={() => refresh.mutate()}
      >
        <RefreshCw size={15} />
        Refresh sources
      </button>}
      {refresh.error && <p role="alert">{refresh.error.message}</p>}
      {!s?.running && !!s?.results.length && (
        <details data-testid="refresh-results">
          <summary>
            {s.results.filter((r) => r.status === "Updated").length} updated ·{" "}
            {failed.length} source errors · Details
          </summary>
          <ul>
            {s.results.map((r) => (
              <li key={r.id}>
                <strong>
                  {r.id} · {r.status}:
                </strong>{" "}
                {r.message}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
export function ImportButton({ id }: { id: string }) {
  const [error, setError] = useState("");
  const job = useMutation({
    mutationFn: async () =>
      (await apiRequest("POST", "/api/refresh", { investorId: id })).json(),
    onSuccess: (s) => {
      setError("");
      queryClient.setQueryData(["/api/refresh"], s);
    },
    onError: (e) => setError(e.message),
  });
  return (
    <>
      <button
        className="icon-button"
        data-testid={`import-${id}`}
        disabled={job.isPending}
        aria-label="Import or refresh this source"
        title="Import or refresh this source"
        onClick={() => job.mutate()}
      >
        <RefreshCw size={16} />
      </button>
      {error && (
        <span className="form-error" role="alert">
          {error}
        </span>
      )}
    </>
  );
}
export function BackupControls({
  onRestore,
  busy,
}: {
  onRestore: (w: WorkspaceState) => void;
  busy: boolean;
}) {
  const [pending, setPending] = useState<WorkspaceState | null>(null),
    [error, setError] = useState("");
  const storage=useQuery<{mode:string}>({queryKey:["/api/storage"]});
  async function download() {
    try {
      const r = await apiRequest("GET", "/api/backup");
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = "filing-watch-workspace.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <section className="rail-section">
      <h2>Backup & restore</h2>
      <p data-testid="storage-mode">{storage.isPending?"Checking storage connection…":storage.data?.mode==="managed"?"Workspace saves and imported sources persist for this browser. The site stays private.":storage.data?.mode==="cloudflare"?"Saved for this browser. Export a backup to keep a portable copy. Built-in 13F filings and the Sector map are included. Congress disclosures are not loaded in this version yet. 13F pages are not affected.":storage.error?"Storage status unavailable. Check the connection before relying on a save.":"Local preview storage. Export a backup to keep a portable copy."}</p>
      <p>
        Export your watchlist, thresholds, bookmarks and mutes. This is a
        portable backup, not permanent hosting or a backup of source filings.
      </p>
      <div className="dialog-actions">
        <button
          className="button"
          data-testid="export-workspace"
          onClick={download}
        >
          <Download size={15} />
          Export backup
        </button>
        <label className="button">
          <Upload size={15} />
          Choose backup
          <input
            data-testid="restore-file"
            aria-label="Choose workspace backup"
            type="file"
            accept=".json,application/json"
            className="backup-input"
            onChange={async (e) => {
              const input=e.target;
              try {
                const f = e.target.files?.[0];
                if (!f) return;
                if (f.size > 2e6) throw Error("Backup exceeds 2 MB");
                const raw = JSON.parse(await f.text());
                if (raw.format !== "filing-watch-workspace-v1")
                  throw Error("Not a Filing Watch backup");
                const p = workspaceStateSchema.safeParse(raw.workspace);
                if (!p.success) throw Error("Backup contains invalid settings");
                setPending(p.data);
                setError("");
              } catch (e) {
                setError((e as Error).message);
              } finally {
                input.value="";
              }
            }}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <Dialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <DialogContent className="small-dialog">
          <DialogTitle>Restore this workspace backup?</DialogTitle>
          <DialogDescription>
            This replaces your current watchlist, settings, bookmarks and mutes
            with the selected backup. Imported source data is unchanged.
          </DialogDescription>
          <p>
            {pending?.investors.filter((i) => !i.removed).length} names ·{" "}
            {pending?.saved.length} saved changes
          </p>
          <div className="dialog-actions">
            <button
              className="button"
              data-testid="cancel-restore"
              onClick={() => setPending(null)}
            >
              Cancel
            </button>
            <button
              className="primary"
              data-testid="confirm-restore"
              disabled={busy}
              onClick={() => {
                if (pending) onRestore(pending);
                setPending(null);
              }}
            >
              Restore backup
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
export function CongressFeed({
  data,
  readouts,
  investors,
  search,
  filter,
}: {
  data?: CongressData;
  readouts?: ReadoutData;
  investors: Investor[];
  search: string;
  filter: string;
}) {
  const [limit, setLimit] = useState(25);
  const active = investors.filter(
    (i) =>
      !i.paused &&
      !i.muted &&
      !i.removed &&
      i.category === "Congress" &&
      (filter === "all" || filter === i.id),
  );
  const rows = (data?.trades || [])
    .filter(
      (t) =>
        active.some((i) => i.id === t.investorId) &&
        `${t.asset} ${t.owner} ${t.direction} ${t.ticker}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort(
      (a, b) =>
        b.filed.localeCompare(a.filed) ||
        b.tradeDate.localeCompare(a.tradeDate),
    );
  const reports = (data?.reports || []).filter((r) =>
    active.some((i) => i.id === r.investorId),
  );
  useEffect(() => setLimit(25), [search, filter]);
  if (!data) {
    return (
      <section className="disclosure-feed" data-testid="congress-unavailable">
        <div className="empty">
          <h2>Congress disclosures are not loaded</h2>
          <p>
            Congress disclosures are not loaded in this version yet. 13F pages are not affected.
            {active.length ? ` ${active.map((i) => i.name).join(" and ")} can stay on your desk.` : ""}
          </p>
        </div>
      </section>
    );
  }
  return (
    <section className="disclosure-feed">
      <div className="disclosure-note">
        <Info size={17} />
        <p>
          Household PTRs are kept separate from 13F share comparisons. Amounts
          are shown as reported (usually ranges), not portfolio weights; the 13F percentage filters
          and bookmarks do not apply here. Latest six current-year reports per
          person.
        </p>
      </div>
      <Readouts data={readouts} investors={investors} active={active.map((i) => i.id)} search={search} />
      <div className="result-line">
        <span>{rows.length} parsed transactions</span>
        <span>Checked {stamp(data.checkedAt)}</span>
      </div>
      {reports.some((r) => r.status === "Needs review") && (
        <details className="review-reports" open>
          <summary>
            {reports.filter((r) => r.status === "Needs review").length} reports
            need review
          </summary>
          {reports
            .filter((r) => r.status === "Needs review")
            .map((r) => (
              <p key={r.reportId}>
                <a
                  href={r.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid={`ptr-review-${r.reportId}`}
                >
                  {r.investorId} · Filed {r.filed}
                  <ExternalLink size={13} />
                </a>
                <small>{r.reason}</small>
              </p>
            ))}
        </details>
      )}
      {rows.slice(0, limit).map((t) => (
        <article className="move-card" key={t.id}>
          <div className="move-top">
            <span className="investor-byline">
              {investors.find((i) => i.id === t.investorId)?.name} · {t.owner}
            </span>
            <span className="source-type">House PTR</span>
          </div>
          <h2>{t.asset}</h2>
          <div className="move-bottom">
            <span
              className={`tag ${t.direction === "Purchase" ? "up" : "down"}`}
            >
              {t.direction}
            </span>
            <strong>{t.amount}</strong>
          </div>
          <p className="fine">
            Transaction: {t.tradeDate} · Disclosed: {t.filed}
          </p>
          {t.details && <p className="ptr-details">{t.details}</p>}
          <div className="move-evidence">
            <span>Report #{t.reportId}</span>
            <a
              href={t.url}
              target="_blank"
              rel="noopener noreferrer"
              data-testid={`ptr-source-${t.id}`}
            >
              Original report
              <ExternalLink size={13} />
            </a>
          </div>
        </article>
      ))}
      {!rows.length && (
        <div className="empty">
          <h2>
            {data
              ? "No parsed transactions in this view"
              : "Refresh to import household reports"}
          </h2>
          <p>
            Unparsed or scanned reports remain listed for review. An empty
            result is not evidence of no trading.
          </p>
        </div>
      )}
      {rows.length > limit && (
        <button
          data-testid="more-congress"
          className="load-more"
          onClick={() => setLimit(limit + 25)}
        >
          Show more transactions
        </button>
      )}
    </section>
  );
}
function Readouts({ data, investors, active, search }: { data?: ReadoutData; investors: Investor[]; active: string[]; search: string }) {
  const [open, setOpen] = useState(false);
  if (!data) return null;
  const name = (id: string) => investors.find((i) => i.id === id)?.name || id;
  const q = search.toLowerCase();
  const items = data.items.filter((r) => active.includes(r.investorId) && `${r.headline} ${r.commentary} ${r.details.join(" ")}`.toLowerCase().includes(q));
  const summaries = data.summaries.filter((s) => active.includes(s.investorId));
  const shown = open ? items : items.slice(0, 4);
  return (
    <div className="readouts" data-testid="readouts">
      {!!summaries.length && (
        <div className="readout-summaries">
          {summaries.map((s) => (
            <article key={s.investorId} className="readout-summary" data-testid={`readout-summary-${s.investorId}`}>
              <span className="eyebrow">{name(s.investorId)} · Last 90 days</span>
              <h2>{s.headline}</h2>
              <p>{s.text}</p>
              {s.commentary && <p className="readout-commentary"><span>Commentary</span>{s.commentary.replace(/^Commentary:\s*/, "")}</p>}
              <small>{s.window} · {data.disclosure || READOUT_DISCLOSURE}</small>
            </article>
          ))}
        </div>
      )}
      <div className="result-line">
        <span>{items.length} filing readouts</span>
        <span>Plain-English read · updated {stamp(data.updatedAt)}</span>
      </div>
      {shown.map((r) => (
        <article key={r.id} className="move-card readout-card" data-testid={`readout-${r.reportId}`}>
          <div className="move-top">
            <span className="investor-byline">
              {name(r.investorId)} · Filed {r.filed}
              <span className="source-type">{r.scanned ? "Scanned PTR" : "House PTR"}</span>
            </span>
          </div>
          <h2>{r.headline}</h2>
          {!!r.flags.length && (
            <div className="tags">
              {r.flags.map((f) => (
                <span key={f} className={`tag ${/non-trades/.test(f) ? "neutral" : "flag"}`}>{f}</span>
              ))}
            </div>
          )}
          {!!r.details.length && (
            <details className="readout-details">
              <summary>Facts from the filing ({r.details.length})</summary>
              <ul>{r.details.map((d, i) => <li key={i}>{d}</li>)}</ul>
            </details>
          )}
          {r.commentary && <p className="readout-commentary"><span>Commentary</span>{r.commentary.replace(/^Commentary:\s*/, "")}</p>}
          <p className="readout-disclosure">{data.disclosure || READOUT_DISCLOSURE}</p>
          <div className="move-evidence">
            <span>{r.scanned ? "Read from scanned filing; check the PDF for exact figures" : `Report #${r.reportId}`}</span>
            <a href={r.url} target="_blank" rel="noopener noreferrer" data-testid={`readout-pdf-${r.reportId}`}>
              Original PDF <ExternalLink size={13} />
            </a>
          </div>
        </article>
      ))}
      {items.length > 4 && (
        <button className="load-more" data-testid="more-readouts" onClick={() => setOpen(!open)}>
          {open ? "Show fewer readouts" : `Show all ${items.length} readouts`}
        </button>
      )}
    </div>
  );
}
export function CommentaryFeed({
  data,
  enabled,
  search,
}: {
  data?: CommentaryData;
  enabled: boolean;
  search: string;
}) {
  const items = enabled
    ? (data?.items || []).filter((i) =>
        i.title.toLowerCase().includes(search.toLowerCase()),
      )
    : [];
  return (
    <section className="disclosure-feed">
      <div className="disclosure-note">
        <Info size={17} />
        <p>
          Michael Burry’s public article feed. Titles and publication dates
          only; paywalled content is not extracted, and articles are never
          treated as verified holdings or trade signals.
        </p>
      </div>
      {items.map((i) => (
        <article className="move-card" key={i.id}>
          <span className="investor-byline">
            Michael Burry · Public commentary
          </span>
          <h2>{i.title}</h2>
          <div className="move-evidence">
            <span>{stamp(i.published)}</span>
            <a
              href={i.url}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="commentary-source"
            >
              Read original
              <ExternalLink size={13} />
            </a>
          </div>
        </article>
      ))}
      {!items.length && (
        <div className="empty">
          <h2>No public articles in this view</h2>
          <p>
            Refresh sources or clear the search. A source error does not imply
            there are no new articles.
          </p>
        </div>
      )}
    </section>
  );
}
