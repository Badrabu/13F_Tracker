// v1.12 rules shared by Dossier and Name Check. They reuse the existing thresholds and tags; nothing is recomputed.
import type { Move, NameCheckRow, Settings } from "./schema";
import { moveTag } from "./labels";

/** The Moves' threshold rule for one move (the same checks as the main feed, without investor mutes). */
export function qualifies(m: Move, s: Settings): boolean {
  if (m.reviewReasons?.length && !s.includeReview) return false;
  if (m.relevance < s.minWeight) return false;
  if (m.kind === "New position") return s.includeNew;
  if (m.kind === "Full exit") return s.includeExits;
  return Math.abs(m.change || 0) >= s.minChange;
}
export const moveId = (investorId: string, cusip: string, period: string) => `${investorId}-${cusip}-${period}`;
export type NameStatus = { text: string; tone: "up" | "down" | "neutral"; detail?: string; key: "new" | "added" | "cut" | "exited" | "held" | "none" | "not-compared" };
const q = (p: string) => `Q${Math.ceil(Number(p.slice(5, 7)) / 3)} ${p.slice(0, 4)}`;
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "\u2212" : ""}${Math.abs(n).toFixed(1)}%`;
/**
 * One fund's chip on Name Check. NEW and EXITED always show (with a note when under your thresholds); additions and
 * reductions under your thresholds show as HELD with the actual change, so nothing is hidden.
 */
export function nameStatus(r: NameCheckRow, move: Move | undefined, s: Settings): NameStatus {
  if (!r.compared) return { text: "NOT COMPARED", tone: "neutral", key: "not-compared", detail: `latest filing on file is ${q(r.period)}` };
  const p = r.previousShares, n = r.shares;
  if (!p && !n) return { text: "NO SHARES", tone: "neutral", key: "none", detail: r.calls || r.puts || r.previousCalls || r.previousPuts ? "options only, see below" : "held in an earlier quarter" };
  if (p === n) return { text: "HELD", tone: "neutral", key: "held", detail: "share count unchanged" };
  const under = move && !qualifies(move, s) ? "below your thresholds" : undefined;
  if (!p) return { text: "NEW POSITION", tone: "up", key: "new", detail: under };
  if (!n) return { text: move ? moveTag(move).text : "EXITED", tone: "down", key: "exited", detail: under || (move && moveTag(move).detail) };
  const change = ((n - p) / p) * 100;
  if (!move || !qualifies(move, s)) return { text: "HELD", tone: "neutral", key: "held", detail: `${signed(change)} shares, below your thresholds` };
  return { text: moveTag(move).text, tone: n > p ? "up" : "down", key: n > p ? "added" : "cut", detail: moveTag(move).detail };
}
