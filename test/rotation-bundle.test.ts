import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { aggregateRotation, historyColumn, type FilerInput } from "../shared/rotation";
import { floorInvestors } from "../shared/follows";
import { buildRotation } from "../worker/rotationRoute";

const periods = ["2026-09-30", "2026-06-30", "2026-03-31", "2025-12-31"];
const sector = { flow: 1, buys: 1, sells: 0, valueBefore: 2, valueAfter: 3, valueChange: 1, positions: 1, opened: 0, exited: 0, added: 1, trimmed: 0 };

test("a 60-fund desk reads at most one bundle per quarter", async () => {
  const ids = Array.from({ length: 60 }, (_, i) => `fund-${i}`);
  const built = { periods, sectorNames: { technology: "Technology" } };
  const input = (period: string): FilerInput[] => ids.map((id) => ({
    investorId: id,
    summary: { period, previousPeriod: "2026-06-30", filed: "2026-11-14", url: "https://www.sec.gov/", flow: 1, valueBefore: 2, valueAfter: 3, classifiedAfter: 3, classifiedBefore: 2, sectors: { technology: sector } },
  }));
  const run = async (sectorId?: string) => {
    let reads = 0;
    const page = await buildRotation(ids, built, periods[0]!, "desk", sectorId, async (file) => {
      reads++;
      if (file.startsWith("/cf/rotation-inputs-")) return input(file.slice("/cf/rotation-inputs-".length, -".json".length));
      if (file.startsWith("/cf/rotation-sector-")) return ids.map((id) => ({ investorId: id, rows: [] }));
      return null;
    });
    return { reads, page };
  };
  const plain = await run();
  const drilled = await run("technology");
  assert.ok(plain.reads <= 5, `reads ${plain.reads}`);
  assert.ok(drilled.reads <= 6, `reads ${drilled.reads}`);
  assert.equal(plain.page.filers.length, 60);
});

test("bundled rotation matches the per-fund files for the starter funds", async () => {
  const cf = "dist/public/cf";
  assert.ok(fs.existsSync(path.join(cf, "meta.json")), "run npm run build before this test");
  const meta = JSON.parse(fs.readFileSync(path.join(cf, "meta.json"), "utf8")) as { periods: string[]; sectorNames: Record<string, string>; defaultPeriod: string };
  const ids = floorInvestors().filter((i) => i.category === "13F").map((i) => i.id);
  const period = meta.defaultPeriod;
  const read = (file: string) => {
    const p = path.join(cf, file.replace(/^\/cf\//, ""));
    return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : null;
  };
  const page = await buildRotation(ids, meta, period, "floor", undefined, async (file) => read(file));
  const perFund = (p: string) => ids.map((id) => JSON.parse(fs.readFileSync(path.join(cf, "rotation", id, `${p}.json`), "utf8")) as FilerInput);
  const old = aggregateRotation("floor", period, meta.periods, perFund(period), meta.sectorNames);
  const history = meta.periods.map((p) => historyColumn(p, perFund(p))).filter((h) => !!h);
  assert.deepEqual(page.sectors, old.sectors);
  assert.deepEqual(page.totals, old.totals);
  assert.deepEqual(page.history, history);
});
