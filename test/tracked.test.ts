import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { followKnown, followStatus } from "../shared/follows";
import { initialState } from "../shared/seed";
import { pendingFollows, requestsJson } from "../shared/pending";
import type { Investor } from "../shared/schema";
import { requestsFileSchema, type TrackedView } from "../shared/tracked";
import { loadSets } from "../server/research";
import { mergeTracked, parseCikList, writeIfChanged } from "../server/tracked";

test("requests file schema", () => {
  const ok = { ciks: ["0001541617", "0001777813"], requestedAt: "2026-12-06" };
  assert.equal(requestsFileSchema.safeParse(ok).success, true);
  assert.equal(requestsFileSchema.safeParse({ ...ok, note: "x" }).success, false);
  assert.equal(requestsFileSchema.safeParse({ ciks: ["00015416171"], requestedAt: "2026-12-06" }).success, false);
  assert.equal(requestsFileSchema.safeParse({ ciks: [], requestedAt: "2026-12-06" }).success, false);
});

test("parse CIK list", () => {
  assert.deepEqual(parseCikList("0001541617, CIK1777813 1135730"), ["0001541617", "0001777813", "0001135730"]);
  assert.throws(() => parseCikList("abc"), /not an SEC CIK/);
});

test("mergeTracked is stable and writeIfChanged skips identical bytes", () => {
  const a = mergeTracked(["0001541617", "0001777813"], "test");
  const b = mergeTracked(["0001777813", "0001541617"], "test");
  assert.deepEqual(a, b);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-tracked-"));
  const file = path.join(dir, "filers.json");
  assert.equal(writeIfChanged(file, a), true);
  assert.equal(writeIfChanged(file, b), false);
});

test("loadSets ignores tracked and requests folders", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-sets-"));
  fs.mkdirSync(path.join(dir, "tracked"), { recursive: true });
  fs.mkdirSync(path.join(dir, "requests"), { recursive: true });
  fs.writeFileSync(path.join(dir, "tracked", "filers.json"), "{\"schemaVersion\":1,\"filers\":[]}\n");
  fs.writeFileSync(path.join(dir, "tracked", "status.json"), "{\"schemaVersion\":1,\"filers\":[]}\n");
  fs.writeFileSync(path.join(dir, "requests", "x.json"), "{\"ciks\":[\"0001541617\"],\"requestedAt\":\"2026-12-06\"}\n");
  fs.writeFileSync(path.join(dir, "buffett.json"), JSON.stringify({ id: "buffett", cik: "1067983", name: "Berkshire", observed_at: "t", docs: [] }));
  const { sets } = loadSets(undefined, dir, {});
  assert.deepEqual(sets.map((s) => s.id), ["buffett"]);
});

test("followStatus never stays on Loading when nothing is loading", () => {
  const inv: Investor = {
    id: "cik-0001549575", name: "Dalal Street", firm: "Dalal Street, LLC", category: "13F",
    url: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=1549575&type=13F-HR",
    priority: false, paused: false, muted: false, removed: false,
  };
  const tracked = (state: TrackedView["state"]): TrackedView => ({ id: inv.id, cik: "0001549575", name: inv.name, state, reason: "" });
  assert.equal(followStatus(inv), "Queued");
  assert.notEqual(followStatus(inv), "Loading");
  assert.equal(followStatus(inv, { tracked: tracked("scheduled") }), "Scheduled");
  assert.equal(followStatus(inv, { tracked: tracked("failed") }), "Failed");
  assert.equal(followStatus(inv, { tracked: tracked("insufficient") }), "Failed");
  assert.equal(followStatus(inv, { coverage: { investorId: inv.id, status: "Compared", reason: "", filings: [] } }), "Following");
  assert.equal(followStatus(inv, { pending: true }), "Loading");
  assert.equal(followStatus({ ...inv, removed: true }), "Follow");
});

test("pending list copies only queued CIKs", () => {
  const inv = (id: string, cik: string): Investor => ({
    id, name: id, firm: id, category: "13F",
    url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cik}&type=13F-HR`,
    priority: false, paused: false, muted: false, removed: false,
  });
  const rows = pendingFollows(
    [inv("cik-0001541617", "1541617"), inv("cik-0001777813", "1777813"), inv("cik-0001135730", "1135730"), inv("buffett", "1067983")],
    [{ id: "cik-0001135730", cik: "0001135730", name: "Coatue", state: "scheduled", reason: "" }],
    new Set(["buffett"]),
  );
  assert.deepEqual(rows.map((r) => r.state), ["queued", "queued", "scheduled"]);
  const cikLine = rows.filter((r) => r.state === "queued").map((r) => r.cik).join(",");
  assert.equal(cikLine, "0001541617,0001777813");
  assert.deepEqual(requestsJson(rows, "2026-12-06"), { ciks: ["0001541617", "0001777813"], requestedAt: "2026-12-06" });
});

test("a loaded fund can be followed even though it is not a starter", () => {
  const tracked = { id: "cik-0001541617", cik: "0001541617", name: "Altimeter Capital Management, LP", state: "ready" as const, reason: "" };
  const added = followKnown(initialState, tracked.id, tracked);
  assert.equal(added.action, "added");
  assert.equal(added.state.investors.find((i) => i.id === tracked.id)?.name, tracked.name);
  assert.equal(followKnown(added.state, tracked.id, tracked).action, "already");
  assert.throws(() => followKnown(initialState, tracked.id), /Unknown filer/);
});
