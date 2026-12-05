// Count retained quarters and, with --apply, fetch older 13F quarters. Dry-run is the default.
// --apply is intentionally not run from CI or from this upgrade. It would contact SEC EDGAR.
// Usage: npx tsx script/backfill-history.ts [--apply]
import fs from "node:fs";
import path from "node:path";

const apply = process.argv.includes("--apply");
if (apply) {
  const { spawnSync } = await import("node:child_process");
  const run = spawnSync("npx", ["tsx", "script/refresh-cli.ts", "--backfill", "--quarters", "8"], { stdio: "inherit" });
  process.exit(run.status ?? 1);
}

const files = fs.readdirSync("data").filter((f) => /^[a-z]+\.json$/.test(f) && !f.startsWith("sector"));
const rows: { id: string; quarters: number; periods: string[] }[] = [];
for (const file of files) {
  const set = JSON.parse(fs.readFileSync(path.join("data", file), "utf8")) as { id?: string; docs?: { period: string; amendmentType?: string }[] };
  if (!set.docs) continue;
  const periods = [...new Set(set.docs.filter((d) => !d.amendmentType).map((d) => d.period))].sort();
  rows.push({ id: set.id || file.replace(/\.json$/, ""), quarters: periods.length, periods });
}
rows.sort((a, b) => a.quarters - b.quarters || a.id.localeCompare(b.id));
const need = 9;
console.log("History depth (original 13F quarters on file). Eight quarter-pairs need 9 quarters.");
for (const r of rows) console.log(`${r.id}\t${r.quarters}\t${r.periods.join(",")}`);
const short = rows.filter((r) => r.quarters < need);
console.log(short.length ? `${short.length} filer(s) need a backfill before an 8-column heat map can be filled from stored filings. This was a dry run.` : "Every starter filer already has 9 quarters.");
