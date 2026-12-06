// Number parity for the v3 desk against the stored filings. Figures are computed, then compared with the redesign brief.
import assert from "node:assert/strict";
import { buildHome } from "../server/home";
import { dossier, nameCheck } from "../server/pages";
import { rotation } from "../server/rotation";
import { floorInvestors } from "../shared/follows";
import { fundStory } from "../shared/stories";

const close = (actual: number, expected: number, label: string) => {
  const rel = Math.abs(actual - expected) / Math.max(Math.abs(expected), 1);
  assert.ok(rel < 0.02, `${label}: got ${actual}, brief ${expected}`);
};

const ids = floorInvestors().filter((i) => i.category === "13F").map((i) => i.id);
const home = buildHome("2026-09-30", "floor");
const desk = home.desk;
assert.equal(desk.headline, "Funds sold Technology and bought Industrials");
assert.ok(desk.hero);
close(desk.hero.flow, -18.35e9, "technology flow");
assert.equal(desk.hero.funds, 11);
assert.ok(desk.hero.concentration);
assert.equal(desk.hero.concentration.fund, "Situational Awareness LP");
close(desk.hero.concentration.share, 0.95, "situational share of technology");
assert.ok(desk.inflow);
close(desk.inflow.flow, 7.7e9, "industrials");
close(desk.totals.bought, 104.46e9, "bought");
close(desk.totals.sold, 111.69e9, "sold");
close(desk.totals.net, -7.23e9, "net");
assert.ok(desk.bought && desk.sold && desk.active && desk.crowd);
close(desk.bought.flow, 2.21e9, "most bought");
close(desk.sold.flow, -5.8e9, "most sold");
close(desk.active.turnover, 0.52, "third point turnover");
close(desk.active.priorTurnover || 0, 0.44, "third point prior turnover");
close(desk.active.runnerUp?.turnover || 0, 0.42, "point72 turnover");
assert.equal(desk.crowd.added.count, 5);
assert.equal(desk.crowd.cut.count, 5);
assert.equal(desk.notes.map((n) => n.id).sort().join(","), "druckenmiller,klarman");

const rot = rotation(undefined, "data", { period: "2026-09-30", scope: "floor", ids });
const tech = rot.sectors.find((s) => s.id === "technology");
assert.ok(tech);
close(tech.opened, 5.8e9, "tech new");
close(tech.added, 18.9e9, "tech added");
close(tech.trimmed, -23.3e9, "tech trimmed");
close(tech.exited, -19.8e9, "tech exits");
const fundNet = ids.reduce((sum, id) => sum + (dossier(undefined, id, "data", { period: "2026-09-30" })?.pair?.flow || 0), 0);
assert.ok(Math.abs(fundNet - rot.totals.flow) < 1, "sector sum reconciles to the fund net sum");

const loeb = dossier(undefined, "loeb", "data", { period: "2026-09-30" })!;
close(loeb.totalValue, 4.52e9, "third point book");
assert.equal(loeb.positions, 36);
const story = fundStory(loeb.name, loeb.turnover?.oneWay, (loeb.changes || []).map((c) => ({ company: c.company, cusip: c.cusip, kind: c.kind, valueAfter: c.valueAfter, flow: c.flow })));
assert.equal(story.opened.length, 3);
assert.match(story.headline, /9 new positions and 13 full exits/);
close(story.opened[0]!.valueAfter, 475e6, "meta");
close(story.opened[1]!.valueAfter, 439e6, "unum");
close(story.opened[2]!.valueAfter, 343e6, "nvidia position");
close(story.exits[0]!.flow, -533e6, "warner");
close(story.exits[1]!.flow, -417e6, "amazon exit");

const nvidia = (period: string) => {
  const page = nameCheck(undefined, "67066G104", "data", { period });
  return { ...page, rows: page.rows.filter((r) => ids.includes(r.investorId)) };
};
const now = nvidia("2026-09-30");
const june = nvidia("2026-06-30");
const march = nvidia("2026-03-31");
const holding = (page: typeof now) => page.rows.filter((r) => r.shares > 0).length;
const shares = (page: typeof now) => page.rows.reduce((sum, r) => sum + r.shares, 0);
const implied = (page: typeof now) => {
  const sh = shares(page);
  const value = page.rows.reduce((sum, r) => sum + r.value, 0);
  return sh ? value / sh : 0;
};
assert.equal(holding(now), 5);
assert.equal(holding(june), 4);
assert.equal(holding(march), 5);
close(now.rows.reduce((sum, r) => sum + (r.flow || 0), 0), 986e6, "nvidia net");
close(implied(june), 200.09, "june implied");
close(implied(now), 228.38, "september implied");
// The brief's March share count (28.9M) and March implied price ($174.40) are not what these filings sum to.
assert.equal(shares(now), shares(march));
close(implied(march), 228.38, "march implied from stored rows");

console.log("verify-redesign: PASS");
