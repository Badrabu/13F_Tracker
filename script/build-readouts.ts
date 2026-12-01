// Builds runtime/readouts.json: plain-English readouts for House PTRs.
// Facts (amounts, dates) and flags come from runtime/congress.json; the short
// commentary and scanned-filing summaries come from script/readout-notes.json,
// written by the Perplexity agent during reviews. No LLM runs inside the app.
// Usage: npx tsx script/build-readouts.ts [--push]
import fs from "node:fs";
import path from "node:path";
import { READOUT_DISCLOSURE, type CongressData, type CongressTrade, type Readout, type ReadoutData, type ReadoutSummary } from "@shared/schema";
import { persistSource, managedStorage } from "../server/durable";

type Note = { headline?: string; commentary: string; details?: string[]; flags?: string[]; scanned?: boolean };
type Notes = { reports: Record<string, Note>; summaries: ReadoutSummary[] };

const congress = JSON.parse(fs.readFileSync("runtime/congress.json", "utf8")) as CongressData;
const notes = JSON.parse(fs.readFileSync("script/readout-notes.json", "utf8")) as Notes;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const low = (amount: string) => Number((amount.match(/\$([\d,]+)/)?.[1] || "0").replace(/,/g, ""));
const kind = (t: CongressTrade) =>
  /\[OP\]/.test(t.asset) ? "call options" : /Exercised/i.test(t.details) ? "option exercise" : /Donor-Advised|Contribution/i.test(t.details) ? "gift to donor-advised fund" : /merger|spinoff|cash in lieu/i.test(t.details) ? "corporate action" : /\[AB\]|LLC/.test(t.asset) ? "private investment" : "stock";
const short = (t: CongressTrade) => t.ticker || t.asset.replace(/\s*\[.*?\]/g, "").slice(0, 40);

const items: Readout[] = [];
for (const r of congress.reports) {
  const trades = congress.trades.filter((t) => t.reportId === r.reportId);
  const note = notes.reports[r.reportId];
  if (!trades.length && !note) continue;
  // Flags are computed from congress.json only when the report was parsed; scanned reports carry
  // flags the agent recorded while reading the PDF.
  const flags = new Set<string>(trades.length ? [] : note?.flags || []);
  const details: string[] = [...(note?.details || [])];
  if (trades.length) {
    const maxLag = Math.max(...trades.map((t) => days(t.tradeDate, r.filed)));
    if (maxLag > 45) flags.add(`Filed ${maxLag} days after a trade (over 45)`);
    if (trades.some((t) => kind(t) === "call options")) flags.add("Options");
    if (trades.some((t) => ["corporate action", "gift to donor-advised fund", "option exercise"].includes(kind(t)))) flags.add("Includes non-trades");
    if (trades.some((t) => low(t.amount) >= 250001)) flags.add("$250,001+ trade");
    if (!note?.details)
      for (const t of trades)
        details.push(`${t.direction} · ${short(t)} · ${kind(t)} · ${t.amount} · ${t.tradeDate}${t.details ? ` — ${t.details}` : ""}`);
  }
  const buys = trades.filter((t) => t.direction === "Purchase").length, sells = trades.filter((t) => t.direction.startsWith("Sale")).length;
  items.push({
    id: `${r.investorId}-${r.reportId}`, investorId: r.investorId, reportId: r.reportId, filed: r.filed, url: r.url,
    headline: note?.headline || `${trades.length} transaction${trades.length === 1 ? "" : "s"}: ${buys} buy${buys === 1 ? "" : "s"}, ${sells} sale${sells === 1 ? "" : "s"}`,
    details, flags: [...flags], commentary: note?.commentary || "", scanned: note?.scanned,
  });
}
items.sort((a, b) => b.filed.localeCompare(a.filed));
const out: ReadoutData = { updatedAt: new Date().toISOString(), disclosure: READOUT_DISCLOSURE, items, summaries: notes.summaries };
fs.mkdirSync("runtime", { recursive: true });
fs.writeFileSync(path.join("runtime", "readouts.json"), JSON.stringify(out, null, 1));
console.log(`readouts: ${items.length} reports, ${out.summaries.length} summaries`);
if (process.argv.includes("--push")) {
  if (!managedStorage) throw Error("Supabase is not configured in .env");
  await persistSource("public", "readouts", out);
  console.log("pushed to Supabase (public/readouts)");
}
