// Holdings-delta cache: one file per filer, never per viewer.
//   Built-in funds: data/deltas/<id>.json (beside data/<id>.json)
//   Custom filers:  runtime/shared/deltas/cik-<cik>.json (beside the shared filing cache)
// Each file carries a fingerprint of the filings it was built from, so an import or amendment rebuilds it.
// Cold sweep deletes the custom file with its filings. Built only from stored filings: no SEC requests.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import type { FilingSet } from "@shared/schema";
import { DELTA_VERSION, deltaTotals, holdingsDelta, type DeltaFile, type DeltaPair } from "@shared/delta";
import { runtimeDir, RETAINED_QUARTERS } from "./config";
import { prepareBooks, reviewReasonsFor, skippedPair, type Prepared } from "./research";
import { labelIssuer } from "./issuers";
import { builtinIdForCik } from "./follows";

export const sharedDeltaFile = (cik: string) => path.join(runtimeDir(), "shared", "deltas", `cik-${cik}.json`);
const cikOf = (s: FilingSet) => String(Number(s.cik) || s.cik);
/** Where a filer's delta lives: beside its filings. */
export function deltaFile(s: FilingSet, dataDir = "data"): string {
  const builtin = builtinIdForCik(cikOf(s));
  if (builtin && builtin === s.id && fs.existsSync(path.resolve(dataDir, `${s.id}.json`))) return path.resolve(dataDir, "deltas", `${s.id}.json`);
  return sharedDeltaFile(cikOf(s));
}
export function deltaFingerprint(s: FilingSet): string {
  const docs = s.docs.map((d) => [d.accession, d.period, d.filed, d.amendmentType || "", d.parsedCount, d.reportedCount, d.rows.length, d.valueScale || "", d.error || ""]);
  return createHash("sha256").update(JSON.stringify({ v: DELTA_VERSION, q: RETAINED_QUARTERS, docs })).digest("hex").slice(0, 24);
}

/** Every adjacent retained quarter pair for one filer. A pair The Moves refuses is kept as "skipped" with no rows. */
export function buildDelta(x: Prepared, dataDir = "data"): DeltaFile {
  const base = { version: DELTA_VERSION, id: x.s.id, cik: cikOf(x.s), name: x.s.name, fingerprint: deltaFingerprint(x.s), builtAt: new Date().toISOString() };
  if (!x.books) return { ...base, error: x.error, pairs: [] };
  const pairs: DeltaPair[] = [];
  for (let i = 0; i < x.books.length - 1; i++) {
    const current = x.books[i]!, previous = x.books[i + 1]!;
    const head = { period: current.period, previousPeriod: previous.period, filed: current.base.filed, previousFiled: previous.base.filed, url: current.base.url, previousUrl: previous.base.url };
    const skipped = skippedPair(x.s.id, previous.period);
    if (skipped) { pairs.push({ ...head, skipped, totals: deltaTotals([]), rows: [] }); continue; }
    const rows = holdingsDelta(current.holdings, previous.holdings, (name, cusip, cls) => labelIssuer(name, cusip || "", cls, dataDir), (cusip) => reviewReasonsFor(cusip, current, previous));
    pairs.push({ ...head, totals: deltaTotals(rows), rows });
  }
  return { ...base, pairs };
}

function write(file: string, data: DeltaFile) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + ".tmp", JSON.stringify(data));
  fs.renameSync(file + ".tmp", file);
}
const memo = new Map<string, DeltaFile>();
/** The cached delta for a prepared filer, rebuilt (and rewritten) when its filings changed. */
export function deltaFor(x: Prepared, dataDir = "data"): DeltaFile {
  const file = deltaFile(x.s, dataDir), fingerprint = deltaFingerprint(x.s);
  const hit = memo.get(file);
  if (hit?.fingerprint === fingerprint) return hit;
  let found: DeltaFile | undefined;
  try { found = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* missing or unreadable: rebuild */ }
  if (found?.fingerprint !== fingerprint || found.version !== DELTA_VERSION) {
    found = buildDelta(x, dataDir);
    try { write(file, found); } catch { /* read-only disk: serve the in-memory copy */ }
  }
  if (memo.size > 200) memo.clear();
  memo.set(file, found);
  return found;
}
/** Rebuild after an import or amendment. */
export function writeDeltaFor(set: FilingSet, dataDir = "data"): DeltaFile {
  const x = prepareBooks([set])[0]!;
  const d = buildDelta(x, dataDir);
  const file = deltaFile(set, dataDir);
  write(file, d);
  memo.set(file, d);
  return d;
}
/** Cold sweep: the filer's filings are gone, so its delta goes too. */
export function dropDelta(cik: string) {
  const file = sharedDeltaFile(cik);
  memo.delete(file);
  fs.rmSync(file, { force: true });
}
export const clearDeltaMemo = () => memo.clear();
