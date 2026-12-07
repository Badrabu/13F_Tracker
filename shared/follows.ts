// Follow-list logic shared by the client and the tests (v1.9). Pure functions: no I/O, no SEC calls.
import { investorSchema, type Coverage, type Investor, type WorkspaceState } from "./schema";
import { initialInvestors } from "./seed";
import type { TrackedView } from "./tracked";

/** SEC CIK from an official SEC URL, or null. */
export function cikFromUrl(input: string): string | null {
  try {
    const u = new URL(input);
    if (!["sec.gov", "www.sec.gov", "data.sec.gov"].includes(u.hostname) || u.protocol !== "https:") return null;
    const raw = u.searchParams.get("CIK") || u.searchParams.get("cik") || u.pathname.match(/\/data\/(\d+)\//)?.[1] || u.pathname.match(/CIK(\d+)\.json/)?.[1];
    return raw && /^\d{1,10}$/.test(raw) ? String(Number(raw)) : null;
  } catch {
    return null;
  }
}
export const secFilerUrl = (cik: string) => `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cik}&type=13F-HR`;
export const isBuiltin = (id: string) => initialInvestors.some((i) => i.id === id);
/** The Floor: the shared starter set, as everyone sees it (no viewer pauses, mutes or removals). */
export const floorInvestors = (): Investor[] => initialInvestors.map((i) => ({ ...i, paused: false, muted: false, removed: false }));
/** Six starter names offered on an empty desk: four 13F funds and both Congress members. */
export const SUGGESTED_FOLLOWS = ["buffett", "druckenmiller", "leopold", "ackman", "pelosi", "khanna"];
/** A filer's latest 13F is "not recent" after this many days (two quarters plus the 45-day filing window, roughly). */
export const STALE_13F_DAYS = 200;
export const isStale13F = (filed: string | undefined, now = Date.now()) => !filed || now - new Date(filed + "T00:00:00Z").getTime() > STALE_13F_DAYS * 864e5;

const SUFFIX = new Set(["LLC", "LP", "L.P.", "LTD", "LTD.", "INC", "INC.", "CO", "CO.", "PLC", "AG", "SA", "NV", "II", "III", "IV", "LLP"]);
/** "SITUATIONAL AWARENESS LP" -> "Situational Awareness LP". */
export const niceName = (s: string) =>
  s.split(/\s+/).map((w) => (SUFFIX.has(w.toUpperCase().replace(/,$/, "")) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())).join(" ");

export type FollowStatus = "Follow" | "Following" | "Loading" | "Failed" | "Queued" | "Scheduled";
/**
 * Button state for one filer.
 * Loading: only while a save is in flight.
 * Queued: followed, and not in the tracked list or the built filings.
 * Scheduled: in the tracked list, waiting for the next refresh.
 * Failed: the tracked fund failed or came back with too few quarters, or the stored import failed.
 */
export function followStatus(inv: Investor | undefined, opts: { coverage?: Coverage; tracked?: TrackedView; pending?: boolean } = {}): FollowStatus {
  if (opts.pending) return "Loading";
  if (!inv || inv.removed) return "Follow";
  if (inv.category !== "13F") return "Following";
  const c = opts.coverage;
  if (c?.status === "Import failed") return "Failed";
  if (c) return "Following";
  const t = opts.tracked;
  if (t?.state === "failed" || t?.state === "insufficient") return "Failed";
  if (t?.state === "ready") return "Following";
  if (t) return "Scheduled";
  return "Queued";
}

export type FollowResult = { state: WorkspaceState; id: string; action: "added" | "restored" | "already" };
/** Follow a 13F filer found by CIK. Built-in CIKs and earlier (removed) entries are restored, not duplicated. */
export function followCik(state: WorkspaceState, match: { cik: string; entity: string; name?: string }, now = Date.now()): FollowResult {
  const cik = String(Number(match.cik));
  const builtin = initialInvestors.find((i) => i.category === "13F" && cikFromUrl(i.url) === cik);
  const existing = state.investors.find((i) => (builtin ? i.id === builtin.id : i.category === "13F" && cikFromUrl(i.url) === cik));
  if (existing) return followId(state, existing.id);
  if (builtin) return followId(state, builtin.id);
  const id = `cik-${cik.padStart(10, "0")}`;
  const inv: Investor = {
    id, name: (match.name?.trim() || niceName(match.entity)).slice(0, 100), firm: niceName(match.entity).slice(0, 130),
    category: "13F", url: secFilerUrl(cik), priority: false, paused: false, muted: false, removed: false,
  };
  return { state: { ...state, investors: [...state.investors, inv] }, id, action: "added" };
}
/** A tracked filer, shaped like a watchlist row, so Funds can list it before anyone follows it. */
export function trackedAsInvestor(t: TrackedView): Investor {
  const name = t.name.trim().slice(0, 100) || `CIK ${t.cik}`;
  return {
    id: t.id, name, firm: (t.name.trim() || name).slice(0, 130), category: "13F", url: secFilerUrl(t.cik),
    priority: false, paused: false, muted: false, removed: false,
  };
}
/**
 * Follow a starter, a row already on the watchlist, or a loaded fund that is not followed yet.
 * A loaded fund is not in the starter set, so followId would reject it.
 */
export function followKnown(state: WorkspaceState, id: string, tracked?: TrackedView): FollowResult {
  if (state.investors.some((i) => i.id === id) || !tracked) return followId(state, id);
  return followCik(state, { cik: tracked.cik, entity: tracked.name, name: tracked.name });
}
/** Follow a filer already known by id (a built-in or a removed entry). */
export function followId(state: WorkspaceState, id: string): FollowResult {
  const existing = state.investors.find((i) => i.id === id);
  if (existing && !existing.removed) return { state, id, action: "already" };
  if (existing) return { state: { ...state, investors: state.investors.map((i) => (i.id === id ? { ...i, removed: false } : i)) }, id, action: "restored" };
  const seed = floorInvestors().find((i) => i.id === id);
  if (!seed) throw Error("Unknown filer");
  return { state: { ...state, investors: [...state.investors, { ...seed, priority: false }] }, id, action: "added" };
}

// Portable follow list. Holds links and display choices only, never filing data.
export const FOLLOW_EXPORT_FORMAT = "filing-watch-follows-v1";
export type FollowEntry = Pick<Investor, "id" | "name" | "firm" | "category" | "url" | "priority" | "paused" | "muted">;
export type FollowExport = { format: typeof FOLLOW_EXPORT_FORMAT; exportedAt: string; follows: FollowEntry[] };
export function buildFollowExport(state: WorkspaceState, now = new Date()): FollowExport {
  return {
    format: FOLLOW_EXPORT_FORMAT,
    exportedAt: now.toISOString(),
    follows: state.investors.filter((i) => !i.removed).map(({ id, name, firm, category, url, priority, paused, muted }) => ({ id, name, firm, category, url, priority, paused, muted })),
  };
}
export type FollowImport = { state: WorkspaceState; added: string[]; restored: string[]; already: string[]; skipped: { name: string; reason: string }[] };
/**
 * Merge an exported follow list into a workspace. It only adds or restores follows: nothing currently followed is
 * unfollowed, and settings, bookmarks and mutes are untouched. Newly followed names take the file's priority/pause/mute.
 */
export function mergeFollowImport(state: WorkspaceState, raw: unknown, now = Date.now()): FollowImport {
  const file = raw as Partial<FollowExport> | null;
  if (!file || typeof file !== "object" || file.format !== FOLLOW_EXPORT_FORMAT || !Array.isArray(file.follows))
    throw Error("This isn't a Filing Watch follow list. Export one from the Watchlist page first.");
  if (file.follows.length > 200) throw Error("This follow list has more than 200 names, so it can't be imported.");
  const out: FollowImport = { state, added: [], restored: [], already: [], skipped: [] };
  file.follows.forEach((entry, n) => {
    const p = investorSchema.safeParse({ ...(entry as object), removed: false });
    const label = String((entry as FollowEntry)?.name || `Entry ${n + 1}`).slice(0, 100);
    if (!p.success) return out.skipped.push({ name: label, reason: "missing or invalid fields" });
    const e = p.data, flags = { priority: e.priority, paused: e.paused, muted: e.muted };
    const cik = e.category === "13F" ? cikFromUrl(e.url) : null;
    if (e.category === "13F" && !cik) return out.skipped.push({ name: label, reason: "no SEC CIK in its link" });
    const match =
      out.state.investors.find((i) => i.id === e.id && (isBuiltin(e.id) || i.url === e.url)) ||
      (cik ? out.state.investors.find((i) => i.category === "13F" && cikFromUrl(i.url) === cik) : out.state.investors.find((i) => i.category === e.category && i.url === e.url));
    const builtin = isBuiltin(e.id) ? e.id : cik ? initialInvestors.find((i) => i.category === "13F" && cikFromUrl(i.url) === cik)?.id : undefined;
    const targetId = match?.id || builtin;
    if (targetId) {
      const r = followId(out.state, targetId);
      if (r.action === "already") return out.already.push(targetId);
      out.state = { ...r.state, investors: r.state.investors.map((i) => (i.id === targetId ? { ...i, ...flags } : i)) };
      return (r.action === "restored" ? out.restored : out.added).push(targetId);
    }
    const id = `custom-${now}-${n}`;
    out.state = { ...out.state, investors: [...out.state.investors, { ...e, id, url: cik ? secFilerUrl(cik) : e.url, removed: false }] };
    out.added.push(id);
  });
  return out;
}
