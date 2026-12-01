// One queue for every source import across all viewers: at most MAX_CONCURRENT_IMPORTS run at once,
// and a second request for the same key (e.g. the same CIK) joins the import already in flight.
import { MAX_CONCURRENT_IMPORTS } from "./config";
let running = 0;
const waiting: (() => void)[] = [];
const inflight = new Map<string, Promise<unknown>>();
async function acquire() {
  if (running < MAX_CONCURRENT_IMPORTS) { running++; return; }
  await new Promise<void>((resolve) => waiting.push(resolve)); // the slot is handed over by release()
}
function release() {
  const next = waiting.shift();
  if (next) next(); else running--;
}
export function enqueueImport<T>(key: string, task: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key);
  if (existing) return existing as Promise<T>;
  const job = (async () => {
    await acquire();
    try { return await task(); } finally { release(); }
  })().finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}
export const queueStats = () => ({ running, waiting: waiting.length, inflight: inflight.size, max: MAX_CONCURRENT_IMPORTS });
