import assert from "node:assert/strict";
import test from "node:test";
import { decideUnit, filerUnit, peerUnit, peerUnitLoose, selfUnit } from "../shared/valueUnit";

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

test("filerUnit pools a short book and rejects a quarter that disagrees", () => {
  const four = [150, 300, 600, 900].map((value, i) => row(`P${i}0000001`, value, 1));
  const peers = new Map(four.slice(0, 3).map((r) => [r.cusip, r.value / r.shares]));
  const dollars = filerUnit([{ accession: "a", rows: four }, { accession: "b", rows: four }], peers);
  assert.equal(dollars.unit, "dollars");
  assert.equal(peerUnitLoose(four.slice(0, 3), peers).shared, 3);
  const thouRows = four.map((r) => ({ ...r, value: r.value / 1000 }));
  const thouPeers = new Map([...peers].map(([c, p]) => [c, p]));
  assert.equal(filerUnit([{ accession: "a", rows: thouRows }], thouPeers).unit, "thousands");
  const mixed = filerUnit([{ accession: "a", rows: four }, { accession: "b", rows: thouRows }], peers);
  assert.equal(mixed.unit, "unverified");
  assert.match(mixed.reason, /disagree|inconclusive/);
  assert.equal(filerUnit([{ accession: "a", rows: four.slice(0, 2) }], new Map()).unit, "unverified");
});
