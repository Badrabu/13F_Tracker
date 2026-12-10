// When a scheduled data refresh is allowed to fetch. refresh.yml wakes up every
// day at 16:00 UTC and runs script/should-refresh.ts. "Scheduled" is that instant,
// not a promise that GitHub runs on time.
//
// The gate itself lives in shared/filingCalendar.ts: every day during a filing
// window while any registry fund is missing that quarter, otherwise Monday only.
// nextRun() below assumes the stored books are complete (missing = false), which
// is the date the status pill can know without reading every filing.

import { shouldRefresh } from "./filingCalendar";

export const WEEKLY = { day: 1, hourUtc: 16 } as const;

const DAILY_CRON = "0 16 * * *";

export const SCHEDULE_CRONS = [DAILY_CRON] as const;

function atHour(year: number, monthIndex: number, day: number, hourUtc: number): Date {
  return new Date(Date.UTC(year, monthIndex, day, hourUtc, 0, 0, 0));
}

/** Next 16:00 UTC at which a scheduled refresh would run. */
export function nextRun(now: Date, missing = false): Date {
  const start = new Date(now.getTime());
  for (let i = 0; i < 400; i++) {
    const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + i));
    const candidate = atHour(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), WEEKLY.hourUtc);
    if (candidate.getTime() <= now.getTime()) continue;
    if (shouldRefresh(candidate, { missing }) === "run") return candidate;
  }
  throw new Error("No scheduled run in the search window");
}

/** True when `text` contains the daily cron exactly. */
export function cronsMatch(text: string): boolean {
  return SCHEDULE_CRONS.every((cron) => text.includes(cron));
}
