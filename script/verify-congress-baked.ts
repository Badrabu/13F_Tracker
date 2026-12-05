// Congress reports stored under data/ are readable when runtime has none.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const runtime = fs.mkdtempSync(path.join(os.tmpdir(), "fw-cong-"));
const data = fs.mkdtempSync(path.join(os.tmpdir(), "fw-cong-data-"));
process.env.FILING_WATCH_RUNTIME = runtime;
fs.writeFileSync(path.join(data, "congress.json"), JSON.stringify({
  checkedAt: "2026-12-01T00:00:00Z", parserVersion: 2, trades: [],
  reports: [{ investorId: "khanna", reportId: "1", filed: "2026-11-01", url: "https://disclosures-clerk.house.gov/example.pdf", status: "Needs review", rows: 0, reason: "Scanned PDF" }],
}));
const { loadResearch } = await import("../server/research.ts");
const empty = loadResearch(undefined, data);
assert.equal(empty.congress?.reports.length, 1);
assert.equal(empty.congress?.reports[0]?.status, "Needs review");
console.log("verify-congress-baked: PASS");
