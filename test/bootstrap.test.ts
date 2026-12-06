import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fetchStats, getPublic, setPublicFetcher, setRps } from "../server/ingest";
import { validateStoredFilingSet } from "../shared/filingSchema";
import { trackedId } from "../shared/ids";
import type { TrackedEntry } from "../shared/tracked";
import { bootstrapOne, refreshOne, writeTrackedState } from "../script/refresh-cli";
import { readStatus } from "../server/tracked";

const good = fs.readFileSync(new URL("./fixtures/two-quarter-13f.xml", import.meta.url), "utf8");
const digestOf = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const q2 = { acc: "0001541617-26-000001", period: "2026-06-30", filed: "2026-08-14" };
const q3 = { acc: "0001541617-26-000002", period: "2026-09-30", filed: "2026-11-14" };

function filingXml(entryTotal: number, valueTotal: number) {
  return good.replace("<tableEntryTotal>5</tableEntryTotal>", `<tableEntryTotal>${entryTotal}</tableEntryTotal>`).replace("<tableValueTotal>25000</tableValueTotal>", `<tableValueTotal>${valueTotal}</tableValueTotal>`);
}
function submissions(cik: string, quarters: { acc: string; period: string; filed: string }[]) {
  return Buffer.from(JSON.stringify({
    name: "Altimeter Capital Management, LP",
    filings: { recent: { accessionNumber: quarters.map((q) => q.acc), form: quarters.map(() => "13F-HR"), reportDate: quarters.map((q) => q.period), filingDate: quarters.map((q) => q.filed) }, files: [] },
  }));
}
function docUrl(cik: string, acc: string) {
  return `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${acc.replaceAll("-", "")}/${acc}.txt`;
}
const entry = (cik: string): TrackedEntry => ({ cik, id: trackedId(cik), name: `CIK ${cik}`, addedAt: "2026-12-06", source: "test" });
const opts = {
  dryRun: false, filers: "tracked", quarters: 3, congress: false, commentary: false,
  backfill: false, force: false, fromArchive: false, rederive: false,
  outSummary: "", rps: 8, archiveDir: "", addCiks: "", requestsDir: "data/requests", bootstrapQuarters: 4,
};

test("bootstrap writes a fund once, then refuses a changed filing", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fw-boot-"));
  const cwd = process.cwd();
  const bodies = new Map<string, Buffer>();
  let once429 = "";
  const stamps: number[] = [];
  setPublicFetcher(async (url) => {
    stamps.push(Date.now());
    const key = String(url);
    if (once429 && key === once429) {
      once429 = "";
      return new Response("slow", { status: 429 });
    }
    const body = bodies.get(key);
    if (!body) return new Response("missing " + key, { status: 404 });
    return new Response(body);
  });
  bodies.set("https://www.sec.gov/Archives/edgar/data/1/rate.txt", Buffer.from("ok"));
  const put = (cik: string, quarters: { acc: string; period: string; filed: string }[], xml: string) => {
    bodies.set(`https://data.sec.gov/submissions/CIK${cik}.json`, submissions(cik, quarters));
    for (const q of quarters) bodies.set(docUrl(cik, q.acc), Buffer.from(xml));
  };
  process.chdir(tmp);
  try {
    setRps(5);
    stamps.length = 0;
    for (let i = 0; i < 6; i++) await getPublic("https://www.sec.gov/Archives/edgar/data/1/rate.txt");
    assert.ok(stamps[5]! - stamps[0]! >= 1000, `six requests at 5/s took ${stamps[5]! - stamps[0]!}ms`);
    setRps(20);
    await getPublic("https://www.sec.gov/Archives/edgar/data/1/rate.txt");
    const start = Date.now();
    await getPublic("https://www.sec.gov/Archives/edgar/data/1/rate.txt");
    const gap = Date.now() - start;
    assert.ok(gap >= 120 && gap < 180, `clamped gap was ${gap}ms`);

    setRps(8);
    const cik = "0001541617";
    put(cik, [q2, q3], good);
    const now = "2026-12-06T00:00:00.000Z";
    const first = await bootstrapOne(entry(cik), opts, now);
    assert.equal(first.status, "Updated", first.message);
    const file = path.join("data", "cik-0001541617.json");
    const raw = fs.readFileSync(file);
    const set = JSON.parse(raw.toString());
    assert.equal(validateStoredFilingSet(set).ok, true);
    assert.equal(set.id, "cik-0001541617");
    assert.ok(set.docs.every((d: { rawSha256: string; valueScale: number }) => d.rawSha256 === digestOf(good) && d.valueScale === 1));
    const man = JSON.parse(fs.readFileSync(path.join("data", "manifests", "1541617", `${q3.acc}.json`), "utf8"));
    assert.equal(man.sha256, digestOf(good));
    writeTrackedState({ filers: [entry(cik)] });

    const before = new Map<string, Buffer>();
    const walk = (dir: string, into: Map<string, Buffer>) => {
      for (const name of fs.readdirSync(dir)) {
        const p = path.join(dir, name);
        if (fs.statSync(p).isDirectory()) walk(p, into);
        else into.set(p, fs.readFileSync(p));
      }
    };
    walk("data", before);
    fetchStats.requests = 0;
    const second = await refreshOne(file, opts, "2026-12-06T01:00:00.000Z");
    assert.equal(second.status, "Unchanged");
    assert.equal(fetchStats.requests, 1);
    assert.equal(fs.readFileSync(file).equals(raw), true);
    const after = new Map<string, Buffer>();
    walk("data", after);
    assert.deepEqual([...after.keys()].sort(), [...before.keys()].sort());
    for (const [p, bytes] of before) assert.equal(after.get(p)!.equals(bytes), true, p);

    put(cik, [q2, q3], good.replace("ONE", "ONE!"));
    await assert.rejects(() => bootstrapOne(entry(cik), { ...opts, force: true }, now), (e: unknown) => (e as { code?: number }).code === 2);
    assert.equal(fs.readFileSync(file).equals(raw), true);

    const one = "0000000001";
    put(one, [q3], good);
    const short = await bootstrapOne(entry(one), opts, now);
    assert.equal(short.status, "Error");
    assert.match(short.message, /1 quarter/);
    assert.equal(fs.existsSync(path.join("data", `${trackedId(one)}.json`)), false);
    writeTrackedState({ filers: [entry(cik), entry(one)] });
    assert.equal(readStatus().filers.find((s) => s.cik === one)?.state, "insufficient");

    const badRows = "0000000002";
    put(badRows, [q2, q3], filingXml(4, 25000));
    const rows = await bootstrapOne(entry(badRows), opts, now);
    assert.equal(rows.status, "Error");
    assert.equal(fs.existsSync(path.join("data", `${trackedId(badRows)}.json`)), false);

    const badCover = "0000000003";
    put(badCover, [q2, q3], filingXml(5, 25250));
    const cover = await bootstrapOne(entry(badCover), opts, now);
    assert.equal(cover.status, "Error");
    assert.match(cover.message, /cover/);
    assert.equal(fs.existsSync(path.join("data", `${trackedId(badCover)}.json`)), false);

    const slow = "0000000004";
    const slowUrl = `https://data.sec.gov/submissions/CIK${slow}.json`;
    bodies.set(slowUrl, submissions(slow, [q2, q3]));
    for (const q of [q2, q3]) bodies.set(docUrl(slow, q.acc), Buffer.from(good));
    fetchStats.retries = 0;
    once429 = slowUrl;
    const loaded = await bootstrapOne(entry(slow), opts, now);
    assert.equal(fetchStats.retries, 1);
    assert.equal(loaded.status, "Updated", loaded.message);
    assert.equal(fs.existsSync(path.join("data", `${trackedId(slow)}.json`)), true);
  } finally {
    process.chdir(cwd);
    setPublicFetcher((...args: Parameters<typeof fetch>) => fetch(...args));
    setRps(1000 / 600);
  }
});
