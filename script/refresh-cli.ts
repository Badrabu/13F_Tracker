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
import { fetchStats, getPublic, importCommentary, importCongress, parseFiling, readJson, setRps, writeJson } from "../server/ingest";
import { RETAINED_QUARTERS } from "../server/config";
import { filerUnit } from "../shared/valueUnit";
import { tallyFilings } from "../shared/filingCheck";
import { filersFile, mergeTracked, parseCikList, readRequests, readStatus, readTracked, statusFile, writeIfChanged } from "../server/tracked";
import type { TrackedEntry } from "../shared/tracked";

type Flags = {
  dryRun: boolean; filers: string; quarters: number; congress: boolean; commentary: boolean;
  backfill: boolean; force: boolean; fromArchive: boolean; rederive: boolean;
  outSummary: string; rps: number; archiveDir: string;
  addCiks: string; requestsDir: string; bootstrapQuarters: number;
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
    addCiks: get("--add-ciks") || process.env.ADD_CIKS || "",
    requestsDir: get("--requests-dir") || "data/requests",
    bootstrapQuarters: Math.min(8, Math.max(2, Number(get("--bootstrap-quarters") || 4))),
  };
}

const SKIP = new Set(["issuer-names.json", "sec-tickers.json", "filing-index.json", "meta.json", "ticker-map.json", "commentary.json", "congress.json"]);

export function starterFiles(dir = "data"): string[] {
  return fs.readdirSync(dir).filter((f) => f.endsWith(".json") && !SKIP.has(f) && !f.startsWith("sector") && !f.startsWith("manifest")).filter((f) => {
    try { return Array.isArray(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")).docs); } catch { return false; }
  });
}

export function localPlan(dir = "data", opts: { addCiks?: string; requestsDir?: string } = {}): string {
  const lines = ["History depth (original 13F quarters on file). Eight quarter-pairs need 9 quarters.", "Dry run: no network requests and no files written."];
  try {
    const tracked = mergeTracked([...parseCikList(opts.addCiks || ""), ...readRequests(opts.requestsDir || "data/requests")], "dry-run");
    const missing = tracked.filers.filter((t) => !fs.existsSync(path.join(dir, `${t.id}.json`)));
    lines.push(`Would bootstrap ${missing.length} tracked funds: ${missing.map((t) => t.id).join(", ") || "none"}`);
  } catch (e) {
    lines.push(`Would bootstrap 0 tracked funds: ${(e as Error).message}`);
  }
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

export async function refreshOne(file: string, opts: Flags, now: string): Promise<{ id: string; status: string; message: string }> {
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

type Result = { id: string; status: string; message: string; kind?: "bootstrap" };
const statusNotes = new Map<string, { state: "ready" | "failed" | "insufficient"; reason: string; quarters: number; unit: "dollars" | "thousands" | "unverified" | "n/a" }>();
const pick13F = (r: { accessionNumber?: string[]; form: string[]; reportDate: string[]; filingDate: string[] }) => (r.accessionNumber || []).map((a: string, i: number) => ({ accession: a, form: r.form[i] || "", period: r.reportDate[i] || "", filed: r.filingDate[i] || "" }))
  .filter((d: { form: string; period: string }) => ["13F-HR", "13F-HR/A"].includes(d.form) && /^\d{4}-\d{2}-\d{2}$/.test(d.period));
const periodsOf = (e: { form: string; period: string }[]) => [...new Set(e.filter((d) => d.form === "13F-HR").map((d) => d.period))].sort().reverse();

const peerCache = new Map<string, Map<string, number>>();
/** Median dollar price per CUSIP for one quarter across every fund already stored. */
function peerPrices(period: string): Map<string, number> {
  const hit = peerCache.get(period);
  if (hit) return hit;
  const samples = new Map<string, number[]>();
  for (const f of starterFiles()) {
    const set = JSON.parse(fs.readFileSync(path.join("data", f), "utf8")) as FilingSet;
    for (const d of set.docs) {
      if (d.period !== period || d.amendmentType) continue;
      for (const r of d.rows) {
        if (r.option || r.unit !== "SH" || !(r.shares > 0) || !(r.value > 0)) continue;
        const a = samples.get(r.cusip) || [];
        a.push((r.value * (d.valueScale ?? 1)) / r.shares);
        samples.set(r.cusip, a);
      }
    }
  }
  const out = new Map<string, number>();
  for (const [c, a] of samples) { a.sort((x, y) => x - y); out.set(c, a[Math.floor(a.length / 2)]!); }
  peerCache.set(period, out);
  return out;
}

/** Build data/<id>.json for a tracked fund that has no file. Every failure is recorded and nothing partial is written. */
export async function bootstrapOne(t: TrackedEntry, opts: Flags, now: string): Promise<Result> {
  const cik = String(Number(t.cik));
  const stop = (state: "failed" | "insufficient", reason: string): Result => {
    statusNotes.set(t.cik, { state, reason, quarters: 0, unit: "n/a" });
    return { id: t.id, status: "Error", kind: "bootstrap", message: reason };
  };
  try {
    const sub = JSON.parse((await getPublic(`https://data.sec.gov/submissions/CIK${t.cik}.json`, { attempts: 5 })).toString());
    if (!sub.filings?.recent) return stop("failed", "SEC returned an incomplete filer record.");
    const entries = pick13F(sub.filings.recent);
    for (const f of (sub.filings.files || []).slice(0, 3)) {
      if (periodsOf(entries).length >= opts.bootstrapQuarters) break;
      if (!/^[\w-]+\.json$/.test(f.name)) continue;
      entries.push(...pick13F(JSON.parse((await getPublic(`https://data.sec.gov/submissions/${f.name}`, { attempts: 5 })).toString())));
    }
    const periods = periodsOf(entries).slice(0, opts.bootstrapQuarters);
    if (periods.length < 2) return stop("insufficient", `SEC lists ${periods.length} quarter(s) of 13F-HR for this filer. Two are needed to compare, so nothing was stored.`);
    const selected = entries
      .filter((d: { period: string }) => periods.includes(d.period))
      .sort((a: { filed: string; accession: string }, b: { filed: string; accession: string }) => a.filed.localeCompare(b.filed) || a.accession.localeCompare(b.accession));
    const docs: FilingDoc[] = [];
    for (const d of selected) docs.push(await fetchDoc(cik, d, opts));
    const shareRows = (doc: FilingDoc) => doc.rows.filter((r) => !r.option && r.unit === "SH");
    const decided = filerUnit(docs.map((d) => ({ accession: d.accession, period: d.period, rows: shareRows(d) })), (d) => peerPrices(d.period || ""));
    if (decided.unit === "unverified") return stop("failed", `The value unit could not be verified, so nothing was stored. ${decided.reason}`);
    for (const doc of docs) {
      doc.valueScale = decided.unit === "thousands" ? 1000 : 1;
      const p = doc.parsedValue, reported = doc.reportedValueTotal;
      if (p && reported !== undefined && reported > 0) {
        const scale = doc.valueScale;
        const sum = (p.shares + p.options + p.other) * scale;
        const cover = reported * scale;
        if (Math.abs(sum - cover) / cover > 0.005) return stop("failed", `Filing ${doc.accession}: rows add up to ${sum} but the cover says ${cover} (more than 0.5% apart). Nothing was stored.`);
      }
    }
    const set = mergeObserved(null, { id: t.id, cik, name: sub.name || t.name, observed_at: now, docs }, now);
    const valid = validateStoredFilingSet(set);
    if (!valid.ok) return stop("failed", `Schema rejected the filing set: ${valid.reason}`);
    const bytes = Buffer.byteLength(JSON.stringify(set));
    if (bytes > 90 * 1024 * 1024) return stop("failed", `The file would be ${bytes} bytes, over the 90 MB limit.`);
    writeJson(path.join("data", `${t.id}.json`), set);
    const unit = docs.every((d) => d.valueScale === 1000) ? "thousands" : "dollars";
    statusNotes.set(t.cik, { state: "ready", reason: "", quarters: periods.length, unit });
    return { id: t.id, status: "Updated", kind: "bootstrap", message: `Added ${sub.name}: ${periods.length} quarters, ${docs.length} filings, unit ${unit}` };
  } catch (e) {
    const err = e as Error & { code?: number };
    if (err.code === 2) throw err;
    return stop("failed", `Could not load this filer from SEC: ${err.message}`);
  }
}

/** Rewrites data/tracked/status.json and the SEC names in data/tracked/filers.json. Only changed bytes are written. */
export function writeTrackedState(tracked: { filers: TrackedEntry[] }) {
  const prev = new Map(readStatus().filers.map((s) => [s.cik, s]));
  const day = new Date().toISOString().slice(0, 10);
  const filers = tracked.filers.flatMap((t) => {
    const file = path.join("data", `${t.id}.json`);
    const set = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as FilingSet) : null;
    const note = statusNotes.get(t.cik);
    if (!set && !note) return prev.has(t.cik) ? [prev.get(t.cik)!] : [];
    const next = set && (!note || note.state === "ready")
      ? { state: "ready" as const, reason: "", quarters: new Set(set.docs.filter((d) => !d.amendmentType).map((d) => d.period)).size, unit: set.docs.every((d) => d.valueScale === 1000) ? "thousands" as const : "dollars" as const }
      : { state: note!.state, reason: note!.reason, quarters: note!.quarters, unit: note!.unit };
    const old = prev.get(t.cik);
    const same = !!old && old.state === next.state && old.reason === next.reason && old.quarters === next.quarters && old.unit === next.unit;
    return [{ cik: t.cik, ...next, since: same ? old!.since : day }];
  });
  writeIfChanged(statusFile(), { schemaVersion: 1, filers });
  const names = tracked.filers.map((t) => {
    const f = path.join("data", `${t.id}.json`);
    const n = fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, "utf8")) as FilingSet).name : t.name;
    return { ...t, name: (n || t.name).slice(0, 130) };
  });
  writeIfChanged(filersFile(), { schemaVersion: 1, filers: names });
}

export function writeMeta(dir = "data"): void {
  const quarters: Record<string, number> = {};
  let latestFiled = "";
  let checkedAt = "";
  let docs = 0;
  const skip = new Set(["filing-index.json", "issuer-names.json", "sec-tickers.json", "congress.json", "commentary.json", "meta.json", "ticker-map.json"]);
  const sets: FilingSet[] = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith(".json") || skip.has(name) || name.startsWith("sector-")) continue;
    const set = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")) as FilingSet;
    if (!Array.isArray(set.docs)) continue;
    sets.push(set);
  }
  for (const file of starterFiles(dir)) {
    const set = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")) as FilingSet;
    const periods = new Set(set.docs.filter((d) => !d.amendmentType).map((d) => d.period));
    quarters[set.id] = periods.size;
    docs += set.docs.length;
    if (set.observed_at > checkedAt) checkedAt = set.observed_at;
    for (const d of set.docs) if (d.filed > latestFiled) latestFiled = d.filed;
  }
  const tally = tallyFilings(sets);
  const meta = {
    checkedAt, dataUpdatedAt: latestFiled, latestFiled, quarters,
    rowCheck: { rowMatch: tally.check.rowMatch, rowMismatch: tally.check.rowMismatch },
    valueCheck: { valueMatch: tally.check.valueMatch, valueMismatch: tally.check.valueMismatch, valueNotReported: tally.check.valueNotReported },
    valueMismatches: tally.valueMismatches,
    counts: { filers: Object.keys(quarters).length, docs },
    congressCheckedAt: null as string | null,
  };
  writeJson(path.join(dir, "meta.json"), meta);
}

function summary(results: Result[]): string {
  const line = (title: string, rows: string[]) => [`## ${title}`, ...(rows.length ? rows : ["None"]), ""].join("\n");
  return [
    line("New filings", results.filter((r) => r.status === "Updated").map((r) => `- ${r.id}: ${r.message}`)),
    line("Updated filers", results.filter((r) => r.status === "Updated").map((r) => `- ${r.id}`)),
    line("Unchanged", results.filter((r) => r.status === "Unchanged").map((r) => `- ${r.id}`)),
    line("Errors (last-good kept)", results.filter((r) => r.status === "Error").map((r) => `- ${r.id}: ${r.message}`)),
    line("New funds (bootstrap)", results.filter((r) => r.kind === "bootstrap").map((r) => `- ${r.id}: ${r.status === "Error" ? "NOT LOADED. " : ""}${r.message}`)),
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
    const text = localPlan("data", opts);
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
  setRps(opts.rps);
  let tracked = readTracked();
  try {
    tracked = mergeTracked([...parseCikList(opts.addCiks), ...readRequests(opts.requestsDir)], `refresh-${new Date().toISOString().slice(0, 10)}`);
    writeIfChanged(filersFile(), tracked);
  } catch (e) { console.error((e as Error).message); process.exit(2); }
  const trackedIds = new Set(tracked.filers.map((t) => t.id));
  const wanted = (id: string) => ["starter", "all"].includes(opts.filers) || (opts.filers === "tracked" ? trackedIds.has(id) : opts.filers.split(",").includes(id));
  const files = starterFiles().filter((f) => wanted(f.replace(/\.json$/, "")));
  const missing = tracked.filers.filter((t) => wanted(t.id) && !fs.existsSync(path.join("data", `${t.id}.json`)));
  const results: Result[] = [];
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
  for (const t of missing) {
    try { results.push(await bootstrapOne(t, opts, now)); }
    catch (e) { console.error((e as Error).message); process.exit(2); }
    if (results[results.length - 1]!.status === "Error") code = 1;
  }
  writeTrackedState(tracked);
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
