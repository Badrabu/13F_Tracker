import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";

function files(dir: string, out: string[] = []): string[] {
  for (const name of fs.readdirSync(dir)) {
    if (name === "node_modules" || name === "dist") continue;
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) files(p, out);
    else if (/\.(ts|tsx|js|mjs)$/.test(name)) out.push(p);
  }
  return out;
}

test("no fetch uses redirect error", () => {
  const hits: string[] = [];
  for (const dir of ["server", "worker", "shared", "script"]) {
    for (const file of files(dir)) {
      const text = fs.readFileSync(file, "utf8");
      if (/redirect:\s*"error"/.test(text)) hits.push(file);
    }
  }
  assert.deepEqual(hits, []);
});
