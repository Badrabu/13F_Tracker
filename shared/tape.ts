// v1.13 Hot Tape: the securities moved by the most funds in view this quarter. Shares only (option moves live in
// The Options Book), only moves that meet the viewer's thresholds, ranked by fund count. Computed in the browser.
import type { Investor, Move, Settings } from "./schema";
import { qualifies } from "./pages";

export const TAPE_SIZE = 8;
export const TAPE_MIN_FUNDS = 2;
export type TapeItem = { cusip: string; company: string; securityClass: string; funds: number; up: number; down: number; upIds: string[]; downIds: string[] };
export const isUp = (m: Move) => m.kind === "Addition" || m.kind === "New position";

/** The same eligibility as The Moves feed: an active 13F name in view, an unmuted security, a move over the thresholds. */
export function tapeEligible(m: Move, inView: Record<string, Investor>, settings: Settings, muted: string[]): boolean {
  const i = inView[m.investorId];
  if (!i || i.category !== "13F" || i.removed || i.paused || i.muted) return false;
  if (muted.includes(m.cusip)) return false;
  return qualifies(m, settings);
}

export function hotTape(moves: Move[], inView: Record<string, Investor>, settings: Settings, muted: string[], size = TAPE_SIZE): TapeItem[] {
  const by = new Map<string, TapeItem & { seen: Set<string> }>();
  for (const m of moves) {
    if (!tapeEligible(m, inView, settings, muted)) continue;
    const x = by.get(m.cusip) || { cusip: m.cusip, company: m.company, securityClass: m.securityClass, funds: 0, up: 0, down: 0, upIds: [], downIds: [], seen: new Set<string>() };
    if (!x.seen.has(m.investorId)) {
      x.seen.add(m.investorId);
      x.funds++;
      if (isUp(m)) { x.up++; x.upIds.push(m.investorId); } else { x.down++; x.downIds.push(m.investorId); }
    }
    by.set(m.cusip, x);
  }
  return [...by.values()]
    .filter((x) => x.funds >= TAPE_MIN_FUNDS)
    .sort((a, b) => b.funds - a.funds || b.up - a.up || a.company.localeCompare(b.company))
    .slice(0, size)
    .map(({ seen, ...x }) => x);
}
/** Screen-reader wording for one chip: "Microsoft Corp: 4 funds, 3 added or new, 1 cut or exited". */
export function tapeLabel(x: TapeItem): string {
  const parts = [x.up ? `${x.up} added or new` : "", x.down ? `${x.down} cut or exited` : ""].filter(Boolean);
  return `${x.company}: ${x.funds} funds, ${parts.join(", ")}. Open Name Check.`;
}
