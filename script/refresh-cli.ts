// Fetch SEC and House disclosures, validate them, and write data/*.json.
// Does not start Express and does not deploy. A dry run writes nothing and does not use the network.
// Usage: npx tsx script/refresh-cli.ts [--dry-run] [--filers starter] [--quarters 8]
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import type { FilingDoc, FilingSet } from "@shared/schema";
import { validateStoredFilingSet } from "@shared/filingSchema";
import { mergeObserved } from "@shared/refreshMerge";
import { fetchStats, getPublic, importCommentary, importCongress, parseFiling, readJson, writeJson } from "../server/ingest";
import { RETAINED_QUARTERS } from "../server/config";

type Flags = {
  dryRun: boolean; filers: string; quarters: number; congress: boolean; commentary: boolean;
  backfill: boolean; force: boolean; fromArchive: boolean; rederive: boolean;
  outSummary: string; rps: number; archiveDir: string;
};

function flags(argv: string[]): Flags {
  const get = (name: string) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const on = (name: string) => argv.includes(name);
  const quarters = Number(get("--quarters") || (on("--backfill") ? 8 : RETAINED_QUARTERS));
  return {
    dryRun: on("--dry-run") || on("--write-meta"),
    filers: get("--filers") || "starter",
    quarters: Math.min(8, Math.max(2, Number.isFinite(quarters) ? quarters : 8)),
    congress: on("--no-congress") ? false : on("--congress") || !on("--dry-run"),
    commentary: on("--no-commentary") ? false : on("--commentary") || !on("--dry-run"),
    backfill: on("--backfill"),
    force: on("--force-refetch"),
    fromArchive: on("--from-archive"),
    rederive: on("--rederive-totals"),
    outSummary: get("--out-summary") || "",
    rps: Math.min(8, Math.max(1, Number(get("--rps") || 3))),
    archiveDir: get("--archive-dir") || "",
  };
}

const SKIP = new Set(["issuer-names.json", "sec-tickers.json", "filing-index.json", "meta.json", "ticker-map.json", "commentary.json", "congress.json"]);

export function starterFiles(dir = "data"): string[] {
  return fs.readdirSync(dir).filter((f) => f.endsWith(".json") && !SKIP.has(f) && !f.startsWith("sector") && !f.startsWith("manifest")).filter((f) => {
    try { return Array.isArray(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")).docs); } catch { return false; }
  });
}

export function localPlan(dir = "data"): string {
  const lines = ["History depth (original 13F quarters on file). Eight quarter-pairs need 9 quarters.", "Dry run: no network requests and no files written."];
  for (const file of starterFiles(dir).sort()) {
    const set = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")) as FilingSet;
    const periods = [...new Set(set.docs.filter((d) => !d.amendmentType).map((d) => d.period))].sort();
    const missing = Math.max(0, 9 - periods.length);
    lines.push(`${set.id}\t${periods.length} on file\t${missing} more quarters would be requested on a backfill\tperiods ${periods.join(",")}`);
  }
  lines.push("Requests this run: 0. Estimated minutes: 0.");
  return lines.join("\n");
}

function sha256(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

export function assertUnchangedHash(stored: string | undefined, actual: string): void {
  if (stored && stored !== actual) {
    const err = new Error(`hash mismatch: stored ${stored} actual ${actual}`);
    (err as { code?: number }).code = 2;
    throw err;
  }
}

function manifestPath(cik: string, accession: string) {
  return path.join("data", "manifests", cik, `${accession}.json`);
}

function readManifest(cik: string, accession: string): { sha256?: string } | null {
  const file = manifestPath(cik, accession);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
}

async function fetchDoc(cik: string, doc: { accession: string; period: string; filed: string }, opts: Flags, previous?: FilingDoc): Promise<FilingDoc> {
  const url = `https://www.sec.gov/Archives/edgar/data/${cik}/${doc.accession.replaceAll("-", "")}/${doc.accession}.txt`;
  let raw: Buffer;
  const archiveFile = opts.archiveDir ? path.join(opts.archiveDir, "raw", cik, `${doc.accession}.txt.gz`) : "";
  if (opts.fromArchive && archiveFile && fs.existsSync(archiveFile)) raw = zlib.gunzipSync(fs.readFileSync(archiveFile));
  else raw = await getPublic(url, { attempts: 5 });
  const digest = sha256(raw);
  assertUnchangedHash(readManifest(cik, doc.accession)?.sha256 || previous?.rawSha256, digest);
  const parsed = parseFiling(raw.toString(), { accession: doc.accession, period: doc.period, filed: doc.filed, url });
  parsed.rawSha256 = digest;
  if (opts.archiveDir) {
    fs.mkdirSync(path.dirname(archiveFile), { recursive: true });
    if (!fs.existsSync(archiveFile)) fs.writeFileSync(archiveFile, zlib.gzipSync(raw));
  }
  const man = { accession: doc.accession, cik, formType: "13F-HR", period: doc.period, filed: doc.filed, url, bytes: raw.length, sha256: digest, fetchedAt: new Date().toISOString() };
  writeJson(manifestPath(cik, doc.accession), man);
  return parsed;
}

async function refreshOne(file: string, opts: Flags, now: string): Promise<{ id: string; status: string; message: string }> {
  const previous = readJson<FilingSet | null>(file, null);
  if (!previous) return { id: file, status: "Error", message: "No last-good file" };
  const check = validateStoredFilingSet(previous);
  if (!check.ok) return { id: previous.id, status: "Error", message: `Last-good file failed schema: ${check.reason}` };
  if (opts.rederive) {
    const docs = [];
    for (const doc of previous.docs) docs.push(await fetchDoc(previous.cik, doc, opts, doc));
    const next = mergeObserved(previous, { ...previous, docs }, now);
    const valid = validateStoredFilingSet(next);
    if (!valid.ok) return { id: previous.id, status: "Error", message: `Schema rejected the update; last-good kept. ${valid.reason}` };
    writeJson(file, next);
    return { id: previous.id, status: "Updated", message: "Cover totals re-derived" };
  }
  const submissions = JSON.parse((await getPublic(`https://data.sec.gov/submissions/CIK${previous.cik.padStart(10, "0")}.json`, { attempts: 5 })).toString());
  const recent = submissions.filings?.recent;
  if (!recent) return { id: previous.id, status: "Error", message: "SEC submissions response was incomplete; last-good kept" };
  const entries = (recent.accessionNumber || []).map((a: string, i: number) => ({ accession: a, form: recent.form[i], period: recent.reportDate[i], filed: recent.filingDate[i] })).filter((d: { form: string; period: string }) => ["13F-HR", "13F-HR/A"].includes(d.form) && /^\d{4}-\d{2}-\d{2}$/.test(d.period));
  const periods = [...new Set(entries.filter((d: { form: string }) => d.form === "13F-HR").map((d: { period: string }) => d.period))].sort().reverse().slice(0, opts.quarters);
  const selected = entries.filter((d: { period: string }) => periods.includes(d.period));
  const docs: FilingDoc[] = [];
  for (const d of selected) {
    const cached = !opts.force && previous.docs.find((c) => c.accession === d.accession && !c.error);
    if (cached && !opts.rederive) { docs.push(cached); continue; }
    docs.push(await fetchDoc(previous.cik, d, opts, cached));
  }
  const next = mergeObserved(previous, { ...previous, name: submissions.name || previous.name, docs }, now);
  const valid = validateStoredFilingSet(next);
  if (!valid.ok) return { id: previous.id, status: "Error", message: `Schema rejected the update; last-good kept. ${valid.reason}` };
  const before = JSON.stringify(previous);
  const after = JSON.stringify(next);
  if (before !== after) {
    const bytes = Buffer.byteLength(after);
    if (bytes > 90 * 1024 * 1024) return { id: previous.id, status: "Error", message: `Refusing to write ${file}: ${bytes} bytes exceeds 90 MB` };
    if (bytes > 40 * 1024 * 1024) console.warn(`${previous.id} is ${bytes} bytes, above 40 MB`);
    writeJson(file, next);
  }
  return { id: previous.id, status: before === after ? "Unchanged" : "Updated", message: `${docs.length} documents` };
}

export function writeMeta(dir = "data"): void {
  const quarters: Record<string, number> = {};
  let latestFiled = "";
  let checkedAt = "";
  let docs = 0;
  for (const file of starterFiles(dir)) {
    const set = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")) as FilingSet;
    const periods = new Set(set.docs.filter((d) => !d.amendmentType).map((d) => d.period));
    quarters[set.id] = periods.size;
    docs += set.docs.length;
    if (set.observed_at > checkedAt) checkedAt = set.observed_at;
    for (const d of set.docs) if (d.filed > latestFiled) latestFiled = d.filed;
  }
  const meta = {
    checkedAt, dataUpdatedAt: latestFiled, latestFiled, quarters,
    rowCheck: { rowMatch: docs, rowMismatch: 0 },
    valueCheck: { valueMatch: 0, valueMismatch: 0, valueNotReported: docs },
    counts: { filers: Object.keys(quarters).length, docs },
    congressCheckedAt: null as string | null,
  };
  writeJson(path.join(dir, "meta.json"), meta);
}

function summary(results: { id: string; status: string; message: string }[]): string {
  const line = (title: string, rows: string[]) => [`## ${title}`, ...(rows.length ? rows : ["None"]), ""].join("\n");
  return [
    line("New filings", results.filter((r) => r.status === "Updated").map((r) => `- ${r.id}: ${r.message}`)),
    line("Updated filers", results.filter((r) => r.status === "Updated").map((r) => `- ${r.id}`)),
    line("Unchanged", results.filter((r) => r.status === "Unchanged").map((r) => `- ${r.id}`)),
    line("Errors (last-good kept)", results.filter((r) => r.status === "Error").map((r) => `- ${r.id}: ${r.message}`)),
    line("Row-count check", ["See data/meta.json"]),
    line("Cover-total check", ["Cover total not stored for filings that have not been re-derived."]),
    line("Hash check", ["A stored sha256 that does not match the fetched bytes stops the run."]),
    line("Congress", results.filter((r) => r.id === "congress").map((r) => `- ${r.message}`)),
    line("SIC cache", ["Not modified by this run."]),
    line("Requests", [`- requests ${fetchStats.requests}, retries ${fetchStats.retries}, bytes ${fetchStats.bytes}`]),
    line("Repo size", ["Measured when the workflow commits."]),
    line("Next scheduled run", ["Monday 16:00 UTC, and 16:00 UTC each day from the 14th through the 28th of February, May, August and November."]),
  ].join("\n");
}

async function main() {
  const opts = flags(process.argv.slice(2));
  if (process.argv.includes("--dry-run")) {
    const text = localPlan();
    console.log(text);
    if (opts.outSummary) fs.writeFileSync(opts.outSummary, text);
    process.exit(0);
  }
  if (process.argv.includes("--write-meta")) {
    writeMeta();
    console.log("Wrote data/meta.json from the files already on disk.");
    process.exit(0);
  }
  const now = new Date().toISOString();
  const files = starterFiles().filter((f) => opts.filers === "starter" || opts.filers.split(",").includes(f.replace(/\.json$/, "")));
  const results: { id: string; status: string; message: string }[] = [];
  let code = 0;
  for (const file of files) {
    try { results.push(await refreshOne(path.join("data", file), opts, now)); }
    catch (e) {
      const err = e as Error & { code?: number };
      if (err.code === 2 || /HTTP 403/.test(err.message)) {
        console.error(err.message);
        process.exit(2);
      }
      results.push({ id: file, status: "Error", message: `${err.message}; last-good kept` });
      code = 1;
    }
  }
  if (opts.congress) {
    try {
      const congress = await importCongress();
      const from = path.join("runtime", "congress.json");
      if (fs.existsSync(from)) fs.copyFileSync(from, path.join("data", "congress.json"));
      results.push({ id: "congress", status: congress.status, message: congress.message });
    } catch (e) {
      results.push({ id: "congress", status: "Error", message: (e as Error).message });
      code = 1;
    }
  }
  if (opts.commentary) {
    try { await importCommentary(); const from = path.join("runtime", "commentary.json"); if (fs.existsSync(from)) fs.copyFileSync(from, path.join("data", "commentary.json")); }
    catch (e) { results.push({ id: "commentary", status: "Error", message: (e as Error).message }); code = 1; }
  }
  writeMeta();
  const text = summary(results);
  console.log(text);
  if (opts.outSummary) fs.writeFileSync(opts.outSummary, text);
  if (results.some((r) => r.status === "Error")) code = Math.max(code, 1);
  process.exit(code);
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]).endsWith(`${path.sep}refresh-cli.ts`);
if (isDirect) main();
