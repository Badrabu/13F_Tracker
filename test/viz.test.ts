import assert from "node:assert/strict";
import test from "node:test";
import { pairLabel, quarterArrow, quarterLabel } from "../shared/charts";
import { niceStep, quantile, spread, symlog, ticksTo } from "../client/src/components/viz/scale";

test("quarterLabel never produces Q0 or undefined", () => {
  assert.equal(quarterLabel("2026-09-30"), "Q3 2026");
  assert.equal(quarterLabel("2026-03-31"), "Q1 2026");
  for (const bad of ["", undefined, null, "n/a", "0000-00-00"]) assert.equal(quarterLabel(bad as string), "");
});

test("quarterArrow shows one quarter when the other is missing", () => {
  assert.equal(quarterArrow("2026-06-30", "2026-09-30"), "Q2 2026 → Q3 2026");
  assert.equal(quarterArrow("", "2026-09-30"), "Q3 2026");
  assert.equal(quarterArrow(undefined, undefined), "");
  assert.equal(pairLabel("2026-09-30", ""), pairLabel("2026-09-30", undefined));
});

test("symlog keeps sign, is monotonic and compresses large values", () => {
  assert.equal(symlog(0, 1), 0);
  assert.equal(symlog(-5, 1), -symlog(5, 1));
  assert.ok(symlog(20, 0.5) < 20 * symlog(1, 0.5));
  assert.ok(symlog(2, 0.5) > symlog(1, 0.5));
});

test("spread separates labels, keeps order and stays in bounds", () => {
  const out = spread([100, 101, 102, 150, 400], 16, 0, 420);
  const order = [...out.keys()].sort((a, b) => out[a]! - out[b]!);
  assert.deepEqual(order, [0, 1, 2, 3, 4]);
  for (let i = 1; i < out.length; i++) assert.ok(out[i]! - out[i - 1]! >= 16 - 1e-9);
  assert.ok(Math.min(...out) >= 0 && Math.max(...out) <= 420);
  const crowded = spread([410, 411, 412], 16, 0, 420);
  assert.ok(Math.max(...crowded) <= 420 + 1e-9);
  assert.ok(crowded[1]! - crowded[0]! >= 16 - 1e-9);
});

test("tick helpers return round steps inside the range", () => {
  assert.equal(niceStep(40, 4), 10);
  assert.deepEqual(ticksTo(40, 4), [10, 20, 30, 40]);
  assert.equal(quantile([1, 2, 3, 4, 100], 0.5), 3);
});
