import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  QueryClientProvider,
  useMutation,
  useQuery,
  keepPreviousData,
} from "@tanstack/react-query";
import { queryClient, apiRequest } from "./lib/queryClient";
import { parseRoute, routeHash, QUARTER_VIEWS, SCOPE_VIEWS, PAGE_SLUGS, type Scope } from "./lib/routes";
import { FollowButton, EmptyDesk, FollowListTools, FindFiler } from "./components/Follow";
import { HomeView } from "./components/HomeView";
import { StatusPill } from "./components/StatusPill";
import { DetailToggle } from "./components/ui/desk";
import { APP_TAGLINE, viewLabel, navLabel, CONGRESS_NAME, SNAPSHOT_LINE, FOOTER_LINE, awaitingLabel, moveTag, outlierChips } from "@shared/labels";
import { versionLabel } from "@shared/version";
import { APP_SHA } from "./lib/build";
import { FLOW_RULE } from "@shared/delta";
import { SECTOR_SOURCE_LINE } from "@shared/sectors";
import { followStatus, followCik, followKnown, trackedAsInvestor, floorInvestors, isBuiltin, cikFromUrl, type FollowResult } from "@shared/follows";
import { QUEUED, SCHEDULED, QUEUED_HELP, FAIL_LOAD } from "@shared/copy";
import type { TrackedView } from "@shared/tracked";
import { pendingFollows } from "@shared/pending";
import { PendingFunds, FundNotLoaded } from "./components/PendingFunds";
import { LoadedFunds } from "./components/LoadedFunds";
import { StocksIndex } from "./components/StocksIndex";
import { trackedId } from "@shared/ids";

const badQuarterNote = (q: string) => `"${q}" isn't a quarter like 2026-Q2, so the latest comparison is shown.`;
const SCOPE_KEY = "filing-watch-scope";
function readSavedScope(): Scope | undefined {
  try {
    const saved = localStorage.getItem(SCOPE_KEY);
    return saved === "desk" || saved === "floor" ? saved : undefined;
  } catch {
    return undefined;
  }
}
function useMinWidth(px: number) {
  const query = `(min-width: ${px}px)`;
  return useSyncExternalStore(
    (fn) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", fn);
      return () => mq.removeEventListener("change", fn);
    },
    () => window.matchMedia(query).matches,
    () => true,
  );
}
import {
  Activity,
  FolderOpen,
  Users,
  GitCompareArrows,
  LayoutGrid,
  FileText,
  SlidersHorizontal,
  Search,
  Plus,
  ArrowUpRight,
  ArrowDownRight,
  ArrowRight,
  Bookmark,
  Star,
  Pause,
  Play,
  VolumeX,
  Volume2,
  Trash2,
  X,
  Check,
  ExternalLink,
  ChevronRight,
  ShieldCheck,
  Clock3,
  BellOff,
  RotateCcw,
  ListFilter,
  Info,
  Loader2,
  Layers,
  Landmark,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Form } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import type {
  Investor,
  Move,
  ResearchData,
  RowCounts,
  Settings,
  WorkspaceState,
  DossierData,
  NameCheckData,
} from "@shared/schema";
import {
  ImportButton,
  BackupControls,
  CongressFeed,
  CommentaryFeed,
} from "./components/SourceTools";
import { ExposureLine } from "./components/OptionsView";
const OptionsView = lazy(() => import("./components/OptionsView").then((m) => ({ default: m.OptionsView })));
const DossierView = lazy(() => import("./components/Pages").then((m) => ({ default: m.DossierView })));
const NameCheckView = lazy(() => import("./components/Pages").then((m) => ({ default: m.NameCheckView })));
const RotationView = lazy(() => import("./components/RotationView").then((m) => ({ default: m.RotationView })));
import { HotTape } from "./components/HotTape";
import { MovesTable, movesCsv } from "./components/MovesTable";
import { CompareView } from "./components/CompareView";
import { Term } from "./components/Term";
import { DossiersIndex } from "./components/DossiersIndex";
import { EvidenceSurface, useDesktopEvidence } from "./components/EvidenceSurface";
import { MobileNav, useMobileNavigation } from "./components/MobileNav";
import { ThemeToggle } from "./components/ThemeToggle";
import { hotTape } from "@shared/tape";

const num = (n: number) => n.toLocaleString("en-US");
const pct = (n: number) => `${n.toFixed(2)}%`;
const quarter = (s: string) =>
  `Q${Math.ceil(Number(s.slice(5, 7)) / 3)} ${s.slice(0, 4)}`;
const shortName = (s: string) =>
  s === "Warren Buffett / Berkshire" ? "Buffett / Berkshire" : s;
const initials = (s: string) =>
  s
    .split(" ")
    .filter((x) => x !== "/")
    .slice(0, 2)
    .map((x) => x[0])
    .join("");
const tone = (m: Move) =>
  ["Addition", "New position"].includes(m.kind) ? "up" : "down";
const changeLabel = (m: Move) => {
  if (m.kind === "Full exit") return m.previous ? `Exited · ${num(m.previous)} sh` : "Exited";
  if (m.change == null || m.kind === "New position" || !m.previous) return "new";
  if (m.previous > 0 && m.previous < 1_000 && Math.abs(m.change) > 999) return "from a small base";
  if (m.change > 999) return ">+999%";
  if (m.change < -99) return "−99%+";
  return `${m.change > 0 ? "+" : m.change < 0 ? "−" : ""}${Math.abs(m.change).toFixed(1)}%`;
};
const prevQuarter = (p: string) => {
  const y = Number(p.slice(0, 4)), q = Math.ceil(Number(p.slice(5, 7)) / 3);
  return q === 1 ? `${y - 1}-12-31` : `${y}-${["03-31", "06-30", "09-30"][q - 2]}`;
};
function QuarterPicker({ data, value, onChange, busy }: { data: ResearchData; value: string; onChange: (p: string) => void; busy: boolean }) {
  const periods = data.periods || [data.period];
  return (
    <label className="quarter-picker">
      <span>Quarter</span>
      <select
        data-testid="quarter-picker"
        aria-label="Quarter"
        value={value || data.period}
        onChange={(e) => onChange(e.target.value === data.defaultPeriod ? "" : e.target.value)}
      >
        {periods.map((p) => (
          <option key={p} value={p}>
            {quarter(p)} vs {quarter(prevQuarter(p))}{p === data.defaultPeriod ? " (latest)" : ""}
          </option>
        ))}
      </select>
      {busy && <Loader2 size={14} className="spin" aria-label="Loading quarter" />}
    </label>
  );
}
function AwaitingNote({ data, investors }: { data: ResearchData; investors: Investor[] }) {
  const waiting = data.coverage.filter((c) => (c.status === "Awaiting filing" || c.status === "Not retained") && investors.some((i) => i.id === c.investorId && !i.paused));
  if (!waiting.length) return null;
  const name = (id: string) => investors.find((i) => i.id === id)?.name || id;
  return (
    <p className="awaiting-note" data-testid="awaiting-note">
      <Clock3 size={14} />
      {waiting[0].status === "Awaiting filing" ? awaitingLabel(data.period) : "Not retained for this quarter"}:{" "}
      {waiting.map((c) => `${name(c.investorId)}${c.status === "Awaiting filing" && c.comparedThrough ? ` (compared through ${quarter(c.comparedThrough)})` : ""}`).join(", ")}. Their moves from other quarters are left out of this view.
    </p>
  );
}
const n0 = (n: number) => n.toLocaleString("en-US");
function RowNote({ rows, valueScale }: { rows?: RowCounts; valueScale?: 1 | 1000 }) {
  if (!rows) return null;
  return (
    <small className="row-note" data-testid="row-note">
      {n0(rows.shares)} share rows compared · {n0(rows.options)} option rows · {n0(rows.other)} other rows excluded
      {valueScale === 1000 && " · values filed in $ thousands, shown in dollars"}
    </small>
  );
}
function LinkOut({
  url,
  children,
}: {
  url: string;
  children: React.ReactNode;
}) {
  return (
    <a
      data-testid="link-source"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
      <ExternalLink size={13} />
    </a>
  );
}
function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Dashboard />
    </QueryClientProvider>
  );
}

function Dashboard() {
  const mobileNav = useMobileNavigation();
  const initialRoute = parseRoute(window.location.hash);
  const [view, setView] = useState(initialRoute.view);
  const [pendingFiler, setPendingFiler] = useState<string | undefined>(initialRoute.filer);
  // v1.12: the filer id (Dossier) or CUSIP (Name Check) the page is about.
  const [target, setTarget] = useState(initialRoute.target || "");
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("All moves");
  const [investorFilter, setInvestorFilter] = useState(initialRoute.filer || "all");
  const [category, setCategory] = useState(initialRoute.congress ? "Congress" : "All sources");
  const [savedOnly, setSavedOnly] = useState(false);
  const [sort, setSort] = useState("flow");
  const [pageSize, setPageSize] = useState(25);
  const [crowdOnly, setCrowdOnly] = useState(false);
  const [compareA, setCompareA] = useState(initialRoute.compareA || "");
  const [compareB, setCompareB] = useState(initialRoute.compareB || "");
  const [limit, setLimit] = useState(25);
  const wideMoves = useMinWidth(1024);
  const [selected, setSelected] = useState<Move | null>(null);
  const desktopEvidence = useDesktopEvidence();
  const origin = useRef<HTMLElement | null>(null);
  const anchor = useRef<number | null>(null);
  const returnFocus = useRef(false);
  function openEvidence(m: Move, el: HTMLElement) {
    anchor.current = desktopEvidence ? el.getBoundingClientRect().top : null;
    origin.current = el;
    setSelected(m);
  }
  function closeEvidence() {
    const el = origin.current;
    anchor.current = desktopEvidence && el?.isConnected ? el.getBoundingClientRect().top : null;
    returnFocus.current = true;
    setSelected(null);
  }
  useLayoutEffect(() => {
    const el = origin.current;
    if (anchor.current !== null && el?.isConnected) window.scrollBy(0, el.getBoundingClientRect().top - anchor.current);
    anchor.current = null;
    if (!selected) {
      if (returnFocus.current) (el?.isConnected ? el : document.getElementById("main"))?.focus({preventScroll:true});
      returnFocus.current = false;
      return;
    }
    if (!desktopEvidence || !el) return;
    el.setAttribute("aria-current","true");
    const row = el.closest(".move-card,.overlap-row,li");
    row?.setAttribute("data-evidence-selected","");
    return () => {el.removeAttribute("aria-current"); row?.removeAttribute("data-evidence-selected");};
  }, [selected, desktopEvidence]);
  useLayoutEffect(() => {
    if (selected && !origin.current?.isConnected) setSelected(null);
  });
  const [addOpen, setAddOpen] = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [overlapMode, setOverlapMode] = useState("All patterns");
  // My Desk (default): only names this viewer follows. The Floor: the shared starter set, as everyone sees it.
  const [scope, setScope] = useState<Scope>(initialRoute.scope || readSavedScope() || "desk");
  const [followPending, setFollowPending] = useState<string | null>(null);
  useEffect(()=>{
    const reveal=()=>{if(window.innerWidth<=700)document.querySelector(".nav-item.selected")?.scrollIntoView({block:"nearest",inline:"nearest"});};
    reveal();window.addEventListener("resize",reveal);return()=>window.removeEventListener("resize",reveal);
  },[view]);
  const workspace = useQuery<WorkspaceState>({ queryKey: ["/api/workspace"] });
  const [period, setPeriod] = useState(initialRoute.period || "");
  useLayoutEffect(() => { setSelected(null); }, [view, target, period, scope, investorFilter, category]);
  // Same cache entry SourceRefresh polls; read here for the Follow button's Loading / Failed states.
  const trackedQuery = useQuery<{ filers: TrackedView[] }>({ queryKey: ["/api/tracked"], staleTime: 60_000 });
  const research = useQuery<ResearchData>({
    queryKey: ["/api/research", period],
    queryFn: async () => (await apiRequest("GET", `/api/research${period ? `?period=${period}` : ""}`)).json(),
    placeholderData: keepPreviousData,
  });
  const mutation = useMutation({
    mutationFn: async (s: WorkspaceState) =>
      (await apiRequest("PUT", "/api/workspace", s)).json(),
    onSuccess: (data: WorkspaceState) => {
      queryClient.setQueryData(["/api/workspace"], data);
      setNotice("Saved to your workspace.");
    },
    // Show the server's reason for a refused change (e.g. the follow cap); otherwise a generic retry note.
    onError: (e: Error) => {
      const m = /^4\d\d: (.*)$/s.exec(e.message);
      let reason = "";
      try { reason = m ? String(JSON.parse(m[1]).message || "") : ""; } catch { /* not JSON */ }
      setNotice(reason ? `${reason} Your previous settings are unchanged.` : "Could not save. Your previous settings are unchanged. Please try again.");
    },
  });
  const state = workspace.data,
    data = research.data;
  const addNotice = (msg: string) => setNotice((n) => (n && n !== msg ? `${n} ${msg}` : msg));
  function navigate(v: string) {
    setView(v);
    setSearch("");
    setLimit(25);
    setNotice("");
  }
  // Back/forward and pasted links: apply the hash to state.
  useEffect(() => {
    const first = parseRoute(window.location.hash);
    if (first.redirect && first.redirect !== window.location.hash) window.location.hash = first.redirect;
  }, []);
  useEffect(() => {
    const onHash = () => {
      // Only "#/..." hashes are routes; in-page anchors such as "#main" are left alone.
      if (window.location.hash && !window.location.hash.startsWith("#/")) return;
      const r = parseRoute(window.location.hash);
      if (r.redirect && r.redirect !== window.location.hash) {
        window.location.hash = r.redirect;
        return;
      }
      navigate(r.view);
      setTarget(r.target || "");
      if (QUARTER_VIEWS.includes(r.view)) setPeriod(r.period || "");
      if (SCOPE_VIEWS.includes(r.view)) setScope(r.scope || readSavedScope() || "desk");
      setCompareA(r.compareA || "");
      setCompareB(r.compareB || "");
      if (r.badQuarter) addNotice(badQuarterNote(r.badQuarter));
      if (r.view === "Congress") {
        setPendingFiler(undefined);
        setInvestorFilter("all");
        setCategory("Congress");
      } else if (r.filer) setPendingFiler(r.filer);
      else if (r.view === "Changes" || r.view === "Home" || r.view === "Cross-investor" || r.view === "Options") {
        setInvestorFilter("all");
        setCategory("All sources");
      }
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  // A /filers/:id link needs the watchlist to pick the right source filter; unknown ids fall back to all.
  useEffect(() => {
    if (!pendingFiler || !workspace.data) return;
    const inv = workspace.data.investors.find((i) => i.id === pendingFiler && !i.removed);
    // A starter name you don't follow opens on The Floor, with a Follow button.
    const floor = !inv ? floorInvestors().find((i) => i.id === pendingFiler) : undefined;
    const target = inv || floor;
    setInvestorFilter(target ? target.id : "all");
    if (target) setCategory(target.category === "13F" ? "All sources" : target.category);
    if (floor) setScope("floor");
    else if (!inv) addNotice("That investor isn't on your watchlist, so all investors are shown.");
    setPendingFiler(undefined);
  }, [pendingFiler, workspace.data]);
  // A filer page for a name you just unfollowed: keep showing it on The Floor (starter names) or widen to all.
  useEffect(() => {
    if (pendingFiler || !workspace.data || scope !== "desk" || investorFilter === "all") return;
    if (workspace.data.investors.some((i) => i.id === investorFilter && !i.removed)) return;
    if (floorInvestors().some((i) => i.id === investorFilter)) setScope("floor");
    else setInvestorFilter("all");
  }, [workspace.data, investorFilter, scope, pendingFiler]);
  // A linked quarter the app doesn't keep: the server answers with the latest comparison, so say so and drop q.
  useEffect(() => {
    if (!period || !research.isSuccess || research.isPlaceholderData || research.data.period === period) return;
    addNotice(`${quarter(period)} isn't kept in this app, so the latest comparison is shown. Older quarters are on EDGAR.`);
    setPeriod("");
  }, [period, research.isSuccess, research.isPlaceholderData, research.data?.period]);
  useEffect(() => {
    if (initialRoute.badQuarter) addNotice(badQuarterNote(initialRoute.badQuarter));
  }, []);
  useEffect(() => {
    const name = view === "Congress" || (view === "Changes" && category === "Congress") ? CONGRESS_NAME : view === "Name Check" ? "Name Check" : view === "Dossier" ? "Fund" : view === "Compare" ? "Compare" : view === "Home" ? "Home" : viewLabel(view);
    document.title = `${name} · Filing Watch`;
  }, [view, category]);
  const scopeBoot = useRef(!initialRoute.scope && !readSavedScope());
  useEffect(() => {
    if (!scopeBoot.current || !state) return;
    scopeBoot.current = false;
    if (!state.investors.some((i) => i.category === "13F" && !i.removed)) setScope("floor");
  }, [state]);
  // A viewer who already follows loaded funds lands on My Desk once. The Floor toggle still switches back.
  const deskSwitch = useRef(false);
  useEffect(() => {
    if (deskSwitch.current || !state || scope !== "floor") return;
    if (state.investors.some((i) => i.category === "13F" && !i.removed && i.id.startsWith("cik-"))) {
      deskSwitch.current = true;
      setScope("desk");
    }
  }, [state, scope]);
  // State -> hash. View changes add a history entry; filter and quarter changes replace the current one.
  const lastView = useRef(PAGE_SLUGS[view] ? `${view}|${target}` : view);
  useEffect(() => {
    if (pendingFiler) return;
    const congressPage = view === "Congress" || (view === "Changes" && investorFilter === "all" && category === "Congress");
    const current = parseRoute(window.location.hash);
    const extra = view === "Rotation"
      ? { rotationView: current.rotationView, metric: current.metric, sector: current.sector, fund: current.fund }
      : view === "Compare"
        ? { compareA: compareA || current.compareA, compareB: compareB || current.compareB }
        : undefined;
    const hash = routeHash(view, investorFilter, period, scope, target, congressPage, extra);
    // Opening another Dossier or Name Check is a new page too, so it gets its own history entry.
    const page = congressPage ? "Congress" : PAGE_SLUGS[view] ? `${view}|${target}` : view;
    if (window.location.hash !== hash) {
      const url = window.location.pathname + window.location.search + hash;
      if (lastView.current !== page) window.history.pushState(null, "", url);
      else window.history.replaceState(null, "", url);
    }
    lastView.current = page;
  }, [view, investorFilter, period, pendingFiler, scope, target, category, compareA, compareB]);
  useEffect(() => {
    try { localStorage.setItem(SCOPE_KEY, scope); } catch { /* storage unavailable */ }
  }, [scope]);
  function save(s: WorkspaceState) {
    setNotice("");
    mutation.mutate(s);
  }
  function updateInvestor(id: string, patch: Partial<Investor>) {
    if (state)
      save({
        ...state,
        investors: state.investors.map((i) =>
          i.id === id ? { ...i, ...patch } : i,
        ),
      });
  }
  const investors = state?.investors.filter((i) => !i.removed) || [];
  const onFloor = scope === "floor" && SCOPE_VIEWS.includes(view);
  const deskEmpty = SCOPE_VIEWS.includes(view) && !onFloor && !!state && investors.length === 0;
  const floor = useMemo(() => floorInvestors(), []);
  /** Names feeding the current view: your follows on My Desk, the starter set on The Floor. */
  const scoped = onFloor ? floor : investors;
  const scopedMap: Record<string, Investor> = Object.fromEntries(scoped.map((i) => [i.id, i]));
  // Name lookups: starter defaults, overridden by this viewer's entries (custom display names, removed names).
  const investorMap: Record<string, Investor> = Object.fromEntries(
    [...floor, ...(trackedQuery.data?.filers || []).map(trackedAsInvestor), ...(state?.investors || [])].map((i) => [i.id, i]),
  );
  const eligible = useMemo(
    () =>
      !data || !state
        ? []
        : data.moves.filter((m) => {
            const i = scopedMap[m.investorId];
            if (
              !i ||
              i.removed ||
              i.paused ||
              i.muted ||
              state.mutedSecurities.includes(m.cusip)
            )
              return false;
            if (m.reviewReasons?.length && !state.settings.includeReview)
              return false;
            if (m.relevance < state.settings.minWeight) return false;
            if (m.kind === "New position") return state.settings.includeNew;
            if (m.kind === "Full exit") return state.settings.includeExits;
            return Math.abs(m.change || 0) >= state.settings.minChange;
          }),
    [data, state, scope, onFloor],
  );
  // v1.13 Hot Tape: same names, thresholds and mutes as the feed; 13F shares only.
  const tape = useMemo(
    () => (!data || !state ? [] : hotTape(data.moves, scopedMap, state.settings, state.mutedSecurities)),
    [data, state, scope, onFloor],
  );
  const showTape = view === "Changes" && investorFilter === "all" && category !== "Congress";
  const fundCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of eligible) counts.set(m.cusip, (counts.get(m.cusip) || 0) + 1);
    return counts;
  }, [eligible]);
  const filtered = useMemo(
    () =>
      eligible
        .filter((m) => {
          const i = scopedMap[m.investorId] || investorMap[m.investorId];
          return (
            (investorFilter === "all" || m.investorId === investorFilter) &&
            (category === "All sources" || i.category === category) &&
            (kind === "All moves" ||
              m.kind === kind ||
              (kind === "Patterns" && m.pattern)) &&
            (!savedOnly || state?.saved.includes(m.id)) &&
            (!crowdOnly || (fundCounts.get(m.cusip) || 0) >= 2) &&
            `${m.company} ${m.cusip} ${i.name} ${i.firm}`
              .toLowerCase()
              .includes(search.toLowerCase())
          );
        })
        .sort((a, b) =>
          sort === "change"
            ? Math.abs(b.change ?? 100) - Math.abs(a.change ?? 100)
            : sort === "recent"
              ? b.filed.localeCompare(a.filed) || b.relevance - a.relevance
              : sort === "fund"
                ? (investorMap[a.investorId]?.name || "").localeCompare(investorMap[b.investorId]?.name || "")
                : sort === "funds"
                  ? (fundCounts.get(b.cusip) || 0) - (fundCounts.get(a.cusip) || 0)
                  : sort === "relevance"
                    ? b.relevance - a.relevance
                    : Math.abs(b.flow ?? 0) - Math.abs(a.flow ?? 0) || b.relevance - a.relevance,
        ),
    [eligible, investorFilter, category, kind, savedOnly, search, sort, state, crowdOnly, fundCounts, investorMap],
  );
  const groups = useMemo(() => {
    const map = new Map<string, Move[]>();
    for (const m of eligible) {
      const key = `${m.period}:${m.cusip}`;
      map.set(key, [...(map.get(key) || []), m]);
    }
    return [...map.values()]
      .filter((ms) => new Set(ms.map((m) => m.investorId)).size >= 2)
      .map((ms) => {
        const up = ms.filter((m) => tone(m) === "up").length,
          down = ms.length - up;
        return {
          moves: ms,
          name: ms[0].company,
          cusip: ms[0].cusip,
          up,
          down,
          label:
            up && down
              ? "Opposing moves"
              : up
                ? "Shared additions"
                : "Shared reductions",
        };
      })
      .sort((a, b) => b.moves.length - a.moves.length);
  }, [eligible]);
  useEffect(() => {
    setLimit(pageSize);
  }, [search, kind, category, investorFilter, savedOnly, pageSize, crowdOnly]);
  function toggleSaved(m: Move) {
    if (state)
      save({
        ...state,
        saved: state.saved.includes(m.id)
          ? state.saved.filter((id) => id !== m.id)
          : [...state.saved, m.id],
      });
  }
  function muteSecurity(m: Move) {
    if (state) {
      save({ ...state, mutedSecurities: [...state.mutedSecurities, m.cusip] });
      closeEvidence();
    }
  }
  /** Follow button state. pendingKey lets a search result show Loading before its watchlist entry exists. */
  function statusOf(id: string | undefined, pendingKey?: string) {
    if (followPending && (followPending === id || followPending === pendingKey)) return "Loading" as const;
    const inv = id ? state?.investors.find((i) => i.id === id) : undefined;
    const tracked = id ? trackedQuery.data?.filers.find((t) => t.id === id) : undefined;
    return followStatus(inv, { coverage: data?.coverage.find((c) => c.investorId === id), tracked });
  }
  function applyFollow(r: FollowResult, key: string) {
    if (r.action === "already") return;
    const inv = r.state.investors.find((i) => i.id === r.id)!;
    setNotice("");
    setFollowPending(key);
    mutation.mutate(r.state, {
      onSuccess: () => {
        const already = trackedQuery.data?.filers.some((t) => t.id === inv.id && t.state === "ready")
          || research.data?.coverage.some((c) => c.investorId === inv.id);
        if (inv.category === "13F") setScope("desk");
        setNotice(
          inv.category === "13F" && !isBuiltin(inv.id) && !already
            ? `Following ${inv.name}. ${QUEUED_HELP}`
            : `Following ${inv.name}. Their moves are now on My Desk.`,
        );
        queryClient.invalidateQueries({ queryKey: ["/api/research"] });
      },
      onSettled: () => setFollowPending(null),
    });
  }
  const followById = (id: string) => state && applyFollow(followKnown(state, id, trackedQuery.data?.filers.find((t) => t.id === id)), id);
  const followByCik = (m: { cik: string; entity: string }) => state && applyFollow(followCik(state, m), `cik:${m.cik}`);
  const openPending = () => {
    navigate("Watchlist");
    requestAnimationFrame(() => document.getElementById("pending-funds")?.scrollIntoView({ block: "start" }));
  };
  const isPage = !!PAGE_SLUGS[view] && !!target;
  const pageQuery = useQuery<DossierData | NameCheckData>({
    queryKey: ["/api/page", view, target, data?.period],
    enabled: isPage && !!data,
    retry: false,
    queryFn: async () => {
      const path = view === "Dossier" ? `/api/dossier/${encodeURIComponent(target)}` : `/api/name/${encodeURIComponent(target)}`;
      return (await apiRequest("GET", `${path}?period=${data!.period}`)).json();
    },
  });
  const pageError = (() => {
    if (!pageQuery.error) return undefined;
    const m = /^\d{3}: (.*)$/s.exec((pageQuery.error as Error).message);
    try { return m ? String(JSON.parse(m[1]).message || m[1]) : "Couldn't load this page. Try again."; } catch { return m ? m[1] : "Couldn't load this page. Try again."; }
  })();
  function openDossier(id: string) {
    setSelected(null);
    navigate("Dossier");
    setTarget(id);
    window.scrollTo(0, 0);
  }
  function openName(cusip: string) {
    setSelected(null);
    navigate("Name Check");
    setTarget(cusip.toUpperCase());
    window.scrollTo(0, 0);
  }
  function openFiler(id: string) {
    const followed = investors.some((i) => i.id === id);
    if (!followed && !floor.some((i) => i.id === id)) { navigate("Watchlist"); return; }
    navigate("Changes");
    setScope(followed ? "desk" : "floor");
    setInvestorFilter(id);
    const i = investorMap[id];
    setCategory(i?.category === "13F" || !i ? "All sources" : i.category);
  }
  const followButtonFor = (id: string, testId: string, compact = false) => (
    <FollowButton
      status={statusOf(id)}
      name={investorMap[id]?.name || id}
      testId={testId}
      compact={compact}
      onFollow={() => followById(id)}
      onUnfollow={() => setRemoveId(id)}
      onInfo={openPending}
    />
  );
  if (workspace.isLoading || research.isLoading)
    return (
      <div className="boot">
        <Activity size={28} />
        <h1>Filing Watch</h1>
        <p>Loading your research workspace…</p>
      </div>
    );
  if (!state || !data)
    return (
      <div className="boot">
        <h1>Workspace unavailable</h1>
        <p>We couldn’t load the saved snapshot. No data has been replaced.</p>
        <button
          data-testid="retry-load"
          className="primary"
          onClick={() => {
            workspace.refetch();
            research.refetch();
          }}
        >
          Try again
        </button>
      </div>
    );
  const compared = data.coverage.filter(
    (c) =>
      c.status === "Compared" && investors.some((i) => i.id === c.investorId),
  ).length;
  const tabs = [
    ["Changes", Activity],
    ["Cross-investor", GitCompareArrows],
    ["Rotation", LayoutGrid],
    ["Options", Layers],
    ["Congress", Landmark],
    ["Watchlist", Users],
    ["Dossiers", FolderOpen],
    ["Sources", FileText],
    ["Preferences", SlidersHorizontal],
  ] as const;
  return (
    <div className={`app-shell${desktopEvidence && selected ? " inspecting-move" : ""}`}>
      <a
        href="#main"
        className="skip-link"
        onClick={(e) => {
          // Move focus without replacing the route hash.
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        Skip to content
      </a>
      <aside className="sidebar">
        <div className="wordmark">
          Filing Watch<span className="tagline">{APP_TAGLINE}</span>
        </div>
        {!mobileNav && <nav aria-label="Primary">
          {([
            ["Explore", ["Home", "Rotation", "Dossiers", "Stocks", "Cross-investor"]],
            ["More", ["Options", "Congress", "Watchlist", "Sources"]],
          ] as const).map(([group, keys]) => (
          <div key={group}>
          <div className="nav-label">{group}</div>
          {keys.map((label) => {
            const Icon = tabs.find((t) => t[0] === label)?.[1] || FileText;
            const congressDesk = view === "Congress" || (view === "Changes" && category === "Congress" && investorFilter === "all");
            const selected = label === "Congress" ? congressDesk : label === "Cross-investor" ? view === "Cross-investor" : label === "Options" ? view === "Options" : label === "Home" ? view === "Home" : view === label;
            return (
            <button
              data-testid={`nav-${label}`}
              key={label}
              aria-current={selected ? "page" : undefined}
              className={`nav-item ${selected ? "selected" : ""}`}
              onClick={() => {
                if (label === "Dossiers") window.scrollTo(0, 0);
                setPendingFiler(undefined);
                setInvestorFilter("all");
                setSearch("");
                setKind("All moves");
                if (label === "Congress") {
                  setCategory("Congress");
                  navigate("Congress");
                  window.scrollTo(0, 0);
                  return;
                }
                if (label === "Home" || label === "Cross-investor" || label === "Options") setCategory("All sources");
                navigate(label);
              }}
            >
              <Icon size={18} />
              {navLabel(label)}
              {label === "Watchlist" && (
                <span className="nav-count">{investors.length}</span>
              )}
            </button>
            );
          })}
          </div>
          ))}
        </nav>}
        <div className="sidebar-foot">
          <button type="button" className="link-button" onClick={() => navigate("Preferences")}>Preferences</button>
          <span className="private-label"><ShieldCheck size={14} /> Private preview</span>
        </div>
      </aside>
      {mobileNav && <MobileNav current={view === "Congress" || (view === "Changes" && category === "Congress") ? "Congress" : view === "Dossier" ? "Dossiers" : view === "Name Check" || view === "Stocks" ? "Stocks" : view}
        onGo={key => {
          if (key === "Dossiers") window.scrollTo(0, 0);
          setPendingFiler(undefined);
          setInvestorFilter("all");
          setSearch("");
          if (key === "Congress" || key === "Changes" || key === "Home") {
            setCategory(key === "Congress" ? "Congress" : "All sources");
          }
          navigate(key);
          window.scrollTo(0, 0);
        }} />}
      <div className="workspace">
        <header className="topbar">
          <FindFiler
            state={state}
            statusOf={statusOf}
            onFollowId={followById}
            onFollowCik={followByCik}
            onUnfollow={(id) => setRemoveId(id)}
            onInfo={openPending}
            onOpen={openFiler}
          />
          <div className="top-meta">
            <StatusPill period={data.period} filed={data.coverage.flatMap((c) => c.filings.map((f) => f.filed)).sort().at(-1)} checkedAt={data.observedAt} check={data.filingCheck} fundCount={(onFloor ? floor : investors).filter((i) => i.category === "13F" && !i.paused && !i.muted && (onFloor || data.coverage.some((c) => c.investorId === i.id && c.filings.length))).length} />
            <DetailToggle />
            <ThemeToggle />
          </div>
        </header>
        <main id="main" tabIndex={-1}>
          <Suspense fallback={<p data-testid="page-loading">Loading this page…</p>}>
          <div className="page-heading" hidden={view === "Home"}>
            <div>
              <div className="eyebrow">
                {view === "Changes" && category === "Congress"
                  ? "HOUSE PERIODIC TRANSACTION REPORTS"
                  : view === "Changes" && category === "Commentary"
                    ? "PUBLIC COMMENTARY · LINKED ARTICLES"
                  : view === "Changes"
                  ? `13F SHARE CHANGES · ${quarter(data.previousPeriod)} → ${quarter(data.period)}`
                  : view === "Cross-investor"
                    ? "CROWD CHECK · SAME SECURITY, SAME QUARTER"
                    : view === "Rotation"
                    ? "SECTOR MAP · SIC-DERIVED SECTORS"
                    : view === "Dossier"
                    ? "DOSSIER · 13F FILER"
                    : view === "Name Check"
                    ? `NAME CHECK · CUSIP ${target}`
                    : "YOUR RESEARCH DESK"}
              </div>
              <h1>
                {view === "Dossier"
                  ? (pageQuery.data as DossierData | undefined)?.name || investorMap[target]?.firm || investorMap[target]?.name || "Dossier"
                  : view === "Name Check"
                  ? (pageQuery.data as NameCheckData | undefined)?.company || "Name Check"
                  : view === "Home"
                  ? "Home"
                  : view === "Congress" || (view === "Changes" && category === "Congress")
                  ? CONGRESS_NAME
                  : view === "Changes"
                  ? "Moves"
                  : view === "Cross-investor"
                    ? "Crowd"
                    : view === "Rotation"
                    ? "Sector map"
                    : view === "Options"
                    ? "The Options Book"
                    : view === "Watchlist"
                      ? "Watchlist"
                      : view === "Dossiers" ? "Dossiers"
                      : view === "Compare" ? "Compare"
                      : view === "Stocks"
                        ? "Stocks"
                      : view === "Sources"
                        ? "About the data"
                        : "Preferences"}
              </h1>
              <p>
                {view === "Dossier"
                  ? "One fund's full 13F: what it holds, what changed and how concentrated it is."
                  : view === "Name Check"
                  ? "Who holds this stock, who bought and who sold."
                  : view === "Changes" && category === "Congress"
                  ? "Stock trades reported by members of Congress and their households."
                  : view === "Changes"
                  ? "Which funds bought or sold which stocks last quarter, ranked by estimated dollars."
                  : view === "Cross-investor"
                    ? "Stocks that several followed funds changed in the same quarter, and whether they moved the same way."
                    : view === "Rotation"
                    ? "Where the followed funds added money and where they took it out, by sector."
                    : view === "Options"
                    ? "Calls and puts the funds reported, kept apart from share moves so a hedge is not mistaken for a sale."
                    : view === "Watchlist"
                      ? "The investors you follow. Change the list any time."
                      : view === "Dossiers" ? "One fund's full 13F: what it holds, what changed and how concentrated it is."
                      : view === "Compare" ? "How much of two share books is the same names."
                      : view === "Stocks" ? "Stocks the funds in this view bought or sold, largest estimated flow first."
                      : view === "Sources"
                        ? "What data is included, when it was filed, and what is missing."
                        : "Set how big a move must be before it shows up."}
              </p>
            </div>
            <div className="heading-actions">
            {SCOPE_VIEWS.includes(view) && (
              <div className="scope-toggle" role="group" aria-label={view==="Dossiers" ? "Which filers to show" : "Whose moves to show"}>
                {(["desk", "floor"] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    data-testid={`scope-${sc}`}
                    aria-pressed={scope === sc}
                    className={scope === sc ? "selected" : ""}
                    onClick={() => {
                      setScope(sc);
                      // A filer you don't follow isn't on My Desk; widen to everyone rather than show an empty feed.
                      if (sc === "desk" && investorFilter !== "all" && !investors.some((i) => i.id === investorFilter)) setInvestorFilter("all");
                      if (sc === "floor" && investorFilter !== "all" && !floor.some((i) => i.id === investorFilter)) setInvestorFilter("all");
                    }}
                  >
                    {sc === "desk" ? "My Desk" : "The Floor"}
                  </button>
                ))}
              </div>
            )}
            {view === "Changes" && investorFilter !== "all" && investorMap[investorFilter] &&
              followButtonFor(investorFilter, "follow-filer")}
            {view === "Dossier" && investorMap[target] && followButtonFor(target, "follow-dossier")}
            {view === "Watchlist" ? (
              <button
                data-testid="add-investor"
                className="primary"
                onClick={() => setAddOpen(true)}
              >
                <Plus size={17} />
                Add investor
              </button>
            ) : view === "Changes" ? (
              <button
                data-testid="edit-watchlist"
                className="button"
                onClick={() => navigate("Watchlist")}
              >
                <Users size={16} />
                Edit watchlist
              </button>
            ) : null}
            </div>
          </div>
          {view === "Stocks" && !deskEmpty && <StocksIndex moves={data.moves.filter((m) => { const i = scopedMap[m.investorId]; return !!i && !i.removed && !i.paused && !i.muted; })} visible={eligible} holders={new Map()} inScope={Object.values(scopedMap).filter((i) => i.category === "13F" && !i.removed && !i.paused && !i.muted).length} minChange={state?.settings.minChange ?? 0} minWeight={state?.settings.minWeight ?? 0} onOpen={openName} />}
          {view === "Home" && <HomeView period={period} scope={scope} onScope={(sc) => {
            setScope(sc);
            if (sc === "desk" && investorFilter !== "all" && !investors.some((i) => i.id === investorFilter)) setInvestorFilter("all");
            if (sc === "floor" && investorFilter !== "all" && !floor.some((i) => i.id === investorFilter)) setInvestorFilter("all");
          }} />}
          {view === "Congress" && <CongressFeed data={data.congress} readouts={data.readouts} investors={scoped} search={search} filter={target || "all"} />}
          {notice && (
            <div
              role="status"
              className={`notice ${mutation.isError ? "error" : ""}`}
              data-testid="save-status"
            >
              {notice}
              <button
                aria-label="Dismiss notification"
                data-testid="dismiss-notice"
                onClick={() => setNotice("")}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {deskEmpty && view!=="Dossiers" && (
            <EmptyDesk statusOf={(id) => statusOf(id, id)} onFollow={followById} onFloor={() => setScope("floor")} />
          )}
          {view === "Changes" && !deskEmpty && (
            <>
              {category !== "Congress" && <div className="metrics-strip">
                <div>
                  <span>Following</span>
                  <strong data-testid="metric-following">
                    {investors.length}
                    <small>names</small>
                  </strong>
                </div>
                <div>
                  <span>Filings compared</span>
                  <strong>
                    {compared}
                    <small>managers</small>
                  </strong>
                </div>
                <div>
                  <span>Meaningful changes</span>
                  <strong data-testid="metric-moves">
                    {eligible.length}
                    <small>meet your rules</small>
                  </strong>
                </div>
                <div>
                  <span>Shared securities</span>
                  <strong>
                    {groups.length}
                    <small>shared securities</small>
                  </strong>
                </div>
              </div>}
              <div className="scope-line">
                <ShieldCheck size={16} />
                <span>
                  SEC-sourced snapshot · {quarter(data.previousPeriod)} →{" "}
                  {quarter(data.period)} · Values as of quarter-end · Non-option shares only
                </span>
                <QuarterPicker data={data} value={period} onChange={setPeriod} busy={research.isFetching && research.isPlaceholderData} />
                <button
                  data-testid="scope-details"
                  onClick={() => navigate("Sources")}
                >
                  Scope & limitations
                  <ArrowUpRight size={14} />
                </button>
              </div>
              <AwaitingNote data={data} investors={scoped} />
              {category !== "Congress" && eligible.length > 0 && (
                <p className="what-changed" data-testid="what-changed">
                  {eligible.length} qualifying changes across {new Set(eligible.map((m) => m.investorId)).size} funds.
                  {(() => {
                    const added = [...eligible].filter((m) => (m.flow ?? 0) > 0).sort((a, b) => (b.flow ?? 0) - (a.flow ?? 0))[0];
                    const sold = [...eligible].filter((m) => (m.flow ?? 0) < 0).sort((a, b) => (a.flow ?? 0) - (b.flow ?? 0))[0];
                    return `${added ? ` Most added: ${added.company}.` : ""}${sold ? ` Most sold: ${sold.company}.` : ""}`;
                  })()}
                </p>
              )}
              {showTape && (
                <HotTape
                  items={tape}
                  title={`Most moved on ${onFloor ? "The Floor" : "My Desk"} · ${quarter(data.period)} vs ${quarter(data.previousPeriod)}`}
                  onOpen={openName}
                  onSeeAll={() => { setCrowdOnly(true); setSort("funds"); setCategory("All sources"); setKind("All moves"); setSavedOnly(false); }}
                />
              )}
              <div className="feed-layout">
                <section className="feed-panel" aria-label="Changes feed">
                  <div className="feed-tools">
                    <label className="searchbox">
                      <Search size={17} />
                      <input
                        data-testid="search-moves"
                        aria-label="Search companies or investors"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search company, investor or CUSIP"
                      />
                    </label>
                    <button
                      data-testid="toggle-saved"
                      disabled={category==="Congress"||category==="Commentary"}
                      className={`button ${savedOnly ? "active" : ""}`}
                      aria-pressed={savedOnly}
                      onClick={() => setSavedOnly(!savedOnly)}
                    >
                      <Bookmark
                        size={16}
                        fill={savedOnly ? "currentColor" : "none"}
                      />
                      Saved
                    </button>
                  </div>
                  <div className="filter-row">
                    <select
                      data-testid="filter-investor"
                      aria-label="Filter investor"
                      value={investorFilter}
                      onChange={(e) => {setInvestorFilter(e.target.value);const i=investorMap[e.target.value];if(i)setCategory(i.category==="13F"?"All sources":i.category);}}
                    >
                      <option value="all">All investors</option>
                      {scoped.map((i) => (
                        <option key={i.id} value={i.id}>
                          {shortName(i.name)}
                        </option>
                      ))}
                    </select>
                    <select
                      data-testid="filter-category"
                      aria-label="Filter disclosure category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                    >
                      <option value="All sources">Institutional 13F</option>
                      <option value="Congress">{CONGRESS_NAME}</option>
                      <option value="Commentary">Commentary</option>
                    </select>
                    <select
                      data-testid="sort-moves"
                      disabled={category==="Congress"||category==="Commentary"}
                      aria-label="Sort moves"
                      value={sort}
                      onChange={(e) => setSort(e.target.value)}
                    >
                      <option value="flow">Estimated flow</option>
                      <option value="relevance">Position relevance</option>
                      <option value="change">Share change</option>
                      <option value="recent">Recently filed</option>
                      <option value="fund">Fund name</option>
                      <option value="funds">Fund count</option>
                    </select>
                  </div>
                  <div className="move-tabs" aria-label="Move types">
                    {[
                      "All moves",
                      "New position",
                      "Full exit",
                      "Addition",
                      "Reduction",
                      "Patterns",
                    ].map((k) => (
                      <button
                        key={k}
                        disabled={category==="Congress"||category==="Commentary"}
                        data-testid={`kind-${k}`}
                        aria-pressed={kind === k}
                        className={kind === k ? "selected" : ""}
                        onClick={() => setKind(k)}
                      >
                        {k === "New position"
                          ? "New positions"
                          : k === "Full exit"
                            ? "Full exits"
                            : k}
                      </button>
                    ))}
                  </div>
                  <div className="result-line">
                    <span data-testid="result-count">
                      {category==="Congress"?"Household transactions":category==="Commentary"?"Public commentary":`${filtered.length} qualifying changes`}
                    </span>
                    <span>Share count, not price movement</span>
                    {category !== "Congress" && category !== "Commentary" && (
                      <>
                        <button type="button" className="button" data-testid="download-moves" onClick={() => {
                          const names = Object.fromEntries(Object.entries(investorMap).map(([id, i]) => [id, i.name]));
                          const blob = new Blob([movesCsv(filtered, names)], { type: "text/csv;charset=utf-8" });
                          const a = document.createElement("a");
                          a.href = URL.createObjectURL(blob);
                          a.download = "filing-watch-moves.csv";
                          a.click();
                          setTimeout(() => URL.revokeObjectURL(a.href), 10000);
                        }}>Download CSV</button>
                        <label>Rows
                          <select aria-label="Rows per page" value={pageSize} onChange={(e) => { const n = Number(e.target.value); setPageSize(n); setLimit(n); }}>
                            {[25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
                          </select>
                        </label>
                        {crowdOnly && <button type="button" className="button" onClick={() => setCrowdOnly(false)}>Clear 2+ funds</button>}
                      </>
                    )}
                  </div>
                  {category==="Congress"?<CongressFeed data={data.congress} readouts={data.readouts} investors={scoped} search={search} filter={investorFilter}/>:category==="Commentary"?<CommentaryFeed data={data.commentary} search={search} enabled={scoped.some(i=>i.id==="burry"&&!i.paused&&!i.muted)&&(investorFilter==="all"||investorFilter==="burry")}/>:filtered.length === 0 ? (
                    <div className="empty">
                      <ListFilter size={30} />
                      <h2>
                        {savedOnly
                            ? "Your research shortlist starts here"
                            : "No changes match these filters"}
                      </h2>
                      <p>
                        {savedOnly
                            ? "Save a change with the bookmark button to revisit it here."
                            : "Try another investor or adjust your thresholds. An empty feed is not proof of no trading activity."}
                      </p>
                      <button
                        className="button"
                        data-testid="reset-filters"
                        onClick={() => {
                          setSearch("");
                          setKind("All moves");
                          setInvestorFilter("all");
                          setCategory("All sources");
                          setSavedOnly(false);
                        }}
                      >
                        Reset filters
                      </button>
                    </div>
                  ) : wideMoves ? (
                    <MovesTable
                      rows={filtered.slice(0, limit)}
                      investorMap={investorMap}
                      saved={state.saved}
                      onOpen={openEvidence}
                      onToggleSaved={toggleSaved}
                      shortName={shortName}
                      initials={initials}
                    />
                  ) : (
                    <div className="move-list">
                      {filtered.slice(0, limit).map((m) => (
                        <article
                          className="move-card"
                          key={m.id}
                          data-testid={`move-${m.id}`}
                        >
                          <div className="move-top">
                            <div className="investor-byline">
                              <span className="mini-initial">
                                {initials(investorMap[m.investorId].name)}
                              </span>
                              <button type="button" className="byline-link" data-testid={`dossier-link-${m.id}`} onClick={() => openDossier(m.investorId)}>
                                {shortName(investorMap[m.investorId].name)}
                              </button>
                              <span className="source-type">13F</span>
                            </div>
                            <button
                              disabled={mutation.isPending}
                              data-testid={`save-${m.id}`}
                              aria-label={`${state.saved.includes(m.id) ? "Unsave" : "Save"} ${m.company}`}
                              className={`icon-button ${state.saved.includes(m.id) ? "bookmarked" : ""}`}
                              onClick={() => toggleSaved(m)}
                            >
                              <Bookmark
                                size={18}
                                fill={
                                  state.saved.includes(m.id)
                                    ? "currentColor"
                                    : "none"
                                }
                              />
                            </button>
                          </div>
                          <button
                            className="move-open"
                            data-testid={`open-${m.id}`}
                            onClick={e => openEvidence(m,e.currentTarget)}
                          >
                            <div>
                              <h2>{m.company}</h2>
                              <span className="security-class">
                                {m.securityClass} · CUSIP {m.cusip}
                              </span>
                            </div>
                            <div className={`move-delta ${tone(m)}`}>
                              <strong>{changeLabel(m)}</strong>
                              <span>reported shares</span>
                            </div>
                          </button>
                          <div className="move-bottom">
                            <div className="tags">
                              <span className={`tag ${tone(m)}`}>
                                {tone(m) === "up" ? (
                                  <ArrowUpRight size={13} />
                                ) : (
                                  <ArrowDownRight size={13} />
                                )}{" "}
                                <span data-testid={`tag-${m.id}`} title={m.label || m.kind}>{moveTag(m).text}</span>
                              </span>
                              {m.pattern && (
                                <span className="tag neutral">{m.pattern}</span>
                              )}
                              {!!m.reviewReasons?.length&&<span className="tag neutral">Review required</span>}
                              {outlierChips(m).map((chip) => <span key={chip} className="tag neutral">{chip}</span>)}
                            </div>
                            <span className="weight-label">
                              {pct(m.weightBefore)} → {pct(m.weightAfter)}
                              <span>share-book weight</span>
                            </span>
                          </div>
                          <p className="move-facts" data-testid={`facts-${m.id}`}>
                            Shares {num(m.previous)} → {num(m.current)}
                            {moveTag(m).detail ? ` · ${moveTag(m).detail}` : ""}
                          </p>
                          {m.exposure && <ExposureLine exposure={m.exposure} compact />}
                          <div className="move-evidence">
                            <span>
                              <Check size={13} /> {quarter(m.previousPeriod)} → {quarter(m.period)} · As of quarter-end {m.period} · Filed {m.filed}
                            </span>
                            {m.sources[0] && (
                              <a className="card-source" href={m.sources[0].url} target="_blank" rel="noopener noreferrer" data-testid={`source-${m.id}`}>
                                SEC filing <ExternalLink size={13} />
                              </a>
                            )}
                            <button
                              data-testid={`detail-${m.id}`}
                              onClick={e => openEvidence(m,e.currentTarget)}
                            >
                              View evidence
                              <ArrowRight size={14} />
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                  {filtered.length > limit && (
                    <button
                      className="load-more"
                      data-testid="load-more"
                      onClick={() => setLimit(limit + pageSize)}
                    >
                      Show {pageSize} more{" "}
                      <span>({filtered.length - limit} remaining)</span>
                    </button>
                  )}
                </section>
                <aside className="context-rail">
                  <section className="rail-section">
                    <div className="section-label">
                      <GitCompareArrows size={16} />
                      CROWD CHECK
                    </div>
                    <h2>Look for the overlap.</h2>
                    <p>
                      Shared changes can be a useful starting point, not a
                      consensus recommendation.
                    </p>
                    {groups.slice(0, 3).map((g) => (
                      <button
                        className="radar-row"
                        key={g.cusip}
                        data-testid={`radar-${g.cusip}`}
                        onClick={() => {
                          navigate("Cross-investor");
                          setSearch(g.name);
                        }}
                      >
                        <span>
                          <strong>{g.name}</strong>
                          <small>
                            {g.moves.length} investors · {g.label}
                          </small>
                        </span>
                        <ChevronRight size={16} />
                      </button>
                    ))}
                    <button
                      className="text-link"
                      data-testid="all-overlaps"
                      onClick={() => navigate("Cross-investor")}
                    >
                      Explore all overlaps
                      <ArrowRight size={15} />
                    </button>
                  </section>
                  <section className="rail-section">
                    <div className="section-label">
                      <SlidersHorizontal size={16} />
                      YOUR SIGNAL RULES
                    </div>
                    <div className="rule">
                      <span>Share-count change</span>
                      <strong>≥ {state.settings.minChange}%</strong>
                    </div>
                    <div className="rule">
                      <span>Position relevance</span>
                      <strong>≥ {state.settings.minWeight}%</strong>
                    </div>
                    <div className="rule">
                      <span>New positions / full exits</span>
                      <strong>
                        {state.settings.includeNew ? "On" : "Off"} /{" "}
                        {state.settings.includeExits ? "On" : "Off"}
                      </strong>
                    </div>
                    <p className="fine">
                      Relevance uses the larger of prior and current non-option
                      share-book weights.
                    </p>
                    <button
                      data-testid="edit-rules"
                      className="text-link"
                      onClick={() => navigate("Preferences")}
                    >
                      Adjust your rules
                      <ArrowRight size={15} />
                    </button>
                  </section>
                  <section className="quiet-note">
                    <Clock3 size={19} />
                    <h2>A disclosure is a snapshot.</h2>
                    <p>
                      Newly filed does not mean newly traded. Exact trade dates
                      and motives are not supplied by these 13F comparisons.
                    </p>
                    <LinkOut url="https://www.sec.gov/divisions/investment/13ffaq">
                      SEC reporting guide
                    </LinkOut>
                  </section>
                </aside>
              </div>
            </>
          )}
          {view === "Watchlist" && (
            <>
              <PendingFunds rows={pendingFollows(state.investors, trackedQuery.data?.filers || [], new Set(data.coverage.map((c) => c.investorId)))} />
              <div className="watchlist-toolbar">
                <label className="searchbox">
                  <Search size={17} />
                  <input
                    data-testid="search-watchlist"
                    aria-label="Search watchlist"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Find an investor"
                  />
                </label>
                <span>
                  {investors.filter((i) => !i.paused).length} unpaused ·{" "}
                  {investors.filter((i) => i.priority).length} priority
                </span>
                <FollowListTools
                  state={state}
                  busy={mutation.isPending}
                  onApply={(r) => {
                    setNotice("");
                    mutation.mutate(r.state, {
                      onSuccess: () => {
                        setNotice(`Followed ${r.added.length + r.restored.length} names from the list.${r.skipped.length ? ` ${r.skipped.length} skipped.` : ""} ${QUEUED_HELP}`);
                        queryClient.invalidateQueries({ queryKey: ["/api/research"] });
                      },
                    });
                  }}
                />
              </div>
              {!investors.length && (
                <EmptyDesk statusOf={(id) => statusOf(id, id)} onFollow={followById} onFloor={() => { navigate("Changes"); setScope("floor"); }} />
              )}
              <div className="watchlist-grid">
                {investors
                  .filter((i) =>
                    `${i.name} ${i.firm}`
                      .toLowerCase()
                      .includes(search.toLowerCase()),
                  )
                  .map((i) => {
                    const c = data.coverage.find((c) => c.investorId === i.id);
                    const fs = statusOf(i.id);
                    return (
                      <article
                        className={`investor-card ${i.paused ? "paused" : ""}`}
                        data-testid={`investor-${i.id}`}
                        key={i.id}
                      >
                        <div className="investor-head">
                          <span className="avatar">{initials(i.name)}</span>
                          <button
                            disabled={mutation.isPending}
                            data-testid={`star-${i.id}`}
                            className={`icon-button ${i.priority ? "starred" : ""}`}
                            aria-label={`${i.priority ? "Remove priority from" : "Prioritize"} ${i.name}`}
                            aria-pressed={i.priority}
                            onClick={() =>
                              updateInvestor(i.id, { priority: !i.priority })
                            }
                          >
                            <Star
                              size={19}
                              fill={i.priority ? "currentColor" : "none"}
                            />
                          </button>
                        </div>
                        <h2>
                          {i.category === "13F" ? (
                            <button type="button" className="link-button" data-testid={`watch-dossier-${i.id}`} onClick={() => openDossier(i.id)}>{i.name}</button>
                          ) : i.name}
                        </h2>
                        <p>{i.firm}</p>
                        <div className="tags">
                          <span className="tag neutral">
                            {i.category === "13F"
                              ? "Institutional 13F"
                              : i.category === "Congress"
                                ? CONGRESS_NAME
                                : "Commentary"}
                          </span>
                          <span
                            className={`tag ${c?.status === "Compared" ? "up" : fs === "Failed" ? "down" : "neutral"}`}
                            data-testid={`coverage-tag-${i.id}`}
                            aria-live="polite"
                          >
                            {fs==="Queued"?QUEUED:fs==="Scheduled"?SCHEDULED:fs==="Failed"?(trackedQuery.data?.filers.find((t)=>t.id===i.id)?.reason||FAIL_LOAD):fs==="Loading"?"Saving…":c?.status==="Awaiting filing"?`${awaitingLabel(data.period)} · compared through ${quarter(c.comparedThrough!)}`:c?.status==="Not retained"?"Not retained · older quarter on EDGAR":c?.status || (i.category==="Congress"&&data.congress?.reports.some(r=>r.investorId===i.id)?data.congress.trades.some(t=>t.investorId===i.id)?"Transactions + review":<a href={(data.congress?.reports.find(r=>r.investorId===i.id&&/review/i.test(r.status))||data.congress?.reports.find(r=>r.investorId===i.id))?.url||"#"} title={`${data.congress?.reports.filter(r=>/review/i.test(r.status)).length||0} House reports could not be parsed automatically. Open the PDF on the House site.`}>Reports need review</a>:i.id==="burry"&&data.commentary?"Articles linked":"Source only")}
                          </span>
                          {i.paused && (
                            <span className="tag neutral">Paused</span>
                          )}
                          {i.muted && (
                            <span className="tag neutral">Muted</span>
                          )}
                        </div>
                        <div className="investor-footer">
                          <LinkOut url={i.id==="burry"?"https://michaeljburry.substack.com/":i.url}>Source</LinkOut>
                          {(fs === "Queued" || fs === "Scheduled" || fs === "Failed") && followButtonFor(i.id, `follow-${i.id}`, true)}
                          <div className="actions">
                            <ImportButton id={i.id}/>
                            <button
                              disabled={mutation.isPending}
                              data-testid={`pause-${i.id}`}
                              className="icon-button"
                              title={i.paused ? "Resume feed" : "Pause feed"}
                              aria-label={`${i.paused ? "Resume" : "Pause"} ${i.name}`}
                              onClick={() =>
                                updateInvestor(i.id, { paused: !i.paused })
                              }
                            >
                              {i.paused ? (
                                <Play size={16} />
                              ) : (
                                <Pause size={16} />
                              )}
                              <span className="btn-label">{i.paused ? "Resume" : "Pause"}</span>
                            </button>
                            <button
                              disabled={mutation.isPending}
                              data-testid={`mute-${i.id}`}
                              className="icon-button"
                              title={i.muted ? "Unmute" : "Mute feed"}
                              aria-label={`${i.muted ? "Unmute" : "Mute"} ${i.name}`}
                              onClick={() =>
                                updateInvestor(i.id, { muted: !i.muted })
                              }
                            >
                              {i.muted ? (
                                <Volume2 size={16} />
                              ) : (
                                <VolumeX size={16} />
                              )}
                              <span className="btn-label">{i.muted ? "Unmute" : "Mute"}</span>
                            </button>
                            <button
                              disabled={mutation.isPending}
                              data-testid={`remove-${i.id}`}
                              className="icon-button"
                              aria-label={`Remove ${i.name}`}
                              onClick={() => setRemoveId(i.id)}
                            >
                              <Trash2 size={16} />
                              <span className="btn-label">Remove</span>
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
              </div>
              {state.investors.some((i) => i.removed) && (
                <section className="removed-list">
                  <h2>Removed names</h2>
                  <p>History is retained. Restore a name anytime.</p>
                  {state.investors
                    .filter((i) => i.removed)
                    .map((i) => (
                      <div key={i.id}>
                        <span>{i.name}</span>
                        <button
                          data-testid={`restore-${i.id}`}
                          className="button"
                          disabled={mutation.isPending}
                          onClick={() =>
                            updateInvestor(i.id, { removed: false })
                          }
                        >
                          <RotateCcw size={15} />
                          Restore
                        </button>
                      </div>
                    ))}
                </section>
              )}
              <div className="scope-line">
                <Info size={16} />
                <span data-testid="watchlist-footer">
                  New funds load with the next data refresh on GitHub. Until then they show &quot;Queued&quot;.
                </span>
              </div>
            </>
          )}
          {view === "Cross-investor" && !deskEmpty && (
            <>
              <div className="scope-line">
                <Info size={16} />
                <span>
                  Same CUSIP · {quarter(data.previousPeriod)} → {quarter(data.period)} · Your current thresholds
                  · Unpaused, unmuted names only
                </span>
                <QuarterPicker data={data} value={period} onChange={setPeriod} busy={research.isFetching && research.isPlaceholderData} />
              </div>
              <AwaitingNote data={data} investors={scoped} />
              <div className="feed-tools">
                <label className="searchbox">
                  <Search size={17} />
                  <input
                    data-testid="search-overlap"
                    aria-label="Search overlaps"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search security or CUSIP"
                  />
                </label>
                <select
                  aria-label="Overlap pattern"
                  data-testid="overlap-filter"
                  value={overlapMode}
                  onChange={(e) => setOverlapMode(e.target.value)}
                >
                  {[
                    "All patterns",
                    "Shared additions",
                    "Shared reductions",
                    "Opposing moves",
                  ].map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div className="overlap-grid">
                {groups
                  .filter(
                    (g) =>
                      (overlapMode === "All patterns" ||
                        g.label === overlapMode) &&
                      `${g.name} ${g.cusip}`
                        .toLowerCase()
                        .includes(search.toLowerCase()),
                  )
                  .map((g) => (
                    <section key={g.cusip} className="overlap-card">
                      <div className="overlap-heading">
                        <div>
                          <span className="section-label">
                            {g.moves.length} INVESTORS
                          </span>
                          <h2>
                            <button type="button" className="link-button" data-testid={`name-link-${g.cusip}`} onClick={() => openName(g.cusip)}>{g.name}</button>
                          </h2>
                          <small>CUSIP {g.cusip} · <button type="button" className="link-button" onClick={() => openName(g.cusip)}>Name Check</button></small>
                        </div>
                        <span className="tag neutral">{g.label}</span>
                      </div>
                      {g.moves.map((m) => (
                        <button
                          className="overlap-row"
                          key={m.id}
                          data-testid={`overlap-move-${m.id}`}
                          onClick={e => openEvidence(m,e.currentTarget)}
                        >
                          <span>
                            {shortName(investorMap[m.investorId].name)}
                            <small>{m.kind}</small>
                          </span>
                          <strong className={tone(m)} title={moveTag(m).detail || (m.previous != null && m.current != null ? `Shares ${m.previous.toLocaleString("en-US")} → ${m.current.toLocaleString("en-US")}` : undefined)}>{changeLabel(m)}</strong>
                          <ChevronRight size={15} />
                        </button>
                      ))}
                    </section>
                  ))}
              </div>
              <p className="page-fine">Share changes above 999% show as &gt;+999%. The exact percent and the share counts are on the row.</p>
              {!groups.some(
                (g) =>
                  (overlapMode === "All patterns" || g.label === overlapMode) &&
                  `${g.name} ${g.cusip}`
                    .toLowerCase()
                    .includes(search.toLowerCase()),
              ) && (
                <div className="empty">
                  <GitCompareArrows size={30} />
                  <h2>No overlaps in this view</h2>
                  <p>
                    Broaden the filters or lower your relevance threshold. Only
                    imported, qualifying changes are compared.
                  </p>
                </div>
              )}
            </>
          )}
          {view === "Options" && !deskEmpty && (
            <>
              <div className="scope-line">
                <Info size={16} />
                <span>
                  {quarter(data.previousPeriod)} → {quarter(data.period)} · Values as of quarter-end
                </span>
                <QuarterPicker data={data} value={period} onChange={setPeriod} busy={research.isFetching && research.isPlaceholderData} />
              </div>
              <AwaitingNote data={data} investors={scoped} />
              <OptionsView books={data.options || []} investors={scoped} onOpenDossier={openDossier} />
            </>
          )}
          {view === "Rotation" && !deskEmpty && (
            <>
              <div className="scope-line">
                <span>{quarter(data.previousPeriod)} → {quarter(data.period)}</span>
                <QuarterPicker data={data} value={period} onChange={setPeriod} busy={research.isFetching && research.isPlaceholderData} />
              </div>
              <RotationView scope={onFloor ? "floor" : "desk"} period={data.period} investorMap={investorMap} onOpenName={openName} onOpenDossier={openDossier}
                deskKey={investors.filter((i) => i.category === "13F" && !i.paused && !i.muted).map((i) => i.id).join(",")} />
            </>
          )}
          {view === "Compare" && (
            <CompareView a={compareA} b={compareB} period={period} investors={scoped} onPick={(which, id) => (which === "a" ? setCompareA(id) : setCompareB(id))} />
          )}
          {view === "Dossiers" && <>
            <div className="scope-line"><span>{onFloor ? "Starter 13F filers, including funds you do not follow." : "13F filers you follow, including paused and muted funds."}</span>
              <QuarterPicker data={data} value={period} onChange={setPeriod} busy={research.isFetching && research.isPlaceholderData}/></div>
            <LoadedFunds filers={trackedQuery.data?.filers || []} period={period} onOpen={openDossier} follow={(id) => followButtonFor(id, `loaded-follow-${id}`, true)} />
            <DossiersIndex investors={scoped} coverage={data.coverage} scope={scope} period={period} onFloor={()=>setScope("floor")}
              onOpen={openDossier} follow={id=>followButtonFor(id,`directory-follow-${id}`,true)}/>
          </>}
          {view === "Dossier" && (
            <>
            <div className="scope-line">
              <span>{quarter(data.previousPeriod)} → {quarter(data.period)}</span>
              <QuarterPicker data={data} value={period} onChange={setPeriod} busy={pageQuery.isFetching} />
            </div>
            {target && !pageQuery.data && (statusOf(target) === "Queued" || statusOf(target) === "Scheduled" || statusOf(target) === "Failed") ? (
              <FundNotLoaded status={statusOf(target) as "Queued" | "Scheduled" | "Failed"} name={investorMap[target]?.name || target} reason={trackedQuery.data?.filers.find((t) => t.id === target)?.reason || ""} onPending={openPending} />
            ) : (
            <DossierView
              d={pageQuery.data as DossierData | undefined}
              loading={pageQuery.isLoading}
              failed={target ? pageError : "Open a Dossier from a filer's name."}
              data={data}
              state={state}
              investor={investorMap[target]}
              coverage={data.coverage.find((c) => c.investorId === target)}
              book={data.options?.find((b) => b.investorId === target)}
              onOpenMove={openEvidence}
              onOpenName={openName}
              onMoves={() => openFiler(target)}
              onOptions={() => navigate("Options")}
            />
            )}
            </>
          )}
          {view === "Name Check" && !deskEmpty && (
            <>
              <div className="scope-line">
                <Info size={16} />
                <span>{quarter(data.previousPeriod)} → {quarter(data.period)} · Values as of quarter-end · Shares and options shown separately</span>
                <QuarterPicker data={data} value={period} onChange={setPeriod} busy={pageQuery.isFetching} />
              </div>
              <NameCheckView
                n={pageQuery.data as NameCheckData | undefined}
                loading={pageQuery.isLoading}
                failed={target ? pageError : "Open Name Check from a company name."}
                data={data}
                state={state}
                scopedMap={scopedMap}
                investorMap={investorMap}
                onOpenDossier={openDossier}
                onOpenName={openName}
                onOpenMove={openEvidence}
              />
            </>
          )}
          {view === "Sources" && (
            <>
              <div className="source-summary">
                <ShieldCheck size={22} />
                <div>
                  <h2>Source-backed. Snapshot-based.</h2>
                  <p>
                    {data.coverage.filter(c=>c.status==="Compared"&&investors.some(i=>i.id===c.investorId)).reduce((n,c)=>n+c.filings.length,0)} SEC documents imported across{" "}
                    {
                      data.coverage.filter((c) => c.status === "Compared"&&investors.some(i=>i.id===c.investorId))
                        .length
                    }{" "}
                    managers. Last data check {data.observedAt.slice(0,10)}. Data refreshes on a weekly schedule through GitHub. In-app notifications are not available.
                  </p>
                </div>
              </div>
              <div className="source-table">
                {investors.map((i) => {
                  const c = data.coverage.find((c) => c.investorId === i.id);
                  return (
                    <article key={i.id}>
                      <div>
                        <h2>{i.name}</h2>
                        <p>{i.firm}</p>
                        <span
                          className={`tag ${c?.status === "Compared" ? "up" : "neutral"}`}
                        >
                          {c?.status==="Awaiting filing"?`${awaitingLabel(data.period)} · compared through ${quarter(c.comparedThrough!)}`:c?.status==="Not retained"?"Not retained · older quarter on EDGAR":c?.status || (i.category==="Congress"&&data.congress?.reports.some(r=>r.investorId===i.id)?"PTR coverage / review":i.id==="burry"&&data.commentary?"Articles linked":"Source only")}
                        </span>
                      </div>
                      <div>
                        <p>
                          {c?.reason ||
                            (i.category === "Congress"
                              ? `Official PTR reports are indexed separately. Select ${CONGRESS_NAME} in The Moves source filter for parsed transactions and explicit review-needed reports. Scanned or ambiguous records are not promoted to verified trades.`
                              : i.category === "Commentary"
                                ? "Commentary is not a verified holdings feed. No current Scion 13F comparison is implied."
                                : "No filing comparison imported for this name.")}
                        </p>
                        {(c?.lastImport || c?.importError) && (
                          <p className="import-meta" data-testid={`import-meta-${i.id}`}>
                            {c.lastImport && `Last imported from SEC ${c.lastImport.slice(0, 10)} · ${new Set(c.filings.map((f) => f.period)).size} quarters retained`}
                            {c.importError && ` · Latest import attempt failed (${c.importError}). Last good data kept.`}
                          </p>
                        )}
                        <div className="filing-links">
                          {c?.filings.map((f) => (
                            <div key={f.url} className="filing-row">
                              <LinkOut url={f.url}>
                                {quarter(f.period)}
                                {f.amended ? " amendment" : ""} · filed {f.filed}
                              </LinkOut>
                              <RowNote rows={f.rows} valueScale={f.valueScale} />
                            </div>
                          ))}
                          {(!c || !c.filings.length) && (
                            <LinkOut url={i.id==="burry"?"https://michaeljburry.substack.com/":i.url}>Open source record</LinkOut>
                          )}
                          {i.category==="Congress"&&data.congress?.reports.filter(r=>r.investorId===i.id).map(r=><LinkOut key={r.reportId} url={r.url}>Filed {r.filed} · {r.status} · {r.rows} rows</LinkOut>)}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
              <section className="methodology">
                <h2>How to read the research</h2>
                <div className="method-grid">
                  <div>
                    <h3>Quarter-end snapshots, filed later</h3>
                    <p data-testid="fine-print-snapshot">
                      {SNAPSHOT_LINE}{" "}
                      The assumptions behind these figures are written up in the repository file docs/DATA-NOTES.md.
                      13F values are as of the last day of the quarter and are
                      often filed up to 45 days later, so they can be outdated
                      when they appear. A 13F reports long positions only.
                      Weights are share-book, not total AUM.                       The app keeps up to eight quarters on file. A fund with fewer
                      quarters shows only those. Older quarters stay on SEC EDGAR. Funds whose latest filing isn't in yet show
                      "Awaiting {quarter(data.period)} filing" for the quarter being compared.
                    </p>
                  </div>
                  <div>
                    <h3>Changes, not trade receipts</h3>
                    <p>
                      Share counts are matched by CUSIP and summed across
                      reporting rows. New and full-exit labels mean appearance
                      or disappearance from the compared non-option share
                      tables, not a confirmed purchase or sale.
                    </p>
                  </div>
                  <div>
                    <h3>Estimated trading flow</h3>
                    <p data-testid="fine-print-flow">{FLOW_RULE}</p>
                  </div>
                  <div>
                    <h3>Sectors and coverage</h3>
                    <p data-testid="fine-print-sectors">
                      {SECTOR_SOURCE_LINE} Each Filing Watch sector is a documented
                      range of SEC Standard Industrial Classification codes. An
                      issuer's SIC comes from its SEC submissions record, reached
                      through the SEC fails-to-deliver CUSIP list and SEC company
                      tickers. Funds and exchange-traded products are grouped as
                      Funds &amp; ETPs. ADRs with only the depositary SIC, and anything
                      with no SEC record, are Unclassified. Sector views show
                      the share of share-book value that is classified, with
                      Unclassified counted in the total. Ticker not available for this security
                      when the SEC company-ticker file does not contain a confident match.
                    </p>
                  </div>
                  <div>
                    <h3>A deliberately limited denominator</h3>
                    <p>
                      Share-book weight is a position’s reported value divided
                      by all imported non-option SH holdings in that filing. It
                      is not total AUM, net exposure or cash allocation. Values are whole dollars for
                      reports filed on or after January 3, 2023; earlier reports
                      used thousands and are converted. Principal-amount rows
                      (bonds, notes) are counted on each filing but excluded.
                    </p>
                  </div>
                  <div>
                    <h3>Options stay out of the signal</h3>
                    <p>
                      Put/call rows and principal-amount positions are excluded
                      from share moves; calls and puts are shown separately in
                      the Options tab. A reported-share exit can coexist with
                      options exposure. A 13F does not report short positions or
                      written options.
                    </p>
                    <LinkOut url="https://www.sec.gov/divisions/investment/13ffaq">
                      SEC 13F FAQ
                    </LinkOut>
                  </div>
                  <div>
                    <h3>What still requires judgment</h3>
                    <p>
                      Splits, mergers, CUSIP changes, confidential holdings and
                      reporting-scope changes can affect comparisons. Patterns
                      are mechanical observations, not statements of investor
                      intent. Check the source before acting.
                    </p>
                  </div>
                </div>
              </section>
            </>
          )}
          {view === "Preferences" && (
            <div className="preferences-layout">
              <SettingsForm
                settings={state.settings}
                busy={mutation.isPending}
                onSave={(settings) => save({ ...state, settings })}
              />
              <aside>
                <BackupControls busy={mutation.isPending} onRestore={restored=>save(restored)}/>
                <section className="rail-section">
                  <div className="section-label">
                    <BellOff size={17} />
                    DELIVERY STATUS
                  </div>
                  <h2>Scheduled refresh</h2>
                  <p>
                    Data refreshes automatically every Monday, and daily from the 14th to the 28th of February, May, August and November when most 13F filings arrive. Latest check: {data.observedAt.slice(0, 10)}.{" "}
                    <a href="https://github.com/Badrabu/13F_Tracker/actions/workflows/refresh.yml">Run a refresh now</a>
                  </p>
                  <div className="tag neutral">No notifications sent</div>
                </section>
                <section className="rail-section">
                  <h2>Muted securities</h2>
                  <p>Muted securities stay in the source data.</p>
                  {state.mutedSecurities.length === 0 ? (
                    <span className="fine">Nothing muted.</span>
                  ) : (
                    state.mutedSecurities.map((c) => (
                      <div className="muted-row" key={c}>
                        <span>
                          {data.moves.find((m) => m.cusip === c)?.company || c}
                        </span>
                        <button
                          disabled={mutation.isPending}
                          data-testid={`unmute-security-${c}`}
                          className="icon-button"
                          aria-label={`Unmute ${c}`}
                          onClick={() =>
                            save({
                              ...state,
                              mutedSecurities: state.mutedSecurities.filter(
                                (x) => x !== c,
                              ),
                            })
                          }
                        >
                          <Volume2 size={17} />
                        </button>
                      </div>
                    ))
                  )}
                </section>
                <section className="rail-section">
                  <h2>Your workspace storage</h2>
                  <p>
                    This is a private site on Cloudflare. Your watchlist and settings are stored for this browser on the server. Use Export in Watchlist to keep a copy.
                  </p>
                </section>
              </aside>
            </div>
          )}
          </Suspense>
          <footer className="footer">
            <span data-testid="footer-line">{FOOTER_LINE}</span>
            <span data-testid="app-version">{versionLabel(APP_SHA)}</span>
          </footer>
        </main>
      </div>
      {selected && <EvidenceSurface desktop={desktopEvidence} close={closeEvidence} selection={selected.id} title={selected.company}
        description={`${investorMap[selected.investorId]?.name || selected.investorId} · ${selected.securityClass} · CUSIP ${selected.cusip}`}>
              <div className="dialog-pages">
                <button type="button" className="link-button" data-testid="detail-name-check" onClick={() => openName(selected.cusip)}>
                  Name Check: who else holds this <ArrowRight size={14} />
                </button>
                <button type="button" className="link-button" data-testid="detail-dossier" onClick={() => openDossier(selected.investorId)}>
                  {shortName(investorMap[selected.investorId]?.name || "")} Dossier <ArrowRight size={14} />
                </button>
              </div>
              <div className="tags">
                <span className={`tag ${tone(selected)}`} data-testid="detail-tag">{moveTag(selected).text}</span>
                {moveTag(selected).detail && <span className="tag neutral">{moveTag(selected).detail}</span>}
                <span className="tag neutral">Filing-derived</span>
                {selected.pattern && (
                  <span className="tag neutral">{selected.pattern}</span>
                )}
              </div>
              <div className="detail-numbers">
                <div>
                  <span>Previous shares</span>
                  <strong>{num(selected.previous)}</strong>
                </div>
                <ArrowRight size={20} />
                <div>
                  <span>Current shares</span>
                  <strong>{num(selected.current)}</strong>
                </div>
              </div>
              <div className="detail-callout">
                <h3>Why it was flagged</h3>
                <p>
                  {selected.kind === "New position"
                    ? "Absent in the prior non-option share table; present in this one."
                    : selected.kind === "Full exit"
                      ? "Present in the prior non-option share table; absent in this one."
                      : `Reported share count ${selected.change! > 0 ? "increased" : "decreased"} ${Math.abs(selected.change!).toFixed(1)}%.`}{" "}
                  Position relevance is {pct(selected.relevance)} of the
                  reported share book.
                </p>
              </div>
              {selected.exposure && <ExposureLine exposure={selected.exposure} />}
              <p className="caveat"><Info size={16}/>{selected.optionContext}</p>
              {!!selected.reviewReasons?.length&&<div className="review-warning"><h3>Review required</h3>{selected.reviewReasons.map(reason=><p key={reason}>{reason}</p>)}</div>}
              <h3>Reported share history</h3>
              <div className="history-bars">
                {selected.history.map((h) => (
                  <div key={h.period}>
                    <span>{quarter(h.period)}</span>
                    <div className="bar-track">
                      <div
                        style={{
                          width: `${(h.shares / Math.max(...selected.history.map((x) => x.shares), 1)) * 100}%`,
                        }}
                      />
                    </div>
                    <strong>{num(h.shares)}</strong>
                  </div>
                ))}
              </div>
              <div className="detail-facts">
                <div>
                  <span>Reporting period</span>
                  <strong>{selected.period}</strong>
                </div>
                <div>
                  <span>Disclosure date</span>
                  <strong>{selected.filed}</strong>
                </div>
                <div>
                  <span>Exact trade dates</span>
                  <strong>Not disclosed</strong>
                </div>
                <div>
                  <span>Share-book weight</span>
                  <strong>
                    {pct(selected.weightBefore)} → {pct(selected.weightAfter)}
                  </strong>
                </div>
              </div>
              <h3>Original evidence</h3>
              <div className="filing-links">
                {selected.sources.map((s) => (
                  <div key={s.url} className="filing-row">
                    <LinkOut url={s.url}>{s.label}</LinkOut>
                    <RowNote rows={s.rows} valueScale={s.valueScale} />
                  </div>
                ))}
              </div>
              <p className="caveat">
                <Info size={16} />
                Share-change calculations exclude options, shorts and other assets.
                Option context is checked separately. Splits, corporate actions and reporting changes
                have not been independently adjusted. This is not proof of trade
                timing or motive.
              </p>
              <div className="dialog-actions">
                <button
                  data-testid="detail-save"
                  disabled={mutation.isPending}
                  className="primary"
                  onClick={() => toggleSaved(selected)}
                >
                  <Bookmark size={16} />
                  {state.saved.includes(selected.id)
                    ? "Unsave change"
                    : "Save for research"}
                </button>
                <button
                  disabled={mutation.isPending}
                  data-testid="mute-security"
                  className="button"
                  onClick={() => muteSecurity(selected)}
                >
                  <VolumeX size={16} />
                  Mute security
                </button>
              </div>
      </EvidenceSurface>}
      <InvestorForm
        open={addOpen}
        onOpenChange={setAddOpen}
        existing={state.investors}
        busy={mutation.isPending}
        onAdd={(i) => {
          const cik = i.category === "13F" ? cikFromUrl(i.url) : "";
          const next = cik ? followCik(state, { cik, entity: i.firm, name: i.name }).state : { ...state, investors: [...state.investors, i] };
          mutation.mutate(next, { onSuccess: () => setAddOpen(false) });
        }}
      />
      <Dialog open={!!removeId} onOpenChange={(o) => !o && setRemoveId(null)}>
        <DialogContent className="small-dialog">
          <DialogTitle>Remove from your watchlist?</DialogTitle>
          <DialogDescription>
            {investorMap[removeId || ""]?.name} will disappear from your feed.
            Their history will remain available if you restore them.
          </DialogDescription>
          <div className="dialog-actions">
            <button
              data-testid="cancel-remove"
              className="button"
              onClick={() => setRemoveId(null)}
            >
              Keep investor
            </button>
            <button
              data-testid="confirm-remove"
              className="danger-button"
              disabled={mutation.isPending}
              onClick={() => {
                if (removeId) updateInvestor(removeId, { removed: true });
                setRemoveId(null);
              }}
            >
              Remove investor
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

type SecMatch={cik:string;entity:string;latest13F:{period:string;filed:string;form:string}|null};
const cikOf=(url:string)=>{try{const u=new URL(url);const raw=u.searchParams.get("CIK")||u.searchParams.get("cik")||u.pathname.match(/\/data\/(\d+)\//)?.[1]||u.pathname.match(/CIK(\d+)\.json/)?.[1];return raw&&/^\d{1,10}$/.test(raw)?String(Number(raw)):null;}catch{return null;}};
const SUFFIX=new Set(["LLC","LP","L.P.","LTD","LTD.","INC","INC.","CO","CO.","PLC","AG","SA","NV","II","III","IV","LLP"]);
const niceName=(s:string)=>s.split(/\s+/).map(w=>SUFFIX.has(w.toUpperCase().replace(/,$/,""))?w.toUpperCase():w.charAt(0).toUpperCase()+w.slice(1).toLowerCase()).join(" ");
const quarterOf=(d:string)=>{const [y,m]=d.split("-");return `Q${Math.ceil(Number(m)/3)} ${y}`;};
function InvestorForm({
  open,
  onOpenChange,
  existing,
  busy,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  existing: Investor[];
  busy: boolean;
  onAdd: (i: Investor) => void;
}) {
  const [mode, setMode] = useState<"sec" | "other">("sec");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SecMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState("");
  const [picked, setPicked] = useState<SecMatch | null>(null);
  const [display, setDisplay] = useState("");
  const [error, setError] = useState("");
  const form = useForm({
    defaultValues: { name: "", firm: "", category: "Congress", url: "" },
  });
  useEffect(() => {
    if (open) {
      form.reset();
      setMode("sec"); setQuery(""); setResults([]); setPicked(null); setDisplay(""); setError(""); setSearched("");
    }
  }, [open]);
  useEffect(() => {
    const q = query.trim();
    if (mode !== "sec" || picked || (q.length < 2 && !/\d/.test(q))) { if(!picked){setResults([]);setSearched("");} return; }
    let live = true;
    const t = setTimeout(async () => {
      setSearching(true); setError("");
      try {
        const r = await apiRequest("GET", `/api/sec-search?q=${encodeURIComponent(q)}`);
        const j = await r.json();
        const all: SecMatch[] = j.results || [], filers = all.filter(r => r.latest13F);
        if (live) { setResults(filers.length ? filers : all); setSearched(q); }
      } catch (e) {
        if (live) {
          const raw = (e as Error).message.replace(/^\d+:\s*/, "");
          let text = "We couldn't reach SEC EDGAR just now. Try again in a minute, or paste the CIK.";
          try { const j = JSON.parse(raw); text = j.error?.message || j.message || text; } catch { if (raw && !/^\d/.test(raw)) text = raw; }
          setError(text);
        }
      } finally { if (live) setSearching(false); }
    }, 550);
    return () => { live = false; clearTimeout(t); };
  }, [query, mode, picked]);
  const existingCiks = new Map(existing.filter(i=>i.category==="13F").map(i => [cikOf(i.url), i] as const));
  const dup = picked ? existingCiks.get(picked.cik) : undefined;
  const stale = picked?.latest13F ? Date.now() - new Date(picked.latest13F.filed).getTime() > 200 * 864e5 : false;
  const addPicked = () => {
    if (!picked?.latest13F) return;
    if (dup) { setError(dup.removed ? `${dup.name} was removed earlier. Restore it from the watchlist instead.` : `${dup.name} is already on your watchlist.`); return; }
    const name = (display.trim() || niceName(picked.entity)).slice(0, 100);
    if (existing.some(i => !i.removed && i.name.toLowerCase() === name.toLowerCase())) { setError("That display name is already used. Choose a different one."); return; }
    onAdd({
      id: trackedId(picked.cik), name, firm: niceName(picked.entity).slice(0, 130), category: "13F",
      url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${picked.cik}&type=13F-HR`,
      priority: false, paused: false, muted: false, removed: false,
    });
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="small-dialog">
        <DialogTitle>Add an investor</DialogTitle>
        <DialogDescription>
          {mode === "sec"
            ? "Search SEC EDGAR by fund, manager or SEC ID (CIK). Filings are not in the site until the next data refresh. After you add, open Watchlist, Pending funds."
            : "Congressional and commentary sources are tracked from the link you provide and stay source-only unless supported."}
        </DialogDescription>
        <div className="add-mode" role="tablist" aria-label="Source type">
          <button type="button" role="tab" aria-selected={mode === "sec"} data-testid="mode-sec" className={mode === "sec" ? "active" : ""} onClick={() => { setMode("sec"); setError(""); }}>13F fund</button>
          <button type="button" role="tab" aria-selected={mode === "other"} data-testid="mode-other" className={mode === "other" ? "active" : ""} onClick={() => { setMode("other"); setError(""); }}>Other source</button>
        </div>
        {mode === "sec" ? (
          <div>
            {!picked ? (
              <>
                <label className="field">
                  Fund, manager or SEC ID
                  <input data-testid="input-sec-search" autoFocus value={query} maxLength={120} onChange={e => setQuery(e.target.value)} placeholder="e.g. Tiger Global, Icahn or 1167483" />
                </label>
                <div className="sec-results" aria-live="polite" data-testid="sec-results">
                  {searching && <p className="sec-hint"><Loader2 size={14} className="spin" /> Searching SEC EDGAR…</p>}
                  {!searching && searched && !results.length && !error && <p className="sec-hint">No SEC filers match “{searched}”. Try the fund’s legal name or its SEC ID.</p>}
                  {!searching && results.map(r => {
                    const already = existingCiks.get(r.cik);
                    return (
                      <button type="button" key={r.cik} data-testid={`sec-result-${r.cik}`} className="sec-result" disabled={!r.latest13F} onClick={() => { setPicked(r); setDisplay(""); setError(""); }}>
                        <span><strong>{niceName(r.entity)}</strong><small>SEC ID {r.cik}{already ? " · on your watchlist" : ""}</small></span>
                        <em className={r.latest13F ? "" : "muted"}>{r.latest13F ? `Latest 13F: ${quarterOf(r.latest13F.period)}` : "No 13F filings"}</em>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="sec-picked" data-testid="sec-picked">
                <div className="sec-picked-head">
                  <span><strong>{niceName(picked.entity)}</strong><small>SEC ID {picked.cik} · latest 13F {quarterOf(picked.latest13F!.period)}, filed {picked.latest13F!.filed}</small></span>
                  <button type="button" className="link-button" data-testid="change-pick" onClick={() => { setPicked(null); setError(""); }}>Change</button>
                </div>
                <label className="field">
                  Display name <small className="field-note">Optional, e.g. the manager’s name</small>
                  <input data-testid="input-display-name" value={display} maxLength={100} onChange={e => setDisplay(e.target.value)} placeholder={niceName(picked.entity)} />
                </label>
                {stale && !dup && <p className="sec-warn" data-testid="stale-warning">This filer’s latest 13F is more than six months old, so it may have stopped filing. You can still add it.</p>}
                {dup && <p className="sec-warn" data-testid="dup-warning">{dup.removed ? `Already in your list as ${dup.name} (removed). Restore it from the watchlist instead.` : `Already on your watchlist as ${dup.name}.`}</p>}
              </div>
            )}
            {error && <p role="alert" className="form-error">{error}</p>}
            <div className="dialog-actions">
              <button type="button" className="button" data-testid="cancel-add" onClick={() => onOpenChange(false)}>Cancel</button>
              <button type="button" className="primary" data-testid="submit-investor" disabled={busy || !picked || !!dup} onClick={addPicked}>
                {busy ? <Loader2 size={16} /> : <Plus size={16} />}Add to watchlist
              </button>
            </div>
          </div>
        ) : (
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit((v) => {
              try {
                const u = new URL(v.url);
                if (u.protocol !== "https:") throw Error();
              } catch {
                setError("Enter a valid HTTPS source URL.");
                return;
              }
              if (existing.some((i) => i.name.toLowerCase() === v.name.trim().toLowerCase())) {
                setError("This name already exists. Restore it if it was removed.");
                return;
              }
              onAdd({
                id: `custom-${Date.now()}`,
                name: v.name.trim(),
                firm: v.firm.trim(),
                category: v.category as Investor["category"],
                url: v.url.trim(),
                priority: false,
                paused: false,
                muted: false,
                removed: false,
              });
            })}
          >
            <label className="field">
              Name
              <input data-testid="input-investor-name" maxLength={100} {...form.register("name", { required: true, minLength: 2 })} required minLength={2} />
            </label>
            <label className="field">
              Office, publication or disclosure owner
              <input data-testid="input-investor-firm" {...form.register("firm", { required: true, minLength: 2 })} required minLength={2} maxLength={130} />
            </label>
            <label className="field">
              Source type
              <select data-testid="input-investor-category" {...form.register("category")}>
                <option value="Congress">Congressional disclosure</option>
                <option value="Commentary">Public commentary</option>
              </select>
            </label>
            <label className="field">
              Source URL
              <input data-testid="input-investor-url" type="url" {...form.register("url", { required: true })} required placeholder="https://…" maxLength={1500} />
            </label>
            {error && <p role="alert" className="form-error">{error}</p>}
            <div className="dialog-actions">
              <button type="button" className="button" data-testid="cancel-add" onClick={() => onOpenChange(false)}>Cancel</button>
              <button type="submit" className="primary" data-testid="submit-investor" disabled={busy}>
                {busy ? <Loader2 size={16} /> : <Plus size={16} />}Add to watchlist
              </button>
            </div>
          </form>
        </Form>
        )}
      </DialogContent>
    </Dialog>
  );
}
function SettingsForm({
  settings,
  busy,
  onSave,
}: {
  settings: Settings;
  busy: boolean;
  onSave: (s: Settings) => void;
}) {
  const form = useForm<Settings>({ defaultValues: settings });
  useEffect(() => {
    form.reset(settings);
  }, [settings]);
  return (
    <section className="settings-panel">
      <div className="section-label">MEANINGFUL-MOVE THRESHOLDS</div>
      <h2>Less noise. More intention.</h2>
      <p>
        Additions and reductions must meet both thresholds. New positions and
        full exits use the relevance threshold only.
      </p>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSave)}>
          <label className="setting-field">
            <span>
              <strong>Minimum share-count change</strong>
              <small>
                Absolute percentage change from prior reported shares.
              </small>
            </span>
            <div className="number-field">
              <input
                data-testid="setting-change"
                aria-label="Minimum share count change percent"
                type="number"
                min={0}
                max={10000}
                step={1}
                required
                {...form.register("minChange", {
                  valueAsNumber: true,
                  min: 0,
                  max: 10000,
                  required: true,
                })}
              />
              <span>%</span>
            </div>
          </label>
          <label className="setting-field">
            <span>
              <strong>Minimum position relevance</strong>
              <small>
                Larger of prior and current non-option share-book weight.
              </small>
            </span>
            <div className="number-field">
              <input
                data-testid="setting-weight"
                aria-label="Minimum position relevance percent"
                type="number"
                min={0}
                max={100}
                step={0.1}
                required
                {...form.register("minWeight", {
                  valueAsNumber: true,
                  min: 0,
                  max: 100,
                  required: true,
                })}
              />
              <span>%</span>
            </div>
          </label>
          <label className="setting-field">
            <span>
              <strong>Include new positions</strong>
              <small>
                Newly reported shares, not necessarily a first-ever investment.
              </small>
            </span>
            <input
              className="check-input"
              data-testid="setting-new"
              type="checkbox"
              {...form.register("includeNew")}
            />
          </label>
          <label className="setting-field">
            <span>
              <strong>Include full exits</strong>
              <small>
                No shares reported for the matched CUSIP in the current table.
              </small>
            </span>
            <input
              className="check-input"
              data-testid="setting-exits"
              type="checkbox"
              {...form.register("includeExits")}
            />
          </label>
          <label className="setting-field"><span><strong>Include review-needed changes</strong><small>Possible splits and CUSIP changes are hidden by default, not automatically adjusted.</small></span><input className="check-input" data-testid="setting-review" type="checkbox" {...form.register("includeReview")}/></label>
          <div className="dialog-actions">
            <button
              className="primary"
              data-testid="save-settings"
              type="submit"
              disabled={busy}
            >
              <Check size={16} />
              Save preferences
            </button>
            <button
              className="button"
              data-testid="reset-settings"
              type="button"
              disabled={busy}
              onClick={() => {
                form.reset({
                  minChange: 25,
                  minWeight: 1,
                  includeNew: true,
                  includeExits: true,
                  includeReview: false,
                });
              }}
            >
              Reset fields
            </button>
          </div>
        </form>
      </Form>
      <p className="fine">
        Patterns use three imported quarters. Re-entry, reversal and
        consecutive-addition labels describe reported share counts only.
      </p>
    </section>
  );
}
export default App;
