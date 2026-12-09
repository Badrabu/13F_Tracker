// 13F deadline: 45 days after quarter-end. A Saturday, Sunday, or federal holiday
// rolls forward to the next business day. The window is that deadline, seven
// days before it, and seven days after it.

const QUARTER_ENDS = ["03-31", "06-30", "09-30", "12-31"];

function parseISO(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}
export function addDays(day: string, n: number): string {
  const d = parseISO(day);
  d.setUTCDate(d.getUTCDate() + n);
  return isoDate(d);
}
function nthWeekday(year: number, monthIndex: number, weekday: number, n: number): string {
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const delta = (weekday - first.getUTCDay() + 7) % 7;
  return isoDate(new Date(Date.UTC(year, monthIndex, 1 + delta + (n - 1) * 7)));
}
function lastWeekday(year: number, monthIndex: number, weekday: number): string {
  const last = new Date(Date.UTC(year, monthIndex + 1, 0));
  const delta = (last.getUTCDay() - weekday + 7) % 7;
  return isoDate(new Date(Date.UTC(year, monthIndex, last.getUTCDate() - delta)));
}
function observe(day: string): string {
  const weekday = parseISO(day).getUTCDay();
  if (weekday === 6) return addDays(day, -1);
  if (weekday === 0) return addDays(day, 1);
  return day;
}

/** Federal holidays for `year`, with Saturday/Sunday holidays observed on Friday/Monday. */
export function federalHolidays(year: number): Set<string> {
  const fixed = ["01-01", "06-19", "07-04", "11-11", "12-25"].map((md) => observe(`${year}-${md}`));
  const floating = [
    nthWeekday(year, 0, 1, 3),
    nthWeekday(year, 1, 1, 3),
    lastWeekday(year, 4, 1),
    nthWeekday(year, 8, 1, 1),
    nthWeekday(year, 9, 1, 2),
    nthWeekday(year, 10, 4, 4),
  ];
  return new Set([...fixed, ...floating]);
}

export function isBusinessDay(day: string): boolean {
  const weekday = parseISO(day).getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  return !federalHolidays(parseISO(day).getUTCFullYear()).has(day);
}

/** Filing deadline for a quarter-end date `YYYY-MM-DD`. */
export function deadline(period: string): string {
  let day = addDays(period, 45);
  for (let i = 0; i < 8 && !isBusinessDay(day); i++) day = addDays(day, 1);
  return day;
}

export function inWindow(period: string, day: string): boolean {
  const due = deadline(period);
  return day >= addDays(due, -7) && day <= addDays(due, 7);
}

/** The quarter whose filing window contains `day`, if any. */
export function windowPeriod(day: string): string | undefined {
  const year = Number(day.slice(0, 4));
  const candidates: string[] = [];
  for (const y of [year - 1, year, year + 1]) for (const end of QUARTER_ENDS) candidates.push(`${y}-${end}`);
  return candidates.find((period) => inWindow(period, day));
}

export type RefreshDecision = "run" | "idle";

/**
 * Scheduled refresh rule. `missing` is true when any registry fund has no stored
 * filing for the quarter whose window contains `now`. A manual run always refreshes.
 * Monday is UTC Monday, which is the day the daily job is allowed to sweep outside
 * the window and after every fund is already in.
 */
export function shouldRefresh(now: Date, opts: { missing: boolean; manual?: boolean }): RefreshDecision {
  if (opts.manual) return "run";
  const day = isoDate(now);
  if (windowPeriod(day) && opts.missing) return "run";
  if (now.getUTCDay() === 1) return "run";
  return "idle";
}
