import assert from "node:assert/strict";
import test from "node:test";
import { resolveLocal } from "../shared/filerResolve";

const expectFirst: [string, string][] = [
  ["Altimeter", "0001541617"],
  ["altimiter", "0001541617"],
  ["Brad Gerstner", "0001541617"],
  ["Gerstner", "0001541617"],
  ["0001541617", "0001541617"],
  ["Coatue Management", "0001135730"],
  ["coatue", "0001135730"],
  ["Philippe Laffont", "0001135730"],
  ["Atreides", "0001777813"],
  ["Gavin Baker", "0001777813"],
];
for (const [q, cik] of expectFirst) {
  test(`resolve ${q}`, () => {
    const rows = resolveLocal(q);
    assert.equal(rows[0]?.cik, cik);
    assert.ok(!rows.some((r) => r.cik === "0001775157" || r.cik === "0001486114"));
  });
}
