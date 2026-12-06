import assert from "node:assert/strict";
import test from "node:test";
import { parseCik } from "../shared/filerResolve";

const ok = [
  "1541617",
  "0001541617",
  "CIK0001541617",
  "CIK 1541617",
  "CIK: 1541617",
  "cik=1541617",
  "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=0001541617&type=13F",
  "https://www.sec.gov/Archives/edgar/data/1541617/000154161726000001/file.xml",
];
for (const input of ok) {
  test(`parseCik ${input}`, () => assert.equal(parseCik(input), "0001541617"));
}
for (const input of ["abc", "0", "12345678901"]) {
  test(`parseCik rejects ${input}`, () => assert.equal(parseCik(input), null));
}
