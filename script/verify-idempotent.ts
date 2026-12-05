// Two merges of the same documents keep observed_at and the bytes.
import assert from "node:assert/strict";
import { mergeObserved } from "../shared/refreshMerge";
import type { FilingSet } from "../shared/schema";

const set: FilingSet = {
  id: "fixture", cik: "1", name: "Fixture", observed_at: "2026-01-01T00:00:00Z",
  docs: [{
    accession: "0000000001-26-000001", period: "2026-09-30", filed: "2026-11-14", url: "https://www.sec.gov/fixture",
    amendmentType: "", reportedCount: 1, parsedCount: 1,
    rows: [
      { name: "B", class: "COM", cusip: "BBBBBBBBB", shares: 1, value: 2, option: "", unit: "SH" },
      { name: "A", class: "COM", cusip: "AAAAAAAAA", shares: 3, value: 4, option: "", unit: "SH" },
    ],
    optionRows: [],
  }],
};
const first = mergeObserved(null, set, "2026-12-01T00:00:00Z");
const second = mergeObserved(first, { ...set, observed_at: "2026-12-02T00:00:00Z", docs: [...set.docs] }, "2026-12-02T00:00:00Z");
assert.equal(JSON.stringify(first), JSON.stringify(second));
assert.equal(second.observed_at, "2026-12-01T00:00:00Z");
assert.equal(second.docs[0]!.rows[0]!.cusip, "AAAAAAAAA", "rows are stored CUSIP order");
const changed = mergeObserved(first, { ...set, docs: [{ ...set.docs[0]!, rows: [{ ...set.docs[0]!.rows[0]!, shares: 9 }] }] }, "2026-12-03T00:00:00Z");
assert.equal(changed.observed_at, "2026-12-03T00:00:00Z");
console.log("verify-idempotent: PASS");
