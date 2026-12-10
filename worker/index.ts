// Cloudflare Worker for the Filing Watch desk.
// Read APIs are precomputed into dist/public/cf by script/build-cloudflare.ts.
// Each browser gets its own watchlist in a Durable Object. Built-in filings need no Supabase.
import { DurableObject } from "cloudflare:workers";
import { workspaceStateSchema, type RefreshState, type WorkspaceState } from "../shared/schema";
import { cikFromUrl, isBuiltin } from "../shared/follows";
import { rotationIds, type RotationData } from "../shared/rotation";
import { initialState } from "../shared/seed";
import { searchFilers, secSearchError } from "../server/secSearch";
import { FOLLOW_CAP } from "../shared/limits";
import { overCap, SEARCH_TOO_FAST, SEARCH_TOO_LONG, QUEUED, SCHEDULED, FAIL_LOAD } from "../shared/copy";
import type { TrackedView } from "../shared/tracked";
import { buildRotation } from "./rotationRoute";
import { buildDeskHome } from "./deskHomeRoute";
import { builtCrowd, builtStocks } from "./stocksRoute";
import { handleAccounts, type AccountEnv } from "./accountsRoute";

interface Env extends AccountEnv {
  ASSETS: Fetcher;
  WORKSPACE: DurableObjectNamespace<WorkspaceStore>;
}

const IDLE: RefreshState = { running: false, current: "Idle", completed: 0, total: 0, results: [] };
const PERIOD = /^\d{4}-\d{2}-\d{2}$/;
const FILER = /^[a-zA-Z0-9_-]{1,80}$/;
const CUSIP = /^[0-9A-Z]{9}$/;
const COOKIE = "fw_visitor";

export class WorkspaceStore extends DurableObject<Env> {
  async getWorkspace(): Promise<WorkspaceState> {
    return (await this.ctx.storage.get<WorkspaceState>("ws")) || structuredClone(initialState);
  }
  async putWorkspace(value: WorkspaceState): Promise<WorkspaceState> {
    await this.ctx.storage.put("ws", value);
    return value;
  }
  async getRefresh(): Promise<RefreshState> {
    return (await this.ctx.storage.get<RefreshState>("refresh")) || IDLE;
  }
  async putRefresh(value: RefreshState): Promise<RefreshState> {
    await this.ctx.storage.put("refresh", value);
    return value;
  }
}

const followCapError = (before: WorkspaceState, after: WorkspaceState) => {
  const count = (ws: WorkspaceState) => ws.investors.filter((i) => !i.removed).length;
  const n = count(after);
  if (n <= FOLLOW_CAP || n <= count(before)) return null;
  return overCap(FOLLOW_CAP);
};

const json = (body: unknown, status = 200, headers?: Headers) => {
  const h = headers || new Headers();
  h.set("content-type", "application/json; charset=utf-8");
  if (!h.has("cache-control")) h.set("cache-control", "private, no-store");
  return new Response(JSON.stringify(body), { status, headers: h });
};

const fail = (status: number, message: string, headers?: Headers) => json({ message }, status, headers);

function visitor(request: Request): { id: string; headers: Headers } {
  const headers = new Headers();
  const raw = request.headers.get("cookie") || "";
  const found = raw.split(";").map((p) => p.trim()).find((p) => p.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || "";
  if (/^[a-f0-9]{32}$/.test(found)) return { id: found, headers };
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const id = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  headers.set("set-cookie", `${COOKIE}=${id}; HttpOnly; Path=/; SameSite=Lax; Max-Age=31536000${secure}`);
  return { id, headers };
}

type Meta = { defaultPeriod: string; periods: string[]; filers: string[]; sectorNames: Record<string, string> };
let metaCache: Meta | undefined;

async function meta(request: Request, env: Env): Promise<Meta> {
  if (metaCache) return metaCache;
  const res = await env.ASSETS.fetch(new URL("/cf/meta.json", request.url));
  if (!res.ok) throw Object.assign(new Error("Filing data is not built."), { status: 503 });
  metaCache = await res.json() as Meta;
  return metaCache;
}

function periodOf(url: URL, built: Meta) {
  const asked = url.searchParams.get("period") || "";
  return PERIOD.test(asked) && built.periods.includes(asked) ? asked : built.defaultPeriod;
}

/** Assets SPA fallback returns 200 HTML for missing /cf/* files; never treat that as JSON. */
async function cfJson<T>(env: Env, request: Request, pathname: string): Promise<T | null> {
  const asset = await env.ASSETS.fetch(new URL(pathname, request.url));
  const type = (asset.headers.get("content-type") || "").toLowerCase();
  if (!asset.ok || !type.includes("json")) return null;
  try { return await asset.json() as T; }
  catch { return null; }
}

async function research(request: Request, env: Env, built: Meta) {
  const period = periodOf(new URL(request.url), built);
  const name = period === built.defaultPeriod && !new URL(request.url).searchParams.get("period")
    ? "research-default.json"
    : `research-${period}.json`;
  const body = await cfJson<unknown>(env, request, `/cf/${name}`);
  if (!body) return fail(404, "That quarter is not in the built-in filings.");
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300" });
  return new Response(JSON.stringify(body), { headers });
}

const searchGate = new Map<string, number>();

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/") && url.pathname !== "/api") return env.ASSETS.fetch(request);
    const { id, headers } = visitor(request);
    try {
      if (request.method === "GET" && url.pathname === "/api/storage") return json({ mode: "cloudflare" }, 200, headers);
      const account = await handleAccounts(request, env, url);
      if (account) return account;
      const store = env.WORKSPACE.get(env.WORKSPACE.idFromName(id));
      if (request.method === "GET" && url.pathname === "/api/workspace") return json(await store.getWorkspace(), 200, headers);
      if (request.method === "GET" && url.pathname === "/api/refresh") return json(await store.getRefresh(), 200, headers);
      if (request.method === "GET" && url.pathname === "/api/backup") {
        headers.set("content-disposition", "attachment; filename=\"filing-watch-workspace.json\"");
        return json({ format: "filing-watch-workspace-v1", exportedAt: new Date().toISOString(), workspace: await store.getWorkspace() }, 200, headers);
      }
      const built = await meta(request, env);
      if (request.method === "GET" && url.pathname === "/api/home") {
        const period = periodOf(url, built);
        const scope = url.searchParams.get("scope") === "desk" ? "desk" : "floor";
        if (scope === "desk") {
          const ws = await store.getWorkspace();
          const ids = rotationIds("desk", ws.investors);
          const names = Object.fromEntries(ws.investors.map((i) => [i.id, i.name]));
          const page = await buildDeskHome(ids, names, built, period, (file) => cfJson(env, request, file));
          headers.set("cache-control", "private, max-age=60");
          return json(page, 200, headers);
        }
        const name = period === built.defaultPeriod && !url.searchParams.get("period") ? "home-default.json" : `home-${period}.json`;
        const page = await cfJson<unknown>(env, request, `/cf/${name}`);
        if (!page) return fail(404, "That quarter's summary is not built.", headers);
        headers.set("cache-control", "public, max-age=300");
        return json(page, 200, headers);
      }
      if (request.method === "GET" && url.pathname === "/api/research") {
        const res = await research(request, env, built);
        headers.forEach((v, k) => res.headers.set(k, v));
        return res;
      }
      const dossierId = url.pathname.match(/^\/api\/dossier\/([^/]+)$/);
      if (request.method === "GET" && dossierId) {
        const fid = decodeURIComponent(dossierId[1] || "");
        if (!FILER.test(fid)) return fail(400, "Invalid filer.", headers);
        const period = periodOf(url, built);
        const page = await cfJson<unknown>(env, request, `/cf/dossier/${fid}/${period}.json`);
        if (!page) return fail(404, "That filer isn't on your desk or The Floor.", headers);
        headers.set("cache-control", "public, max-age=300");
        return json(page, 200, headers);
      }
      const nameId = url.pathname.match(/^\/api\/name\/([^/]+)$/);
      if (request.method === "GET" && nameId) {
        const cusip = decodeURIComponent(nameId[1] || "").toUpperCase();
        if (!CUSIP.test(cusip)) return fail(400, "A CUSIP is 9 letters and digits.", headers);
        const period = periodOf(url, built);
        const shard = await cfJson<Record<string, unknown>>(env, request, `/cf/name/${period}/${cusip.slice(0, 2)}.json`) || {};
        const page = shard[cusip] || { cusip, company: "", securityClass: "", period, rows: [], related: [] };
        headers.set("cache-control", "public, max-age=300");
        return json(page, 200, headers);
      }
      if (request.method === "GET" && url.pathname === "/api/rotation") {
        const period = periodOf(url, built);
        const scope = url.searchParams.get("scope") === "floor" ? "floor" : "desk";
        const sectorParam = url.searchParams.get("sector") || "";
        const sector = /^[a-z-]{1,40}$/.test(sectorParam) && built.sectorNames[sectorParam] ? sectorParam : undefined;
        const fundParam = url.searchParams.get("fund") || "";
        const fund = /^[a-zA-Z0-9_-]{1,80}$/.test(fundParam) ? fundParam : undefined;
        const ids = rotationIds(scope, (await store.getWorkspace()).investors, fund);
        if (scope === "floor" && !fund && !sector) {
          const baked = await cfJson<RotationData>(env, request, `/cf/rotation-floor-${period}.json`);
          if (baked) {
            headers.set("cache-control", "public, max-age=300");
            return json(baked, 200, headers);
          }
        }
        const page = await buildRotation(ids, built, period, scope, sector, (file) => cfJson(env, request, file));
        return json(page, 200, headers);
      }
      if (request.method === "GET" && (url.pathname === "/api/stocks" || url.pathname === "/api/crowd")) {
        const period = periodOf(url, built);
        const scope = url.searchParams.get("scope") === "floor" ? "floor" : "desk";
        const ids = rotationIds(scope, (await store.getWorkspace()).investors);
        const page = url.pathname === "/api/stocks"
          ? await builtStocks(scope, ids, period, (file) => cfJson(env, request, file))
          : await builtCrowd(scope, ids, period, (file) => cfJson(env, request, file));
        headers.set("cache-control", scope === "floor" ? "public, max-age=300" : "private, max-age=60");
        return json(page, 200, headers);
      }
      if (request.method === "GET" && url.pathname === "/api/registry") {
        const page = await cfJson<unknown>(env, request, "/cf/registry.json");
        if (!page) return fail(404, "The fund registry is not built.", headers);
        headers.set("cache-control", "public, max-age=300");
        return json(page, 200, headers);
      }
      if (request.method === "GET" && url.pathname === "/api/holdings") {
        const period = periodOf(url, built);
        const page = await cfJson<unknown>(env, request, `/cf/holdings-${period}.json`);
        if (!page) return fail(404, "That quarter's holdings are not built.", headers);
        headers.set("cache-control", "public, max-age=300");
        return json(page, 200, headers);
      }
      if (request.method === "GET" && url.pathname === "/api/meta") {
        const page = await cfJson<unknown>(env, request, "/cf/meta.json");
        headers.set("cache-control", "public, max-age=300");
        return json(page || {}, 200, headers);
      }
      if (request.method === "GET" && url.pathname === "/api/tracked") {
        const body = await cfJson<{ filers: TrackedView[] }>(env, request, "/cf/tracked.json");
        headers.set("cache-control", "public, max-age=60");
        return json(body || { filers: [] }, 200, headers);
      }
      if (request.method === "GET" && url.pathname === "/api/sec-search") {
        const q = url.searchParams.get("q") || "";
        if (q.length > 120) return json({ error: { code: "query_too_long", message: SEARCH_TOO_LONG } }, 400, headers);
        const now = Date.now();
        if (now - (searchGate.get(id) || 0) < 500) return json({ error: { code: "rate_limited", message: SEARCH_TOO_FAST } }, 429, headers);
        searchGate.set(id, now);
        if (searchGate.size > 500) searchGate.clear();
        try {
          const body = await searchFilers(q);
          const results = body.results.map((r) => ({ ...r, entity: r.name, latest13F: r.latest13F ? { period: r.latest13F.period || "", filed: r.latest13F.filed, form: "13F-HR" } : null }));
          return json({ ...body, results }, 200, headers);
        } catch (e) {
          const err = secSearchError(e);
          return json(err.body, err.status, headers);
        }
      }
      if (request.method === "POST" && url.pathname === "/api/refresh") {
        const body = await request.json().catch(() => ({})) as { investorId?: unknown };
        const only = body?.investorId;
        if (only !== undefined && typeof only !== "string") return fail(400, "Invalid investor", headers);
        const ws = await store.getWorkspace();
        if (only && !ws.investors.some((i) => i.id === only && !i.removed)) return fail(404, "Investor is not on your watchlist", headers);
        const targets = ws.investors.filter((i) => !i.removed && (!only || i.id === only));
        const trackedBody = await cfJson<{ filers: TrackedView[] }>(env, request, "/cf/tracked.json");
        const trackedFilers = trackedBody?.filers || [];
        const state: RefreshState = {
          running: false,
          current: "Finished",
          finishedAt: new Date().toISOString(),
          completed: targets.length,
          total: targets.length,
          results: targets.map((i) => {
            const tracked = trackedFilers.find((t) => t.id === i.id);
            if (i.category === "13F" && (isBuiltin(i.id) || built.filers.includes(i.id))) return { id: i.id, status: "Unchanged" as const, message: "Loaded. Its filings are already in the site." };
            if (i.category !== "13F") return { id: i.id, status: "Unchanged" as const, message: "This Cloudflare copy serves the built-in 13F filings. Congress and commentary imports stay on the Node server." };
            if (tracked?.state === "failed" || tracked?.state === "insufficient") return { id: i.id, status: "Error" as const, message: tracked.reason || FAIL_LOAD };
            if (tracked) return { id: i.id, status: "Unchanged" as const, message: SCHEDULED };
            return { id: i.id, status: "Unchanged" as const, message: QUEUED };
          }),
        };
        return json(await store.putRefresh(state), 202, headers);
      }
      if (request.method === "PUT" && url.pathname === "/api/workspace") {
        const parsed = workspaceStateSchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return fail(400, "Invalid workspace settings. Check names, HTTPS source links and numeric thresholds.", headers);
        if (new Set(parsed.data.investors.map((i) => i.id)).size !== parsed.data.investors.length) return fail(400, "Duplicate investor IDs are not allowed.", headers);
        const old = await store.getWorkspace();
        const added = parsed.data.investors.filter((i) => !old.investors.some((o) => o.id === i.id) && i.category === "13F");
        if (added.some((i) => !cikFromUrl(i.url))) return fail(400, "New institutional investors require an official SEC URL containing their CIK.", headers);
        const capError = followCapError(old, parsed.data);
        if (capError) return fail(400, capError, headers);
        return json(await store.putWorkspace(parsed.data), 200, headers);
      }
      return fail(404, "Not found.", headers);
    } catch (e) {
      const err = e as Error & { status?: number };
      const status = err.status || 500;
      return fail(status, status === 500 ? "Internal Server Error" : err.message || "Request failed", headers);
    }
  },
};
