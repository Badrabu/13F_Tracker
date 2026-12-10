// Prints "run" or "idle". The workflow treats anything other than "run" as a no-op.
// Manual runs do not need this script: the workflow skips the gate on workflow_dispatch.
import fs from "node:fs";
import path from "node:path";
import { shouldRefresh, windowPeriod, isoDate } from "../shared/filingCalendar";
import { registryGaps, type RegistryFile } from "../shared/registry";

const now = process.env.REFRESH_NOW ? new Date(process.env.REFRESH_NOW) : new Date();
const day = isoDate(now);
const period = windowPeriod(day);
const registry = JSON.parse(fs.readFileSync(path.join("data", "registry", "top50.json"), "utf8")) as RegistryFile;

function hasQuarter(id: string): boolean {
  if (!period || !/^[a-z0-9-]{1,80}$/i.test(id)) return false;
  const file = path.join("data", `${id}.json`);
  if (!fs.existsSync(file)) return false;
  const set = JSON.parse(fs.readFileSync(file, "utf8")) as { docs?: { period?: string; amendmentType?: string; error?: string }[] };
  return (set.docs || []).some((doc) => doc.period === period && !doc.amendmentType && !doc.error);
}

const missing = period ? registryGaps(registry, period, hasQuarter).length > 0 : false;
process.stdout.write(shouldRefresh(now, { missing, manual: process.env.GITHUB_EVENT_NAME === "workflow_dispatch" }));
process.stdout.write("\n");
