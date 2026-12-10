// Hash routes. Canonical names are the v2 information architecture.
// Older hashes still resolve and set `redirect` so the address bar moves to the canonical URL.
export const VIEW_SLUGS: Record<string, string> = {
  Home: "home",
  Changes: "moves",
  "Cross-investor": "crowd",
  Rotation: "rotation",
  Options: "moves",
  Watchlist: "watchlist",
  Dossiers: "funds",
  Compare: "funds/compare",
  Sources: "sources",
  Preferences: "preferences",
  Congress: "congress",
  Index: "index",
  "Account": "account",
  "Sign in": "signin",
};
export const SCOPE_VIEWS = ["Home", "Changes", "Cross-investor", "Rotation", "Options", "Name Check", "Dossiers", "Dossier", "Compare", "Stocks"];
export const PAGE_SLUGS: Record<string, string> = { Dossier: "funds", "Name Check": "names" };
export type Scope = "desk" | "floor";
export const QUARTER_VIEWS = ["Home", "Changes", "Cross-investor", "Rotation", "Options", "Sources", "Dossier", "Name Check", "Dossiers", "Compare", "Stocks", "Index"];
export type RotationView = "bars" | "heat" | "quad";
export type FlowMetric = "usd" | "pct";
export type MovesTab = "all" | "crowd" | "options";
export type RouteQuery = { rotationView?: RotationView; metric?: FlowMetric; sector?: string; fund?: string; compareA?: string; compareB?: string; tab?: MovesTab };
const QUARTER_END: Record<string, string> = { "1": "03-31", "2": "06-30", "3": "09-30", "4": "12-31" };
const CONGRESS_IDS = new Set(["pelosi", "khanna"]);

export function quarterToPeriod(q: string): string | undefined {
  const m = /^(\d{4})-Q([1-4])$/i.exec(q.trim());
  return m ? `${m[1]}-${QUARTER_END[m[2]]}` : undefined;
}
export function periodToQuarter(p: string): string | undefined {
  const m = /^(\d{4})-(\d{2}-\d{2})$/.exec(p);
  const n = m && Object.keys(QUARTER_END).find((k) => QUARTER_END[k] === m[2]);
  return m && n ? `${m[1]}-Q${n}` : undefined;
}

const safeDecode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
export type Route = {
  view: string; filer?: string; target?: string; period?: string; badQuarter?: string; scope?: Scope;
  congress?: boolean; redirect?: string; tab?: MovesTab; ticker?: string;
} & RouteQuery;

function withQuery(path: string, params: URLSearchParams, drop: string[] = []): string {
  const next = new URLSearchParams(params);
  for (const key of drop) next.delete(key);
  const q = next.toString();
  return q ? `${path}?${q}` : path;
}

export function parseRoute(hash: string): Route {
  const [path, query = ""] = hash.replace(/^#\/?/, "").split("?");
  const parts = path.split("/").filter(Boolean).map(safeDecode);
  const params = new URLSearchParams(query);
  const route: Route = { view: "Home" };
  const head = parts[0] || "";

  if (head === "home" || head === "") route.view = "Home";
  else if (head === "crowd") {
    route.view = "Cross-investor";
    route.tab = "crowd";
  } else if (head === "moves") {
    const tab = params.get("tab");
    route.tab = tab === "crowd" || tab === "options" ? tab : "all";
    route.view = route.tab === "crowd" ? "Cross-investor" : route.tab === "options" ? "Options" : "Changes";
    const fund = params.get("fund");
    if (fund) route.filer = fund;
    if (route.tab === "crowd") {
      const next = new URLSearchParams(params);
      next.delete("tab");
      route.redirect = withQuery("#/crowd", next);
    }
  } else if (head === "changes") {
    route.view = "Changes";
    route.redirect = withQuery("#/moves", params);
  } else if (head === "cross-investor") {
    route.view = "Cross-investor";
    route.tab = "crowd";
    const next = new URLSearchParams(params);
    next.delete("tab");
    route.redirect = withQuery("#/crowd", next);
  } else if (head === "options") {
    route.view = "Options";
    route.tab = "options";
    const next = new URLSearchParams(params);
    next.set("tab", "options");
    route.redirect = withQuery("#/moves", next);
  } else if (head === "rotation" || head === "sectors") {
    route.view = "Rotation";
    if (head === "sectors") route.redirect = withQuery("#/rotation", params);
  } else if (head === "funds" && parts[1] === "compare") route.view = "Compare";
  else if (head === "funds" && parts[1]) { route.view = "Dossier"; route.target = parts[1]; }
  else if (head === "funds") route.view = "Dossiers";
  else if (head === "dossiers" && parts[1]) { route.view = "Dossier"; route.target = parts[1]; route.redirect = withQuery(`#/funds/${encodeURIComponent(parts[1])}`, params); }
  else if (head === "dossiers") { route.view = "Dossiers"; route.redirect = withQuery("#/funds", params); }
  else if (head === "compare") { route.view = "Compare"; route.redirect = withQuery("#/funds/compare", params); }
  else if (head === "names" && parts[1]) { route.view = "Name Check"; route.target = parts[1].toUpperCase(); }
  else if (head === "stocks" && parts[1]) { route.view = "Name Check"; route.ticker = parts[1].toUpperCase(); }
  else if (head === "stocks") route.view = "Stocks";
  else if (head === "congress" && parts[1]) { route.view = "Congress"; route.target = parts[1]; route.congress = true; }
  else if (head === "congress") { route.view = "Congress"; route.congress = true; }
  else if (head === "watchlist") route.view = "Watchlist";
  else if (head === "sources") route.view = "Sources";
  else if (head === "preferences") route.view = "Preferences";
  else if (head === "index") route.view = "Index";
  else if (head === "account") route.view = "Account";
  else if (head === "signin") route.view = "Sign in";
  else if (head === "filers" && parts[1]) {
    if (CONGRESS_IDS.has(parts[1])) {
      route.view = "Congress";
      route.target = parts[1];
      route.congress = true;
      route.redirect = withQuery(`#/congress/${encodeURIComponent(parts[1])}`, params);
    } else {
      route.view = "Dossier";
      route.target = parts[1];
      route.redirect = withQuery(`#/funds/${encodeURIComponent(parts[1])}`, params);
    }
  } else if (head === "filers") route.view = "Changes";
  else route.view = "Home";

  const q = params.get("q");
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
  const tab = extra?.tab || (view === "Options" ? "options" : undefined);
  let base = "#/home";
  if (view === "Home") base = "#/home";
  else if (congress || view === "Congress") base = target ? `#/congress/${encodeURIComponent(target)}` : "#/congress";
  else if (view === "Dossier" && target) base = `#/funds/${encodeURIComponent(target)}`;
  else if (view === "Name Check" && target) base = `#/names/${encodeURIComponent(target)}`;
  else if (view === "Name Check" && extra?.fund) base = `#/stocks/${encodeURIComponent(extra.fund)}`;
  else if (view === "Stocks") base = "#/stocks";
  else if (view === "Compare") base = "#/funds/compare";
  else if (view === "Dossiers") base = "#/funds";
  else if (view === "Cross-investor") base = "#/crowd";
  else if (view === "Changes" || view === "Options") base = "#/moves";
  else if (VIEW_SLUGS[view]) base = `#/${VIEW_SLUGS[view]}`;
  const q = period && QUARTER_VIEWS.includes(view) ? periodToQuarter(period) : undefined;
  const params = [
    scope === "floor" && SCOPE_VIEWS.includes(view) ? "scope=floor" : "",
    q ? `q=${q}` : "",
    tab && tab !== "all" ? `tab=${tab}` : "",
    (view === "Changes" || view === "Cross-investor" || view === "Options") && filer && filer !== "all" ? `fund=${encodeURIComponent(filer)}` : "",
  ].filter(Boolean);
  if (view === "Rotation" && extra?.rotationView) params.push(`view=${extra.rotationView}`);
  if (view === "Rotation" && extra?.metric) params.push(`metric=${extra.metric}`);
  if (view === "Rotation" && extra?.sector) params.push(`sector=${encodeURIComponent(extra.sector)}`);
  if (view === "Rotation" && extra?.fund) params.push(`fund=${encodeURIComponent(extra.fund)}`);
  if (view === "Compare" && extra?.compareA) params.push(`a=${encodeURIComponent(extra.compareA)}`);
  if (view === "Compare" && extra?.compareB) params.push(`b=${encodeURIComponent(extra.compareB)}`);
  return params.length ? `${base}?${params.join("&")}` : base;
}
