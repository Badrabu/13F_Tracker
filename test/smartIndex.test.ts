import assert from "node:assert/strict";
import test from "node:test";
import { blend, comparePortfolio, type Book } from "../shared/smartIndex";
import { loadSets, prepareBooks, selectPeriod } from "../server/research";
import { compactHoldings } from "../server/holdings";

const a: Book = { id: "a", name: "A", total: 100, lines: [{ cusip: "AAA000001", name: "Alpha", value: 50 }, { cusip: "BBB000001", name: "Beta", value: 50 }] };
const b: Book = { id: "b", name: "B", total: 200, lines: [{ cusip: "AAA000001", name: "Alpha", value: 100 }, { cusip: "CCC000001", name: "Gamma", value: 100 }] };

test("equal weight and book size blend the same books differently", () => {
  const equal = Object.fromEntries(blend([a, b], "equal").map((row) => [row.cusip, row.weight]));
  const sized = Object.fromEntries(blend([a, b], "book").map((row) => [row.cusip, row.weight]));
  assert.equal(equal.AAA000001, 0.5);
  assert.equal(equal.BBB000001, 0.25);
  assert.equal(equal.CCC000001, 0.25);
  assert.equal(sized.AAA000001, 0.5);
  assert.ok(Math.abs(sized.BBB000001 - 50 / 300) < 1e-12);
  assert.ok(Math.abs(sized.CCC000001 - 100 / 300) < 1e-12);
});

test("a portfolio lines up with the fund that holds the same names", () => {
  const compared = comparePortfolio(
    [{ label: "Alpha", value: 60 }, { label: "Beta", value: 40 }, { label: "NOT A FUND", value: 10 }],
    [a, b],
    "equal",
  );
  assert.equal(compared.matched, 2);
  assert.deepEqual(compared.unmatched, ["NOT A FUND"]);
  assert.equal(compared.like[0]?.id, "a");
  assert.ok(compared.overlap > 0);
  assert.ok(compared.onlyYou.some((row) => row.label === "NOT A FUND"));
});

test("Duquesne's stored Q3 share book is the scaled dollar total", () => {
  const prepared = prepareBooks(loadSets().sets);
  const { periodsAvailable } = selectPeriod(prepared);
  const file = compactHoldings(prepared, "2026-09-30", periodsAvailable);
  const duq = file.funds.find((fund) => fund.id === "druckenmiller");
  const baupost = file.funds.find((fund) => fund.id === "klarman");
  assert.equal(duq?.total, 4_148_873_000);
  assert.equal(baupost?.total, 5_045_853_000);
  assert.equal(file.funds.length, 53);
});
