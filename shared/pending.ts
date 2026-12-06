import { cikFromUrl } from "./follows";
import { padCik } from "./ids";
import type { Investor } from "./schema";
import type { TrackedView } from "./tracked";

export type PendingRow = { id: string; name: string; cik: string; state: "queued" | "scheduled" | "failed" | "insufficient"; reason: string };

/** Followed 13F funds that are not in the built filings. Queued means the refresh has not been asked to load them yet. */
export function pendingFollows(investors: Investor[], tracked: TrackedView[], loadedIds: Set<string>): PendingRow[] {
  const byId = new Map(tracked.map((t) => [t.id, t]));
  const rows: PendingRow[] = [];
  for (const i of investors) {
    if (i.removed || i.category !== "13F" || loadedIds.has(i.id)) continue;
    const cik = cikFromUrl(i.url);
    if (!cik) continue;
    const t = byId.get(i.id);
    const state = !t ? "queued" : t.state === "failed" || t.state === "insufficient" ? t.state : "scheduled";
    rows.push({ id: i.id, name: i.name, cik: padCik(cik), state, reason: t?.reason || "" });
  }
  return rows;
}

export function requestsJson(rows: PendingRow[], day: string) {
  return { ciks: rows.filter((r) => r.state === "queued").map((r) => r.cik), requestedAt: day };
}
