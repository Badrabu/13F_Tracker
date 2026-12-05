// Home card rules. The fixture is labelled and is not shipped in the app.
import assert from "node:assert/strict";
import { homeCards, homeSentence, homeTitle } from "../shared/home";

const input = {
  period: "2026-09-30",
  previousPeriod: "2026-06-30",
  fundCount: 12,
  sectors: [
    { id: "tech", name: "Technology", flow: 2_000_000_000, funds: 8 },
    { id: "health", name: "Health", flow: -100, funds: 2 },
  ],
  names: [
    { cusip: "67066G104", company: "NVIDIA", ticker: "NVDA", flow: 500, added: 4, opened: 1, cut: 0, exited: 0 },
    { cusip: "594918104", company: "Microsoft", flow: -200, added: 0, opened: 0, cut: 3, exited: 1 },
  ],
  funds: [
    { id: "griffin", name: "Citadel", turnover: 0.8, traded: 9_000, positions: 4000 },
    { id: "loeb", name: "Third Point", turnover: 0.2, traded: 100, positions: 40 },
  ],
};
assert.equal(homeTitle(input.period), "Q3 2026 at a glance");
assert.equal(homeSentence(input), "What 12 funds changed between June 30 and September 30, from their SEC 13F filings.");
const cards = homeCards(input);
assert.ok(cards.length >= 3 && cards.length <= 5);
assert.equal(cards[0]!.id, "sector");
assert.equal(cards[0]!.value, 2_000_000_000);
assert.match(cards.find((c) => c.id === "bought")!.sentence, /NVIDIA \(NVDA\)/);
assert.match(cards.find((c) => c.id === "fund")!.note || "", /Third Point/);

const { buildHome } = await import("../server/home.ts");
const { rotation } = await import("../server/rotation.ts");
const { floorInvestors } = await import("../shared/follows.ts");
const built = buildHome("2026-09-30", "floor");
const ids = floorInvestors().filter((i) => i.category === "13F").map((i) => i.id);
const rot = rotation(undefined, "data", { period: built.period, scope: "floor", ids });
const sector = built.cards.find((c) => c.id === "sector");
assert.ok(sector && rot.sectors.some((s) => s.flow === sector.value), "home sector card uses the sector map flow");
assert.equal(built.cards.length >= 3 && built.cards.length <= 5, true);
console.log("verify-home: PASS");
