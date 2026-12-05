// One issuer display name for every view. Rules, in order:
// 1. Curated override in data/issuer-names.json (CUSIP-6). Each entry needs a source note.
// 2. SEC registrant name already stored on the sector cache (entityName), title-cased.
// 3. The filing string, trimmed. A truncated name is never extended by guessing.
import { z } from "zod";

export const ACRONYMS = ["ASML", "TSMC", "AMD", "NVIDIA", "ETF", "ADR", "PLC", "NV", "LLC", "LP", "INC", "CORP", "CO", "LTD"] as const;
const ACRONYM = new Set<string>(ACRONYMS);

export const issuerNameEntrySchema = z.object({
  name: z.string().trim().min(1),
  source: z.string().trim().min(8),
});
/** Keys are CUSIP-6 (issuer). An entry without `source` fails this schema. */
export const issuerNamesSchema = z.record(z.string().regex(/^[0-9A-Z]{6}$/), issuerNameEntrySchema);
export type IssuerNameEntry = z.infer<typeof issuerNameEntrySchema>;

export type IssuerContext = {
  overrides?: Record<string, IssuerNameEntry>;
  /** SEC registrant name by CUSIP or CUSIP-6, from the sector cache `entityName` field. */
  entityNames?: Record<string, string>;
  /** Distinct 13F classes seen for a CUSIP-6. Above 1, the class is shown as a suffix. */
  shareClasses?: Record<string, number>;
};

export type IssuerRaw = { name: string; cusip: string; securityClass?: string };

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** Title-case an ALL-CAPS SEC name and restore the acronym allow-list. Mixed-case names pass through. */
export function titleCaseEntity(raw: string): string {
  const s = collapse(raw);
  if (!s) return s;
  const letters = s.replace(/[^A-Za-z]/g, "");
  const allCaps = letters.length > 0 && letters === letters.toUpperCase();
  if (!allCaps) return s;
  return s
    .toLowerCase()
    .replace(/\b[a-z0-9]+\b/g, (word) => {
      const up = word.toUpperCase();
      if (ACRONYM.has(up)) return up;
      return word.charAt(0).toUpperCase() + word.slice(1);
    });
}

/** Same rule as cleanName: title-case only when the whole string is uppercase. Acronyms are for SEC names. */
function fallbackFiling(raw: string): string {
  const s = collapse(raw);
  if (!s || s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

/** "CAP STK CL A" / "CLASS A COM" -> "Class A". Generic classes such as COM stay unlabeled. */
export function classSuffix(securityClass: string | undefined): string | undefined {
  if (!securityClass) return undefined;
  const m = securityClass.toUpperCase().match(/(?:^|[^A-Z])CL(?:ASS)?\s+([A-C])\b/);
  return m ? `Class ${m[1]}` : undefined;
}

function entityFor(cusip: string, ctx: IssuerContext): string | undefined {
  const six = cusip.slice(0, 6);
  return ctx.entityNames?.[cusip] || ctx.entityNames?.[six];
}

/**
 * Prefer the SEC name when it is on file. A 28–30 character filing string is only replaced
 * when the SEC name actually starts with it; otherwise the raw string is kept.
 */
function fromEntity(filing: string, entity: string): string {
  const raw = collapse(filing);
  const sec = collapse(entity);
  if (raw.length >= 28 && raw.length <= 30) {
    if (sec.toUpperCase().startsWith(raw.toUpperCase())) return titleCaseEntity(sec);
    return fallbackFiling(raw);
  }
  return titleCaseEntity(sec);
}

export function displayIssuerName(raw: IssuerRaw, ctx: IssuerContext = {}): string {
  const cusip = (raw.cusip || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  const six = cusip.slice(0, 6);
  const override = (six && ctx.overrides?.[six]) || ctx.overrides?.[cusip];
  let base: string;
  if (override?.name && override.source) base = collapse(override.name);
  else {
    const entity = cusip ? entityFor(cusip, ctx) : undefined;
    base = entity ? fromEntity(raw.name || "", entity) : fallbackFiling(raw.name || "");
  }
  const classes = six ? ctx.shareClasses?.[six] ?? 0 : 0;
  const suffix = classes > 1 ? classSuffix(raw.securityClass) : undefined;
  if (suffix && !base.endsWith(` · ${suffix}`)) return `${base} · ${suffix}`;
  return base;
}
