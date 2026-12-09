import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { deadline, shouldRefresh, windowPeriod } from "../shared/filingCalendar";
import { nextRun } from "../shared/schedule";

test("Q3 2026 deadline is the Monday after the Saturday due date", () => {
  assert.equal(deadline("2026-09-30"), "2026-11-16");
  assert.equal(deadline("2026-06-30"), "2026-08-14");
  assert.equal(deadline("2026-03-31"), "2026-05-15");
  // Feb 14 2027 is a Sunday and Feb 15 is Washington's Birthday, so the due date moves to Tuesday.
  assert.equal(deadline("2026-12-31"), "2027-02-16");
});

test("stored Q3 2026 filings are on or before that deadline", () => {
  const due = deadline("2026-09-30");
  let onDeadline = 0;
  let checked = 0;
  for (const name of fs.readdirSync("data")) {
    if (!name.endsWith(".json")) continue;
    const set = JSON.parse(fs.readFileSync(`data/${name}`, "utf8")) as { docs?: { period?: string; filed?: string; amendmentType?: string; error?: string }[] };
    if (!set.docs) continue;
    for (const doc of set.docs) {
      if (doc.amendmentType || doc.error || doc.period !== "2026-09-30" || !doc.filed) continue;
      checked += 1;
      assert.ok(doc.filed <= due, `${name} filed ${doc.filed} after ${due}`);
      if (doc.filed === due) onDeadline += 1;
    }
  }
  assert.ok(checked >= 53, `expected a Q3 filing for every registry fund, saw ${checked}`);
  assert.ok(onDeadline >= 1, "Ackman's Q3 filing is dated the deadline");
});

test("the refresh gate idles except on the window and on Mondays", () => {
  const tuesdayInWindow = new Date("2026-11-10T16:00:00Z");
  assert.equal(windowPeriod("2026-11-10"), "2026-09-30");
  assert.equal(shouldRefresh(tuesdayInWindow, { missing: true }), "run");
  assert.equal(shouldRefresh(tuesdayInWindow, { missing: false }), "idle");
  assert.equal(shouldRefresh(new Date("2026-11-16T16:00:00Z"), { missing: false }), "run");
  const wednesday = new Date("2026-12-09T16:00:00Z");
  assert.equal(windowPeriod("2026-12-09"), undefined);
  assert.equal(shouldRefresh(wednesday, { missing: true }), "idle");
  assert.equal(shouldRefresh(wednesday, { missing: false, manual: true }), "run");
  assert.equal(shouldRefresh(new Date("2026-12-14T16:00:00Z"), { missing: false }), "run");
});

test("the next scheduled instant stays Monday when every fund is already in", () => {
  assert.equal(nextRun(new Date("2026-12-07T15:00:00Z")).toISOString(), "2026-12-07T16:00:00.000Z");
  assert.equal(nextRun(new Date("2026-12-09T16:00:00Z")).toISOString(), "2026-12-14T16:00:00.000Z");
  assert.equal(nextRun(new Date("2026-11-10T15:00:00Z"), true).toISOString(), "2026-11-10T16:00:00.000Z");
});
