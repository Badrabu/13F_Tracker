// Stored filing schema, and a bad fixture that must be rejected without rewriting a last-good file.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { validateStoredFilingSet } from "../shared/filingSchema";
import { assertUnchangedHash, starterFiles } from "./refresh-cli";

for (const file of starterFiles("data")) {
  const value = JSON.parse(fs.readFileSync(path.join("data", file), "utf8"));
  const result = validateStoredFilingSet(value);
  assert.equal(result.ok, true, `${file} ${result.ok ? "" : result.reason}`);
}
const bad = JSON.parse(fs.readFileSync(path.join("data", starterFiles("data")[0]!), "utf8"));
bad.docs[0].rows[0].cusip = "short";
const rejected = validateStoredFilingSet(bad);
assert.equal(rejected.ok, false);
if (!rejected.ok) assert.match(rejected.reason, /cusip/);
assert.throws(() => assertUnchangedHash("abc", "def"), /hash mismatch/);
try { assertUnchangedHash("abc", "def"); } catch (e) { assert.equal((e as { code?: number }).code, 2); }
assert.doesNotThrow(() => assertUnchangedHash(undefined, "def"));
assert.doesNotThrow(() => assertUnchangedHash("abc", "abc"));
console.log(`verify-stored-data: PASS (${starterFiles("data").length} stored files, bad fixture rejected, hash mismatch is exit 2)`);
