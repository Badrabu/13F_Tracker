// Loads the curated name list and SEC registrant names already stored on the sector cache.
// No SEC requests. The display rules live in shared/issuerNames.ts.
import fs from "node:fs";
import path from "node:path";
import { displayIssuerName, issuerNamesSchema, type IssuerContext } from "@shared/issuerNames";
import type { SicCache } from "@shared/sectors";

const memo = new Map<string, IssuerContext>();
export const clearIssuerContext = () => memo.clear();

function readJson<T>(file: string): T | undefined {
  try { return JSON.parse(fs.readFileSync(file, "utf8")) as T; } catch { return undefined; }
}

function classCounts(dataDir: string): Record<string, number> {
  const by = new Map<string, Set<string>>();
  let names: string[] = [];
  try { names = fs.readdirSync(dataDir); } catch { return {}; }
  for (const file of names) {
    if (!/^[a-z0-9.-]+\.json$/i.test(file) || file.startsWith("sector") || file === "issuer-names.json" || file === "sec-tickers.json") continue;
    const doc = readJson<{ docs?: { rows?: { cusip?: string }[] }[] }>(path.join(dataDir, file));
    if (!doc?.docs) continue;
    for (const d of doc.docs) for (const r of d.rows || []) {
      const cusip = (r.cusip || "").toUpperCase();
      const six = cusip.slice(0, 6);
      if (cusip.length < 9) continue;
      const set = by.get(six) || new Set<string>();
      set.add(cusip);
      by.set(six, set);
    }
  }
  return Object.fromEntries([...by].map(([k, v]) => [k, v.size]));
}

export function issuerContext(dataDir = "data"): IssuerContext {
  const hit = memo.get(dataDir);
  if (hit) return hit;
  const overridesFile = readJson<unknown>(path.resolve(dataDir, "issuer-names.json"));
  const overrides = overridesFile ? issuerNamesSchema.safeParse(overridesFile) : undefined;
  const cache = readJson<SicCache>(path.resolve(dataDir, "sector-cache.json"));
  const entityNames: Record<string, string> = {};
  for (const [cusip, entry] of Object.entries(cache?.cusips || {})) {
    const name = (entry as { entityName?: string }).entityName;
    if (name) entityNames[cusip.toUpperCase()] = name;
  }
  for (const [six, entry] of Object.entries(cache?.issuers || {})) {
    const name = (entry as { entityName?: string }).entityName;
    if (name && !entityNames[six.toUpperCase()]) entityNames[six.toUpperCase()] = name;
  }
  const ctx: IssuerContext = {
    overrides: overrides?.success ? overrides.data : {},
    entityNames,
    shareClasses: classCounts(dataDir),
  };
  memo.set(dataDir, ctx);
  return ctx;
}

export function labelIssuer(name: string, cusip: string, securityClass: string | undefined, dataDir = "data"): string {
  return displayIssuerName({ name, cusip, securityClass }, issuerContext(dataDir));
}
