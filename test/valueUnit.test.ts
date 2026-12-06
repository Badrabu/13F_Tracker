import assert from "node:assert/strict";
import test from "node:test";
import { decideUnit, peerUnit, selfUnit } from "../shared/valueUnit";

const row = (cusip: string, value: number, shares = 100) => ({ cusip, value, shares });
const dollars = ["111111111", "222222222", "333333333", "444444444", "555555555"].map((c, i) => row(c, 5000 + i * 1000));

test("selfUnit reads dollars, thousands, and the gap between them", () => {
  assert.equal(selfUnit(dollars), "dollars");
  assert.equal(selfUnit(dollars.map((r) => ({ ...r, value: r.value / 1000 }))), "thousands");
  assert.equal(selfUnit(dollars.map((r) => ({ ...r, value: 150 }))), "unverified");
  assert.equal(selfUnit(dollars.slice(0, 4)), "unverified");
});

test("peerUnit needs 10 shared CUSIPs and decideUnit rejects a disagreement", () => {
  const peers = new Map(dollars.map((r) => [r.cusip, r.value / r.shares]));
  const extra = Array.from({ length: 5 }, (_, i) => row(`66666666${i}`, 8000));
  for (const r of extra) peers.set(r.cusip, 80);
  const ten = [...dollars, ...extra];
  assert.equal(peerUnit(ten, peers).unit, "dollars");
  const thousands = new Map([...peers].map(([c, p]) => [c, p * 1000]));
  assert.equal(peerUnit(ten, thousands).unit, "thousands");
  assert.equal(peerUnit(ten.slice(0, 9), peers).unit, "unverified");
  assert.equal(decideUnit("dollars", "thousands"), "unverified");
  assert.equal(decideUnit("dollars", "unverified"), "dollars");
});
