import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { registryGaps, type RegistryFile } from "../shared/registry";

test("every registry fund matches a stored filing, and every stored 13F fund is listed", () => {
  const registry = JSON.parse(fs.readFileSync("data/registry/top50.json", "utf8")) as RegistryFile;
  assert.equal(registry.funds.length, 53);
  const ids = new Set<string>();
  for (const fund of registry.funds) {
    assert.equal(ids.has(fund.id), false, fund.id);
    ids.add(fund.id);
    assert.ok(fund.style.trim().length > 0, fund.id);
    const file = path.join("data", `${fund.id}.json`);
    assert.equal(fs.existsSync(file), true, fund.id);
    const set = JSON.parse(fs.readFileSync(file, "utf8")) as { id: string; cik: string; name: string; docs?: unknown[] };
    assert.equal(set.id, fund.id);
    assert.equal(String(set.cik), fund.cik);
    assert.equal(set.name, fund.name);
    assert.ok((set.docs || []).length > 0, fund.id);
  }
  const onDisk: string[] = [];
  for (const name of fs.readdirSync("data")) {
    if (!name.endsWith(".json")) continue;
    const set = JSON.parse(fs.readFileSync(path.join("data", name), "utf8")) as { id?: string; docs?: { period?: string; amendmentType?: string }[] };
    if (!set.docs?.some((doc) => doc.period && !doc.amendmentType)) continue;
    onDisk.push(set.id || name);
  }
  const missing = onDisk.filter((id) => !ids.has(id));
  assert.deepEqual(missing, []);
  const gaps = registryGaps(registry, "2026-09-30", (id) => {
    const set = JSON.parse(fs.readFileSync(path.join("data", `${id}.json`), "utf8")) as { docs?: { period?: string; amendmentType?: string; error?: string }[] };
    return (set.docs || []).some((doc) => doc.period === "2026-09-30" && !doc.amendmentType && !doc.error);
  });
  assert.deepEqual(gaps, []);
});
