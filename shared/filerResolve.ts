// Pure filer lookup. The browser, the Worker and Node all use this. Network verification stays in the caller.
// These three rows are the manager names the SEC filings use a firm CIK for. The same rows are in data/seed/manager-aliases.json.

export type FilersIndexRow = { cik: string; name: string; filed?: string; form?: string; period?: string };
export type AliasRow = { cik: string; fund: string; managers: string[]; aliases?: string[]; filed?: string; period?: string };
export type Candidate = {
  cik: string; name: string; matchedOn: "cik" | "name" | "manager" | "alias" | "edgar"; manager?: string;
  latest13F?: { filed: string; period?: string };
  state: "ok" | "already_followed" | "queued" | "not_13f_filer";
};

const NOISE = new Set(["lp", "llc", "inc", "the", "management", "capital", "partners", "advisors", "group", "co", "corp", "ltd", "l", "p"]);
export function nameTokens(s: string): string[] {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((t) => t && !NOISE.has(t));
}
function dist(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 1) return 2;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => i);
  for (let j = 1; j <= b.length; j++) {
    let prev = dp[0]!;
    dp[0] = j;
    for (let i = 1; i <= a.length; i++) {
      const cur = dp[i]!;
      dp[i] = a[i - 1] === b[j - 1] ? prev : Math.min(prev, dp[i]!, dp[i - 1]!) + 1;
      prev = cur;
    }
  }
  return dp[a.length]!;
}
function tokenHit(query: string, name: string): "exact" | "prefix" | "tokens" | "fuzzy" | null {
  const q = nameTokens(query);
  const n = nameTokens(name);
  if (!q.length || !n.length) return null;
  if (q.join(" ") === n.join(" ")) return "exact";
  const all = q.every((t) => n.some((u) => u === t || u.startsWith(t) || (t.length >= 5 && dist(t, u) <= 1)));
  if (!all) return null;
  if (q.length === 1 && n.some((u) => u.startsWith(q[0]!))) return "prefix";
  if (q.some((t) => t.length >= 5 && n.some((u) => u !== t && dist(t, u) <= 1))) return "fuzzy";
  return "tokens";
}

/** Accepts a bare CIK, a CIK label, a hash, or an EDGAR URL. Returns 10 digits, or null. */
export function parseCik(input: string): string | null {
  const s = input.trim();
  const m = s.match(/^(?:cik[\s:#=_-]*)?#?0*(\d{1,10})$/i) ?? s.match(/[?&]CIK=0*(\d{1,10})/i) ?? s.match(/\/edgar\/data\/0*(\d{1,10})/i);
  return m && +m[1]! > 0 ? m[1]!.padStart(10, "0") : null;
}

const RANK = { exact: 0, prefix: 1, tokens: 2, fuzzy: 3 } as const;
export const MANAGER_ALIASES: AliasRow[] = [
  { cik: "0001541617", fund: "Altimeter Capital Management, LP", managers: ["Brad Gerstner"], filed: "2026-11-16", period: "2026-09-30" },
  { cik: "0001135730", fund: "Coatue Management LLC", managers: ["Philippe Laffont"], filed: "2026-11-16", period: "2026-09-30" },
  { cik: "0001777813", fund: "Atreides Management, LP", managers: ["Gavin Baker"], filed: "2026-11-16", period: "2026-09-30" },
];
export function resolveLocal(raw: string, index: FilersIndexRow[] = [], extra: AliasRow[] = MANAGER_ALIASES): Candidate[] {
  const q = raw.trim().replace(/\s+/g, " ");
  if (!q || q.length > 120) return [];
  const out: { c: Candidate; rank: number }[] = [];
  const seen = new Set<string>();
  const push = (c: Candidate, rank: number) => { if (seen.has(c.cik)) return; seen.add(c.cik); out.push({ c, rank }); };
  const cik = parseCik(q);
  if (cik) {
    const row = index.find((r) => r.cik === cik) || extra.find((a) => a.cik === cik);
    const name = row && ("name" in row ? row.name : row.fund);
    push({
      cik, name: name || `CIK ${cik}`, matchedOn: "cik", state: "ok",
      latest13F: row?.filed ? { filed: row.filed, period: row.period } : undefined,
    }, -1);
  }
  for (const a of extra) {
    const manager = a.managers.find((m) => tokenHit(q, m));
    if (manager) push({ cik: a.cik, name: a.fund, matchedOn: "manager", manager, state: "ok", latest13F: a.filed ? { filed: a.filed, period: a.period } : undefined }, 0);
    else if ((a.aliases || []).some((m) => tokenHit(q, m))) push({ cik: a.cik, name: a.fund, matchedOn: "alias", state: "ok", latest13F: a.filed ? { filed: a.filed, period: a.period } : undefined }, 1);
    else {
      const hit = tokenHit(q, a.fund);
      if (hit) push({ cik: a.cik, name: a.fund, matchedOn: "name", state: "ok", latest13F: a.filed ? { filed: a.filed, period: a.period } : undefined }, RANK[hit]);
    }
  }
  for (const row of index) {
    const hit = tokenHit(q, row.name);
    if (hit) push({ cik: row.cik, name: row.name, matchedOn: "name", state: "ok", latest13F: row.filed ? { filed: row.filed, period: row.period } : undefined }, RANK[hit] + 1);
  }
  return out.sort((a, b) => a.rank - b.rank).slice(0, 8).map((x) => x.c);
}
