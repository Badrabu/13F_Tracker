import assert from "node:assert/strict";
import test from "node:test";
import { applyAnswers, chunk, cleanTicker, needsLookup, pickTicker } from "../shared/tickerMap";
import { searchIssuers } from "../shared/smartIndex";
import { tickerFor } from "../shared/tickers";

test("tickers are cleaned to what the app accepts", () => {
  assert.equal(cleanTicker("brk/a"), "BRK.A");
  assert.equal(cleanTicker(" msft "), "MSFT");
  for (const bad of ["", undefined, "1ABC", "TOOLONGTICKER1", "A B"]) assert.equal(cleanTicker(bad as string), null);
});

test("the best listing wins: common stock over ADR over ETF, equity only", () => {
  assert.equal(pickTicker({ data: [{ ticker: "SPY", securityType2: "ETP" }, { ticker: "AAPL", securityType2: "Common Stock" }] }), "AAPL");
  assert.equal(pickTicker({ data: [{ ticker: "TSM", securityType2: "ADR" }, { ticker: "TSMC", securityType2: "Common Stock" }] }), "TSMC");
  assert.equal(pickTicker({ data: [{ ticker: "XYZ", marketSector: "Corp" }] }), null);
  assert.equal(pickTicker({ warning: "No identifier found." }), null);
  assert.equal(pickTicker(undefined), null);
});

test("lookups skip recent answers, retry stale ones, and never record failures as 'no ticker'", () => {
  const today = "2026-12-09";
  const map = { A: { ticker: "AA", source: "OpenFIGI", checked: "2026-12-01" }, B: { ticker: "", source: "OpenFIGI", checked: "2026-06-01" } };
  assert.equal(needsLookup(map, "A", today), false);
  assert.equal(needsLookup(map, "B", today), true);
  assert.equal(needsLookup(map, "C", today), true);
  const out = applyAnswers(map, ["C", "D", "E"], [{ data: [{ ticker: "CCC", securityType2: "Common Stock" }] }, { warning: "No identifier found." }, { error: "boom" }], today);
  assert.equal(out.C!.ticker, "CCC");
  assert.equal(out.D!.ticker, ""); // asked, nothing found: remembered so we do not ask daily
  assert.equal(out.E, undefined); // failed: asked again next run
  assert.equal(tickerFor(out, "C"), "CCC");
  assert.equal(tickerFor(out, "D"), undefined);
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});

test("stock search ranks exact ticker, then ticker prefix, then name", () => {
  const issuers = { "1": "Apple Inc", "2": "Applied Materials Inc", "3": "Pineapple Energy", "4": "Alphabet Inc" };
  const tickers = { "1": "AAPL", "2": "AMAT", "4": "GOOGL" };
  assert.equal(searchIssuers(issuers, tickers, "aapl")[0]!.cusip, "1");
  assert.equal(searchIssuers(issuers, tickers, "aapl")[0]!.ticker, "AAPL");
  assert.deepEqual(searchIssuers(issuers, tickers, "appl").map((r) => r.cusip), ["1", "2", "3"]); // name prefix, name prefix, contains
  assert.deepEqual(searchIssuers(issuers, tickers, "a"), []); // too short
  assert.equal(searchIssuers(issuers, tickers, "googl")[0]!.name, "Alphabet Inc");
});
