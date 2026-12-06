// Tracked funds stay out of the top-level filing folder, and a built site publishes the list.
// Usage: npx tsx script/verify-tracked.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { validateStoredFilingSet } from "../shared/filingSchema";
import { readStatus, readTracked } from "../server/tracked";
import { starterFiles } from "./refresh-cli";

const tracked = readTracked();
const status = new Map(readStatus().filers.map((s) => [s.cik, s]));
for (const t of tracked.filers) {
  const file = path.join("data", `${t.id}.json`);
  if (fs.existsSync(file)) {
    const set = JSON.parse(fs.readFileSync(file, "utf8"));
    const valid = validateStoredFilingSet(set);
    assert.equal(valid.ok, true, `${t.id} ${valid.ok ? "" : valid.reason}`);
    assert.equal(status.get(t.cik)?.state || "ready", "ready", t.id);
  } else {
    const s = status.get(t.cik);
    assert.ok(s && (s.state === "failed" || s.state === "insufficient"), `${t.id} is not ready and has no failed status`);
  }
}
if (fs.existsSync("dist/public/cf")) {
  assert.ok(fs.existsSync("dist/public/cf/tracked.json"), "dist/public/cf/tracked.json");
}
for (const file of starterFiles()) {
  const set = JSON.parse(fs.readFileSync(path.join("data", file), "utf8"));
  const valid = validateStoredFilingSet(set);
  assert.equal(valid.ok, true, `${file} ${valid.ok ? "" : valid.reason}`);
}
console.log("verify-tracked: PASS");
