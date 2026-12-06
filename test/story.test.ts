import assert from "node:assert/strict";
import test from "node:test";
import { aggregateRotation } from "../shared/rotation";
import { stockStory } from "../shared/stories";

test("fund-level sector flows are on the first rotation payload", () => {
  const sector = { flow: -17_360_000_000, buys: 0, sells: 17_360_000_000, valueBefore: 18_000_000_000, valueAfter: 441_000_000, valueChange: -17_360_000_000, positions: 4, opened: 0, exited: 0, added: 0, trimmed: -17_360_000_000 };
  const out = aggregateRotation("floor", "2026-09-30", ["2026-09-30"], [{
    investorId: "lilu",
    summary: {
      period: "2026-09-30", previousPeriod: "2026-06-30", filed: "2026-11-14", url: "https://www.sec.gov",
      flow: sector.flow, valueBefore: sector.valueBefore, valueAfter: sector.valueAfter,
      classifiedAfter: sector.valueAfter, classifiedBefore: sector.valueBefore,
      sectors: { technology: sector },
    },
  }], { technology: "Technology" });
  const funds = out.sectorFunds?.technology || [];
  assert.equal(funds.length, 1);
  assert.equal(funds[0]?.investorId, "lilu");
  assert.ok(Math.abs(funds[0]?.flow || 0) >= 100_000_000);
  assert.equal(out.sectors.find((s) => s.id === "technology")?.fundsSelling, 1);
});

test("a stock story counts holders the same way as the holder KPI", () => {
  const text = stockStory("NVIDIA CORP", 12, [
    { fund: "A", flow: 100, shares: 10, previousShares: 1 },
    { fund: "B", flow: -50, shares: 4, previousShares: 8 },
    { fund: "C", flow: -10, shares: 0, previousShares: 3 },
  ]);
  assert.match(text, /^2 of 12 funds hold NVIDIA CORP/);
});
