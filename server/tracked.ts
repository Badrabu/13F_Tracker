import fs from "node:fs";
import path from "node:path";
import { padCik, trackedId } from "../shared/ids";
import { trackedFileSchema, requestsFileSchema, statusFileSchema, MAX_TRACKED, type TrackedEntry } from "../shared/tracked";

// Resolved on use so a test can chdir into a temp folder and leave the repo's data/ untouched.
export const filersFile = () => path.resolve("data/tracked/filers.json");
export const statusFile = () => path.resolve("data/tracked/status.json");
export const requestsDir = () => path.resolve("data/requests");
const today = () => new Date().toISOString().slice(0, 10);
const stable = (v: unknown) => JSON.stringify(v, null, 2) + "\n";

/** Write only when the bytes change, so a second run leaves `git status` clean (idempotent). */
export function writeIfChanged(file: string, value: unknown): boolean {
  const next = stable(value);
  if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === next) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + ".tmp", next);
  fs.renameSync(file + ".tmp", file);
  return true;
}

export function readTracked(): { schemaVersion: 1; filers: TrackedEntry[] } {
  const file = filersFile();
  if (!fs.existsSync(file)) return { schemaVersion: 1, filers: [] };
  const p = trackedFileSchema.safeParse(JSON.parse(fs.readFileSync(file, "utf8")));
  if (!p.success) throw new Error(`data/tracked/filers.json failed schema: ${p.error.issues[0]?.message}`);
  return p.data;
}
export function readStatus() {
  const file = statusFile();
  if (!fs.existsSync(file)) return { schemaVersion: 1 as const, filers: [] };
  const p = statusFileSchema.safeParse(JSON.parse(fs.readFileSync(file, "utf8")));
  if (!p.success) throw new Error(`data/tracked/status.json failed schema: ${p.error.issues[0]?.message}`);
  return p.data;
}

/** "0001541617, CIK1541617 1777813" -> padded CIKs. A bad token stops the run before any SEC call. */
export function parseCikList(text: string): string[] {
  const parts = text.split(/[\s,;]+/).filter(Boolean);
  for (const p of parts) if (!/^(?:CIK)?0*\d{1,10}$/i.test(p)) throw new Error(`"${p}" is not an SEC CIK (1 to 10 digits).`);
  return parts.map((p) => padCik(p.replace(/^CIK/i, "")));
}
export function readRequests(dir = requestsDir()): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".json")).sort()) {
    const p = requestsFileSchema.safeParse(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
    if (!p.success) throw new Error(`data/requests/${f} failed schema: ${p.error.issues[0]?.message}`);
    out.push(...p.data.ciks.map(padCik));
  }
  return out;
}

/** Union of the saved list and new CIKs, sorted by CIK. Same input twice gives the same bytes. */
export function mergeTracked(extra: string[], source: string) {
  const have = new Map(readTracked().filers.map((f) => [f.cik, f]));
  for (const cik of extra) if (!have.has(cik)) have.set(cik, { cik, id: trackedId(cik), name: `CIK ${cik}`, addedAt: today(), source });
  const filers = [...have.values()].sort((a, b) => a.cik.localeCompare(b.cik));
  if (filers.length > MAX_TRACKED) throw new Error(`Tracked list would hold ${filers.length} funds; the cap is ${MAX_TRACKED}.`);
  return { schemaVersion: 1 as const, filers };
}
