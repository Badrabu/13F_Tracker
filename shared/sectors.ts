// Filing Watch sectors: SIC-derived from SEC filer metadata, not GICS. Pure functions shared by the server, the
// Cloudflare build and the tests. The taxonomy, overrides and SIC cache are data files under data/.
// Order of rules for one 13F share row:
//   1. Fund or ETP vehicle (class or issuer-name token from the taxonomy) -> Funds & ETPs, whatever SIC its trust has.
//   2. Per-CUSIP override with a source note.
//   3. Issuer SIC from the cache (per CUSIP, then per CUSIP-6 issuer). SIC 8880 (ADR catch-all) -> Unclassified.
//   4. Anything missing -> Unclassified. Never guessed from the issuer name.

export const SECTOR_SOURCE_LINE = "Sectors are SIC-derived from SEC filer metadata, not GICS.";
export const UNCLASSIFIED = "unclassified";
export const FUNDS = "funds";
/** Below this share of share-book value classified, views show a low-coverage state instead of a confident map. */
export const LOW_COVERAGE = 60;

export type SectorDef = { id: string; name: string; codes: string[]; ranges: [string, string][] };
export type Taxonomy = {
  version: number; title: string; note: string; source: string;
  fundVehicle: { note: string; classTokens: string[]; nameTokens: string[] };
  adrCatchAll: string;
  sectors: SectorDef[];
};
export type Override = { sector: string; source: string };
export type Overrides = { version: number; note: string; overrides: Record<string, Override> };
/** One SEC lookup result. No ticker is stored: the path's symbol is only used to reach the CIK. */
export type SicEntry = { cik?: string; sic?: string; sicDescription?: string; checked: string; reason?: string; /** SEC submissions registrant name, when it was already resolved with the CIK. */ entityName?: string };
export type SicCache = { version: number; updatedAt: string; method: string; cusips: Record<string, SicEntry>; issuers: Record<string, SicEntry> };
export type SectorHit = {
  sector: string;
  /** How it was assigned, shown in tooltips and Fine Print. */
  source: "fund-vehicle" | "override" | "sic" | "unclassified";
  sic?: string; sicDescription?: string; cik?: string;
  /** Why a row is Unclassified, or the override's note. */
  note?: string;
};
export type SectorContext = { taxonomy: Taxonomy; overrides: Overrides; cache: SicCache };

const tokenRe = (tokens: string[]) => new RegExp(`(^|[^A-Z0-9])(${tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?=$|[^A-Z0-9])`);
const fundRes = new WeakMap<Taxonomy, { cls: RegExp; name: RegExp }>();
export function isFundVehicle(t: Taxonomy, name: string, securityClass: string): boolean {
  let r = fundRes.get(t);
  if (!r) fundRes.set(t, (r = { cls: tokenRe(t.fundVehicle.classTokens), name: tokenRe(t.fundVehicle.nameTokens) }));
  return r.cls.test(securityClass.toUpperCase()) || r.name.test(name.toUpperCase());
}

/** The sector for a 4-digit SIC: narrowest matching range wins; an explicit code is width 0. */
export function sectorForSic(t: Taxonomy, sic: string): string | undefined {
  const n = Number(sic);
  if (!/^\d{3,4}$/.test(sic) || !Number.isFinite(n)) return undefined;
  let best: { id: string; width: number } | undefined;
  for (const s of t.sectors) {
    for (const c of s.codes) if (Number(c) === n && (!best || best.width > 0)) best = { id: s.id, width: 0 };
    for (const [a, b] of s.ranges) {
      const lo = Number(a), hi = Number(b);
      if (n >= lo && n <= hi && (!best || hi - lo < best.width)) best = { id: s.id, width: hi - lo };
    }
  }
  return best?.id;
}

export function classify(ctx: SectorContext, row: { cusip: string; name: string; securityClass: string }): SectorHit {
  const { taxonomy: t, overrides, cache } = ctx;
  if (isFundVehicle(t, row.name, row.securityClass)) return { sector: FUNDS, source: "fund-vehicle", note: "Fund or exchange-traded product (13F class or issuer name)" };
  const o = overrides.overrides[row.cusip];
  if (o && t.sectors.some((s) => s.id === o.sector)) return { sector: o.sector, source: "override", note: o.source };
  const e = cache.cusips[row.cusip]?.sic ? cache.cusips[row.cusip] : cache.issuers[row.cusip.slice(0, 6)];
  if (!e?.sic) return { sector: UNCLASSIFIED, source: "unclassified", note: cache.cusips[row.cusip]?.reason || "No SEC SIC found for this CUSIP" };
  const hit = { sic: e.sic, sicDescription: e.sicDescription, cik: e.cik };
  if (e.sic === t.adrCatchAll) return { sector: UNCLASSIFIED, source: "unclassified", ...hit, note: "ADR, no business SIC" };
  const sector = sectorForSic(t, e.sic);
  if (!sector) return { sector: UNCLASSIFIED, source: "unclassified", ...hit, note: `SIC ${e.sic} is outside the Filing Watch table` };
  return { sector, source: "sic", ...hit };
}

export const sectorName = (t: Taxonomy, id: string) => t.sectors.find((s) => s.id === id)?.name || "Unclassified";

/** Classified share-book value over total share-book value, Unclassified in the denominator. Percent, 0-100. */
export function sectorCoverage(rows: { value: number; sector: string }[]): { classified: number; total: number; percent: number } {
  let classified = 0, total = 0;
  for (const r of rows) { total += r.value; if (r.sector !== UNCLASSIFIED) classified += r.value; }
  return { classified, total, percent: total ? (classified / total) * 100 : 0 };
}
