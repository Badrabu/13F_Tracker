import assert from "node:assert/strict";
import test from "node:test";
import { loadResearch } from "../server/research";
import { nameCheck } from "../server/pages";
import { floorInvestors } from "../shared/follows";
import { stockStats } from "../shared/stockStats";

const NVIDIA = "67066G104";
const ids = floorInvestors().filter((i) => i.category === "13F").map((i) => i.id);

test("nvidia counts use unfiltered moves and holders with shares", () => {
  const research = loadResearch(undefined, "data", { period: "2026-09-30", active: ids });
  const moves = research.moves.filter((m) => m.cusip === NVIDIA && ids.includes(m.investorId));
  const holders = new Map<string, number>();
  const hold = (period: string) => nameCheck(undefined, NVIDIA, "data", { period }).rows.filter((r) => ids.includes(r.investorId) && r.shares > 0).length;
  holders.set(NVIDIA, hold("2026-09-30"));
  const [row] = stockStats(moves, holders, ids.length);
  assert.ok(row);
  assert.equal(row.holders, 5);
  assert.equal(row.inScope, 12);
  assert.equal(row.bought, 4);
  assert.equal(row.sold, 1);
  assert.ok(Math.abs(row.flow - 986.2e6) < 0.1e6, `flow ${row.flow}`);
  // The brief said 6 holders on Mar 31. The stored filings have 5 funds with shares > 0. The test keeps the filings.
  assert.equal(hold("2026-03-31"), 5);
  assert.equal(hold("2026-06-30"), 4);
  assert.equal(hold("2026-09-30"), 5);
});
