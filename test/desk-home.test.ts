import assert from "node:assert/strict";
import test from "node:test";
import { booksFor } from "../server/pages";
import { buildHome } from "../server/home";
import { filerInput, sectorNames as sectorNameMap } from "../server/rotation";
import { sectors } from "../server/sectors";
import { assembleDeskHome } from "../shared/deskHome";
import type { ConstituentRow } from "../shared/rotation";

test("My Desk home uses the followed funds, including ones that are not starters", () => {
  const prepared = booksFor(undefined, "data", {});
  const period = "2026-09-30";
  const ids = prepared.map((x) => x.s.id);
  assert.ok(ids.some((id) => id.startsWith("cik-")), "stored filings include a loaded fund");
  const ctx = sectors("data");
  const names = Object.fromEntries(prepared.map((x) => [x.s.id, x.s.name]));
  const sectorNames = sectorNameMap(ctx);
  const pack = (p: string) => prepared.map((x) => filerInput(x, p, ctx));
  const current = pack(period);
  const previous = pack("2026-06-30");
  const march = pack("2026-03-31");
  const constituents = current.flatMap((f) => Object.values(f.rows || {}).map((rows: ConstituentRow[]) => ({ investorId: f.investorId, rows })));
  const strip = current.map(({ rows: _rows, ...input }) => input);
  const home = buildHome(period, "desk", ids);
  const built = assembleDeskHome({
    period,
    ids,
    names,
    sectorNames,
    current: strip,
    previous: previous.map(({ rows: _rows, ...input }) => input),
    books: [
      { period, inputs: strip },
      { period: "2026-06-30", inputs: previous.map(({ rows: _rows, ...input }) => input) },
      { period: "2026-03-31", inputs: march.map(({ rows: _rows, ...input }) => input) },
    ],
    constituents,
    notes: home.notes,
  });
  assert.equal(built.fundCount, home.fundCount);
  assert.equal(built.sentence, home.sentence);
  const sector = (cards: { id: string; value: number }[]) => cards.find((c) => c.id === "sector");
  const bought = (cards: { id: string; value: number; sentence: string }[]) => cards.find((c) => c.id === "bought");
  assert.ok(Math.abs((sector(built.cards)?.value || 0) - (sector(home.cards)?.value || 0)) < 1);
  assert.equal(bought(built.cards)?.sentence, bought(home.cards)?.sentence);
  assert.ok(Math.abs(built.desk.totals.net - home.desk.totals.net) < 1);
  assert.equal(built.desk.active?.id, home.desk.active?.id);
  assert.ok(built.fundCount > 12);
});
