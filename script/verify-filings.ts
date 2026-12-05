// Schema rejection, raw-file hash mismatch, and the amendment rule. Offline fixtures only.
// Usage: npx tsx script/verify-filings.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { parseFiling13F } from "../shared/filingSchema";
import type { FilingDoc, FilingSet, Holding } from "../shared/schema";

const good = {
  cik: "0001040273",
  accession: "0001040273-26-000002",
  formType: "13F-HR",
  periodOfReport: "2026-09-30",
  filedAt: "2026-11-14",
  rows: [{ nameOfIssuer: "Example Inc", titleOfClass: "COM", cusip: "123456789", value: 10, shares: 2, shareType: "SH" }],
};
assert.equal(parseFiling13F(good).ok, true);
assert.equal(parseFiling13F({ ...good, cik: "1040273" }).ok, false, "cik must be 10 digits");
assert.equal(parseFiling13F({ ...good, accession: "nope" }).ok, false);
assert.equal(parseFiling13F({ ...good, rows: [{ ...good.rows[0], cusip: "short" }] }).ok, false);
assert.equal(parseFiling13F({ ...good, rows: [{ ...good.rows[0], value: -1 }] }).ok, false);
assert.equal(parseFiling13F({ ...good, rows: [{ ...good.rows[0], nameOfIssuer: "" }] }).ok, false);
assert.equal(parseFiling13F({ ...good, periodOfReport: "2026-09-29" }).ok, false, "only quarter-end dates");
const edge = parseFiling13F({ ...good, formType: "13F-HR/A", rows: [{ ...good.rows[0], shareType: "PRN", putCall: "Call", shares: 0, value: 0 }] });
assert.equal(edge.ok, true);

function sha256(buf: Buffer) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}
export function checkManifest(dir: string): { ok: true } | { ok: false; file: string; expected: string; actual: string } {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8")) as { files: { name: string; sha256: string }[] };
  for (const f of manifest.files) {
    const actual = sha256(fs.readFileSync(path.join(dir, f.name)));
    if (actual !== f.sha256) return { ok: false, file: f.name, expected: f.sha256, actual };
  }
  return { ok: true };
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fw-raw-"));
const body = Buffer.from("<primary>fixture</primary>");
fs.writeFileSync(path.join(tmp, "primary_doc.xml"), body);
fs.writeFileSync(path.join(tmp, "manifest.json"), JSON.stringify({
  accession: "0001040273-26-000002", cik: "0001040273", formType: "13F-HR", periodOfReport: "2026-09-30",
  filedAt: "2026-11-14", url: "https://www.sec.gov/Archives/edgar/data/1040273/000104027326000002/0001040273-26-000002-index.html",
  fetchedAt: "2026-11-24T00:00:00Z", files: [{ name: "primary_doc.xml", bytes: body.length, sha256: sha256(body) }],
}));
assert.equal(checkManifest(tmp).ok, true);
fs.writeFileSync(path.join(tmp, "primary_doc.xml"), Buffer.from("<primary>edited</primary>"));
const mismatch = checkManifest(tmp);
assert.equal(mismatch.ok, false);
if (!mismatch.ok) {
  assert.equal(mismatch.file, "primary_doc.xml");
  assert.notEqual(mismatch.expected, mismatch.actual);
}

const hold = (cusip: string, shares: number, value: number): Holding => ({ name: "CO", class: "COM", cusip, shares, value, option: "", unit: "SH" });
const doc = (period: string, filed: string, rows: Holding[], amendmentType = ""): FilingDoc => ({
  accession: `0000000001-26-00000${period.slice(5, 7)}`, period, filed, url: `https://www.sec.gov/${period}`,
  amendmentType, reportedCount: rows.length, parsedCount: rows.length, rows, optionRows: [], valueScale: 1,
});
const set: FilingSet = {
  id: "amend", cik: "0000000001", name: "Amend Fixture", observed_at: "2026-11-20T00:00:00Z",
  docs: [
    doc("2026-06-30", "2026-08-14", [hold("AAA000001", 10, 1000)]),
    doc("2026-09-30", "2026-11-14", [hold("AAA000001", 10, 1000), hold("BBB000001", 5, 500)]),
    doc("2026-09-30", "2026-11-20", [hold("CCC000001", 7, 700)], "RESTATEMENT"),
  ],
};
const { prepareBooks } = await import("../server/research");
const prepared = prepareBooks([set])[0]!;
const q3 = prepared.books!.find((b) => b.period === "2026-09-30")!;
assert.equal(q3.holdings.has("AAA000001"), false, "a restatement replaces the original rows");
assert.equal(q3.holdings.get("CCC000001")?.shares, 7);
assert.ok(q3.docs.some((d) => d.amendmentType === "RESTATEMENT"));

const added: FilingSet = {
  ...set,
  docs: [
    doc("2026-06-30", "2026-08-14", [hold("AAA000001", 10, 1000)]),
    doc("2026-09-30", "2026-11-14", [hold("AAA000001", 10, 1000)]),
    doc("2026-09-30", "2026-11-18", [hold("DDD000001", 3, 300)], "NEW HOLDINGS"),
  ],
};
const q3b = prepareBooks([added])[0]!.books!.find((b) => b.period === "2026-09-30")!;
assert.equal(q3b.holdings.get("AAA000001")?.shares, 10);
assert.equal(q3b.holdings.get("DDD000001")?.shares, 3, "new holdings are added to the original");

fs.rmSync(tmp, { recursive: true, force: true });
console.log("verify-filings: PASS (schema rejects bad rows, hash mismatch names both digests, restatement replaces, new holdings add)");
