// Hash routes keep views bookmarkable on static hosting (the preview and pplx.app serve one index.html).
// #/changes  #/cross-investor  #/rotation (Sector map)  #/options  #/watchlist  #/sources  #/preferences  #/filers/:id
// v1.12 pages: #/dossiers/:id (one 13F filer)  #/names/:cusip (one security)
// Data views can carry the compared quarter: #/options?q=2026-Q2. No q means "follow the latest quarter".
export const VIEW_SLUGS: Record<string, string> = {
  Changes: "changes",
  "Cross-investor": "cross-investor",
  Rotation: "rotation",
  Options: "options",
  Watchlist: "watchlist",
  Dossiers: "dossiers",
  Compare: "compare",
  Sources: "sources",
  Preferences: "preferences",
};
/** Views that can show My Desk (default) or The Floor: #/changes?scope=floor */
export const SCOPE_VIEWS = ["Changes", "Cross-investor", "Rotation", "Options", "Name Check", "Dossiers", "Dossier", "Compare"];
/** Pages for one filer or one security; their id is in Route.target. */
export const PAGE_SLUGS: Record<string, string> = { Dossier: "dossiers", "Name Check": "names" };
export type Scope = "desk" | "floor";
/** Views whose content depends on the selected quarter. */
export const QUARTER_VIEWS = ["Changes", "Cross-investor", "Rotation", "Options", "Sources", "Dossier", "Name Check", "Dossiers", "Compare"];
export type RotationView = "bars" | "heat" | "quad";
export type FlowMetric = "usd" | "pct";
export type RouteQuery = { rotationView?: RotationView; metric?: FlowMetric; sector?: string; fund?: string; compareA?: string; compareB?: string };
const QUARTER_END: Record<string, string> = { "1": "03-31", "2": "06-30", "3": "09-30", "4": "12-31" };

/** "2026-Q2" -> "2026-06-30"; anything else -> undefined. */
export function quarterToPeriod(q: string): string | undefined {
  const m = /^(\d{4})-Q([1-4])$/i.exec(q.trim());
  return m ? `${m[1]}-${QUARTER_END[m[2]]}` : undefined;
}
/** "2026-06-30" -> "2026-Q2"; non-quarter-end dates -> undefined. */
export function periodToQuarter(p: string): string | undefined {
  const m = /^(\d{4})-(\d{2}-\d{2})$/.exec(p);
  const n = m && Object.keys(QUARTER_END).find((k) => QUARTER_END[k] === m[2]);
  return m && n ? `${m[1]}-Q${n}` : undefined;
}

const safeDecode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
export type Route = { view: string; filer?: string; target?: string; period?: string; badQuarter?: string; scope?: Scope; congress?: boolean } & RouteQuery;
export function parseRoute(hash: string): Route {
  const [path, query = ""] = hash.replace(/^#\/?/, "").split("?");
  const parts = path.split("/").filter(Boolean).map(safeDecode);
  const page = Object.keys(PAGE_SLUGS).find((v) => PAGE_SLUGS[v] === parts[0]);
  const route: Route =
    page && parts[1]
      ? { view: page, target: page === "Name Check" ? parts[1].toUpperCase() : parts[1] }
      : parts[0] === "filers" && parts[1]
      ? { view: "Changes", filer: parts[1] }
      : { view: Object.keys(VIEW_SLUGS).find((v) => VIEW_SLUGS[v] === parts[0]) || "Changes" };
  const params = new URLSearchParams(query), q = params.get("q");
  if (parts[0] === "congress") route.congress = true;
  if (params.get("scope") === "floor" && SCOPE_VIEWS.includes(route.view)) route.scope = "floor";
  if (q && QUARTER_VIEWS.includes(route.view)) {
    const period = quarterToPeriod(q);
    if (period) route.period = period;
    else route.badQuarter = q;
  }
  if (route.view === "Compare") {
    const a = params.get("a"), b = params.get("b");
    if (a) route.compareA = a;
    if (b) route.compareB = b;
  }
  if (route.view === "Rotation") {
    const viewMode = params.get("view");
    if (viewMode === "bars" || viewMode === "heat" || viewMode === "quad") route.rotationView = viewMode;
    const metric = params.get("metric");
    if (metric === "usd" || metric === "pct") route.metric = metric;
    const sector = params.get("sector");
    if (sector) route.sector = sector;
    const fund = params.get("fund");
    if (fund) route.fund = fund;
  }
  return route;
}
export function routeHash(view: string, filer?: string, period?: string, scope?: Scope, target?: string, congress = false, extra?: RouteQuery): string {
  const base =
    PAGE_SLUGS[view] && target
      ? `#/${PAGE_SLUGS[view]}/${encodeURIComponent(target)}`
      : view === "Changes" && filer && filer !== "all" ? `#/filers/${encodeURIComponent(filer)}` : congress && view === "Changes" ? "#/congress" : `#/${VIEW_SLUGS[view] || "changes"}`;
  const q = period && QUARTER_VIEWS.includes(view) ? periodToQuarter(period) : undefined;
  const params = [scope === "floor" && SCOPE_VIEWS.includes(view) ? "scope=floor" : "", q ? `q=${q}` : ""].filter(Boolean);
  if (view === "Rotation" && extra?.rotationView) params.push(`view=${extra.rotationView}`);
  if (view === "Rotation" && extra?.metric) params.push(`metric=${extra.metric}`);
  if (view === "Rotation" && extra?.sector) params.push(`sector=${encodeURIComponent(extra.sector)}`);
  if (view === "Rotation" && extra?.fund) params.push(`fund=${encodeURIComponent(extra.fund)}`);
  if (view === "Compare" && extra?.compareA) params.push(`a=${encodeURIComponent(extra.compareA)}`);
  if (view === "Compare" && extra?.compareB) params.push(`b=${encodeURIComponent(extra.compareB)}`);
  return params.length ? `${base}?${params.join("&")}` : base;
}
