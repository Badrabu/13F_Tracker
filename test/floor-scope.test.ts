import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { floorInvestors } from "../shared/follows";

test("the floor rotation and the home page stay on the starter funds", () => {
  const cf = "dist/public/cf";
  const floor = path.join(cf, "rotation-floor-2026-09-30.json");
  const home = path.join(cf, "home-default.json");
  assert.ok(fs.existsSync(floor) && fs.existsSync(home), "run npm run build before this test");
  const starter = new Set(floorInvestors().filter((i) => i.category === "13F").map((i) => i.id));
  const page = JSON.parse(fs.readFileSync(floor, "utf8")) as { filers: { investorId: string }[] };
  assert.ok(page.filers.length > 0);
  for (const f of page.filers) assert.ok(starter.has(f.investorId), f.investorId);
  const built = JSON.parse(fs.readFileSync(home, "utf8")) as { fundCount: number; sentence: string };
  assert.equal(built.fundCount, starter.size);
  assert.equal(built.sentence, "What 12 funds changed between June 30 and September 30, from their SEC 13F filings.");
  assert.equal(JSON.stringify(built).includes("cik-"), false);
});
