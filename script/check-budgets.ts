// After `npm run build`, the Home entry chunk and the home JSON stay inside the budgets.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const assets = path.resolve("dist/public/assets");
assert.ok(fs.existsSync(assets), "run npm run build before check-budgets");
const js = fs.readdirSync(assets).filter((n) => n.endsWith(".js") && n.startsWith("index"));
assert.ok(js.length >= 1, "missing the entry chunk");
const entry = js.map((n) => ({ n, gz: zlib.gzipSync(fs.readFileSync(path.join(assets, n))).length })).sort((a, b) => b.gz - a.gz)[0]!;
console.log(`home entry ${entry.n} gzip ${entry.gz} bytes`);
assert.ok(entry.gz <= 200 * 1024, `Home initial JS gzip ${entry.gz} exceeds 200 KB`);
const home = path.resolve("dist/public/cf/home-default.json");
if (fs.existsSync(home)) {
  const gz = zlib.gzipSync(fs.readFileSync(home)).length;
  console.log(`home json gzip ${gz} bytes`);
  assert.ok(gz <= 60 * 1024, `home JSON gzip ${gz} exceeds 60 KB`);
}
console.log("check-budgets: PASS");
