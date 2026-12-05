// The only definition of when data refresh is scheduled. refresh.yml must match these constants.
// "Scheduled" is the cron instant, not a promise that GitHub runs on time.

export const WEEKLY = { day: 1, hourUtc: 16 } as const;
/** Day-of-month range 14 through 28, in February, May, August and November. */
export const SEASON = { months: [2, 5, 8, 11], dayStart: 14, dayEnd: 28, hourUtc: 16 } as const;

const WEEKLY_CRON = "0 16 * * 1";
const SEASON_CRON = "0 16 14-28 2,5,8,11 *";

export const SCHEDULE_CRONS = [WEEKLY_CRON, SEASON_CRON] as const;

function atHour(year: number, monthIndex: number, day: number, hourUtc: number): Date {
  return new Date(Date.UTC(year, monthIndex, day, hourUtc, 0, 0, 0));
}

/** Next Monday 16:00 UTC, or the next in-season 16:00 UTC, whichever is sooner and still ahead of `now`. */
export function nextRun(now: Date): Date {
  const candidates: Date[] = [];
  const start = new Date(now.getTime());
  for (let i = 0; i < 400; i++) {
    const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + i));
    const year = d.getUTCFullYear();
    const month = d.getUTCMonth();
    const day = d.getUTCDate();
    if (d.getUTCDay() === WEEKLY.day) candidates.push(atHour(year, month, day, WEEKLY.hourUtc));
    if ((SEASON.months as readonly number[]).includes(month + 1) && day >= SEASON.dayStart && day <= SEASON.dayEnd) {
      candidates.push(atHour(year, month, day, SEASON.hourUtc));
    }
  }
  const upcoming = candidates.filter((c) => c.getTime() > now.getTime()).sort((a, b) => a.getTime() - b.getTime());
  if (!upcoming[0]) throw new Error("No scheduled run in the search window");
  return upcoming[0];
}

/** True when `text` contains both cron lines exactly. */
export function cronsMatch(text: string): boolean {
  return SCHEDULE_CRONS.every((cron) => text.includes(cron));
}
