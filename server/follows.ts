// Shared filing cache + follower registry.
// - A custom 13F filer's filings are stored ONCE, keyed by CIK: runtime/shared/filings/cik-<cik>.json
//   (Supabase: scope "public", name "filing:cik-<cik>"). Viewers' watchlists only hold the CIK link.
// - The registry (runtime/shared/followers.json, Supabase "public"/"followers") lists, per CIK, the hashed
//   scopes of viewers who follow it. Raw visitor ids are never stored.
// - A CIK with zero followers for COLD_AFTER_DAYS is "cold": its filings are replaced by a small tombstone,
//   the registry entry stays, and following it again re-imports from EDGAR.
// The 12 built-in funds live in data/<id>.json (shared, in git) and never go cold.
import fs from "node:fs";
import path from "node:path";
import type { FilingSet, Investor, WorkspaceState } from "@shared/schema";
import { initialInvestors } from "@shared/seed";
import { runtimeDir, FOLLOW_CAP, COLD_AFTER_DAYS } from "./config";
import { persistSource, privateScope } from "./durable";

export function cikFromUrl(input: string) {
  try {
    const u = new URL(input);
    if (!["sec.gov", "www.sec.gov", "data.sec.gov"].includes(u.hostname) || u.protocol !== "https:") return null;
    const raw = u.searchParams.get("CIK") || u.searchParams.get("cik") || u.pathname.match(/\/data\/(\d+)\//)?.[1] || u.pathname.match(/CIK(\d+)\.json/)?.[1];
    return raw && /^\d{1,10}$/.test(raw) ? String(Number(raw)) : null;
  } catch { return null; }
}
const readJson = <T,>(file: string, fallback: T): T => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; } };
function writeJson(file: string, data: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + ".tmp", JSON.stringify(data));
  fs.renameSync(file + ".tmp", file);
}

export const sharedFilingFile = (cik: string) => path.join(runtimeDir(), "shared", "filings", `cik-${cik}.json`);
export const registryFile = () => path.join(runtimeDir(), "shared", "followers.json");
export type Tombstone = { cold: true; cik: string; coldAt: string };
export const isTombstone = (x: unknown): x is Tombstone => !!x && (x as Tombstone).cold === true;

/** CIK -> built-in id, for the starter funds stored in data/. */
let builtins: Map<string, string> | undefined;
export const builtinIdForCik = (cik: string) => {
  builtins ??= new Map(initialInvestors.filter((i) => i.category === "13F").map((i) => [cikFromUrl(i.url) || "", i.id] as [string, string]).filter(([c]) => !!c));
  return builtins.get(cik);
};
export const isBuiltinId = (id: string) => initialInvestors.some((i) => i.id === id);

/** Custom (non-built-in) 13F filers a viewer follows. Removed = unfollowed; paused still counts as following. */
export function followedCustom(ws: WorkspaceState): { id: string; cik: string }[] {
  return ws.investors
    .filter((i) => i.category === "13F" && !i.removed && !isBuiltinId(i.id))
    .map((i) => ({ id: i.id, cik: cikFromUrl(i.url) || "" }))
    .filter((x) => !!x.cik);
}

export type RegistryEntry = { followers: string[]; zeroSince?: string; cold?: boolean; coldAt?: string; lastImportAt?: string; lastAttemptAt?: string; lastError?: string };
export type Registry = { version: 1; filers: Record<string, RegistryEntry> };
export const readRegistry = (): Registry => {
  const r = readJson<Registry | null>(registryFile(), null);
  return r?.version === 1 && r.filers ? r : { version: 1, filers: {} };
};
async function saveRegistry(r: Registry) {
  writeJson(registryFile(), r);
  await persistSource("public", "followers", r);
}

/** Record which custom CIKs this viewer follows. Call after every saved workspace change. */
export async function syncFollows(visitor: string, ws: WorkspaceState, now = new Date()) {
  const scope = privateScope(visitor), r = readRegistry(), wanted = new Set(followedCustom(ws).map((f) => f.cik));
  let changed = false;
  for (const [cik, e] of Object.entries(r.filers)) {
    if (!wanted.has(cik) && e.followers.includes(scope)) {
      e.followers = e.followers.filter((s) => s !== scope);
      if (!e.followers.length) e.zeroSince = now.toISOString();
      changed = true;
    }
  }
  for (const cik of wanted) {
    const e = (r.filers[cik] ??= { followers: [] });
    if (!e.followers.includes(scope)) { e.followers.push(scope); delete e.zeroSince; changed = true; }
  }
  if (changed) await saveRegistry(r);
  return r;
}
export const followerCount = (cik: string) => readRegistry().filers[cik]?.followers.length ?? 0;

/** Clear filings for CIKs with zero followers for COLD_AFTER_DAYS. The registry entry stays so it can be re-fetched. */
export async function sweepCold(now = new Date()) {
  const r = readRegistry(), cleared: string[] = [];
  for (const [cik, e] of Object.entries(r.filers)) {
    if (e.followers.length || e.cold || !e.zeroSince) continue;
    if (now.getTime() - new Date(e.zeroSince).getTime() < COLD_AFTER_DAYS * 864e5) continue;
    const tomb: Tombstone = { cold: true, cik, coldAt: now.toISOString() };
    await persistSource("public", `filing:cik-${cik}`, tomb); // overwrite the cloud copy with a few bytes
    writeJson(sharedFilingFile(cik), tomb);
    Object.assign(e, { cold: true, coldAt: tomb.coldAt });
    cleared.push(cik);
  }
  if (cleared.length) await saveRegistry(r);
  return cleared;
}

/** Shared copy for a CIK: the filing set, "cold", or undefined when it was never imported. */
export function readShared(cik: string): FilingSet | "cold" | undefined {
  const builtin = builtinIdForCik(cik);
  if (builtin && fs.existsSync(path.resolve("data", builtin + ".json"))) return readJson<FilingSet | undefined>(path.resolve("data", builtin + ".json"), undefined);
  const x = readJson<FilingSet | Tombstone | undefined>(sharedFilingFile(cik), undefined);
  return isTombstone(x) ? "cold" : x;
}
export async function writeShared(cik: string, set: FilingSet) {
  await persistSource("public", `filing:cik-${cik}`, set);
  writeJson(sharedFilingFile(cik), set);
}
export async function recordImport(cik: string, ok: boolean, error?: string, now = new Date()) {
  const r = readRegistry(), e = (r.filers[cik] ??= { followers: [] });
  e.lastAttemptAt = now.toISOString();
  if (ok) { e.lastImportAt = e.lastAttemptAt; delete e.lastError; delete e.cold; delete e.coldAt; }
  else e.lastError = error || "Import failed";
  await saveRegistry(r);
}

/** null when allowed; otherwise the message to show. Only blocks changes that grow the list past the cap. */
export function followCapError(before: WorkspaceState, after: WorkspaceState): string | null {
  const count = (ws: WorkspaceState) => ws.investors.filter((i: Investor) => !i.removed).length;
  const n = count(after);
  if (n <= FOLLOW_CAP || n <= count(before)) return null;
  return `You can follow up to ${FOLLOW_CAP} filers. You're at the limit, so remove one before adding another.`;
}
