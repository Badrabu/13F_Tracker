// Runtime paths and limits. Every value can be overridden with an environment variable; tests use FILING_WATCH_RUNTIME.
import path from "node:path";
const int = (raw: string | undefined, fallback: number, min: number, max: number) => {
  const n = Number(raw);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};
export const runtimeDir = () => path.resolve(process.env.FILING_WATCH_RUNTIME || "runtime");
/** Quarters kept per filer. Eight quarter pairs need nine quarter-ends on file. Cap stays 8. */
export const RETAINED_QUARTERS = int(process.env.FILING_WATCH_RETAINED_QUARTERS, 8, 2, 8);
/** Most filers one viewer can follow (built-in starter names count). */
export const FOLLOW_CAP = int(process.env.FILING_WATCH_FOLLOW_CAP, 120, 1, 200);
/** A shared filer with no followers for this many days is cleared from the cache ("cold"). */
export const COLD_AFTER_DAYS = int(process.env.FILING_WATCH_COLD_AFTER_DAYS, 90, 1, 3650);
/** Imports that may run at once across all viewers. SEC request pacing is global on top of this. */
export const MAX_CONCURRENT_IMPORTS = 2;
