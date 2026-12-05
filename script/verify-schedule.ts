import assert from "node:assert/strict";
import fs from "node:fs";
import { cronsMatch, nextRun, SCHEDULE_CRONS } from "../shared/schedule";

const yml = fs.readFileSync(".github/workflows/refresh.yml", "utf8");
assert.equal(cronsMatch(yml), true, SCHEDULE_CRONS.join(" "));
const next = nextRun(new Date("2026-12-07T15:00:00Z"));
assert.equal(next.toISOString(), "2026-12-07T16:00:00.000Z");
const after = nextRun(new Date("2026-12-07T16:00:00.001Z"));
assert.ok(after.getTime() > Date.parse("2026-12-07T16:00:00.001Z"));
console.log("verify-schedule: PASS");
