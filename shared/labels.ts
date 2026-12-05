// v1.10 display names and move labels. Wording only: the computed rules (server/research.ts shareLabel/optionLabel,
// TRIM_MAX_CUT = 30%) are unchanged, and each short tag keeps the full computed label as its detail.
import type { Move } from "./schema";

export const APP_TAGLINE = "Follow the money. Read the filings.";
/** Internal view keys stay as before (URLs, tests); these are the names shown. */
export const VIEW_LABELS: Record<string, string> = {
  Changes: "The Moves",
  "Cross-investor": "Crowd Check",
  Rotation: "Sector map",
  Options: "The Options Book",
  Watchlist: "Watchlist",
  Sources: "The Fine Print",
  Preferences: "Preferences",
};
export const viewLabel = (view: string) => VIEW_LABELS[view] || view;
/** Sidebar labels. The Options page H1 stays "The Options Book". */
export const NAV_LABELS: Record<string, string> = { ...VIEW_LABELS, Options: "Options Book" };
export const navLabel = (view: string) => (view === "Congress" ? CONGRESS_NAME : NAV_LABELS[view] || viewLabel(view));
export const CONGRESS_NAME = "Congress Disclosures";
export const CONGRESS_SUBTITLE = "Periodic Transaction Reports, filed by members";
export const SNAPSHOT_LINE = "13F is a quarter-end snapshot of long US equity positions. Funds file up to 45 days after the quarter ends. It is not a trade feed: it shows no shorts, no non-US holdings and no intra-quarter trades.";
export const LAG_LINE = "Funds file up to 45 days after quarter end.";
export const PHONE_CAVEAT = "Quarter-end snapshot of long US equity positions. Filed up to 45 days late. Not a trade feed.";
export const FOOTER_LINE = "Public SEC and congressional disclosure data. Not investment advice. Not affiliated with the SEC.";

const MINUS = "\u2212";
const quarterName = (p: string) => `Q${Math.ceil(Number(p.slice(5, 7)) / 3)} ${p.slice(0, 4)}`;
/** "Awaiting Q4 2026 filing": the quarter being compared that this filer hasn't filed yet. */
export const awaitingLabel = (period: string) => `Awaiting ${quarterName(period)} filing`;

export type Tag = { text: string; detail?: string };
const pctText = (n: number) => `${Math.abs(n).toFixed(1)}%`;
/** Share-move tag: NEW POSITION, ADDED +X%, TRIMMED −X% (cut under 30%), CUT −X%, EXITED, SHARES OUT / CALLS STILL ON. */
export function moveTag(m: Pick<Move, "kind" | "change" | "label">): Tag {
  const label = m.label || m.kind;
  const tail = label.match(/\((still [^)]*)\)/)?.[1];
  switch (m.kind) {
    case "New position":
      return { text: "NEW POSITION" };
    case "Addition":
      return { text: `ADDED +${pctText(m.change ?? 0)}` };
    case "Reduction":
      return { text: `${label.startsWith("Trim") ? "TRIMMED" : "CUT"} ${MINUS}${pctText(m.change ?? 0)}`, detail: tail };
    case "Full exit":
      if (label === "Shares exited; calls still reported") return { text: "SHARES OUT / CALLS STILL ON", detail: "shares exited; calls still reported" };
      if (label.startsWith("Shares exited; calls increased")) return { text: "SHARES OUT / CALLS UP", detail: "shares exited; calls increased by a comparable amount" };
      return { text: "EXITED" };
  }
  return { text: label.toUpperCase() };
}
const OPTION_TAGS: [RegExp, string][] = [
  [/^Calls added; shares exited/, "CALLS ADDED / SHARES OUT"],
  [/^Calls added/, "CALLS ADDED"],
  [/^Calls increased; shares exited/, "CALLS UP / SHARES OUT"],
  [/^Calls increased/, "CALLS UP"],
  [/^Calls closed \/ shares kept/, "CALLS CLOSED / SHARES KEPT"],
  [/^Calls closed/, "CALLS CLOSED"],
  [/^Calls reduced/, "CALLS REDUCED"],
  [/^Puts added/, "PUTS ADDED"],
  [/^Puts increased/, "PUTS UP"],
  [/^Puts closed/, "PUTS CLOSED"],
  [/^Puts reduced/, "PUTS REDUCED"],
];
/** Option-move tag, e.g. PUTS ADDED. The parenthetical (e.g. "shares or calls also reported") stays as detail. */
/** Deterministic chips. No judgment words. */
export function outlierChips(m: { weightBefore?: number; weightAfter?: number; change?: number | null }): string[] {
  const chips: string[] = [];
  if ((m.weightBefore ?? 0) < 0.5 && (m.change ?? 0) > 500) chips.push("From a small base");
  if ((m.weightAfter ?? 0) >= 25) chips.push(`Concentrated: ${(m.weightAfter ?? 0).toFixed(1)}% of this fund's share book`);
  return chips;
}

export function optionTag(label: string): Tag {
  const hit = OPTION_TAGS.find(([re]) => re.test(label));
  return { text: hit ? hit[1] : label.toUpperCase(), detail: label.match(/\(([^)]*)\)/)?.[1] };
}
