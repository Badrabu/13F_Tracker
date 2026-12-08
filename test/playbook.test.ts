import assert from "node:assert/strict";
import test from "node:test";
import { playbooks } from "../shared/playbook";

test("playbook tags come from the numbers and carry their reason", () => {
  assert.deepEqual(playbooks({ turnover: 0.95, positions: 5 }).map((p) => p.id), ["concentrated", "rotator"]);
  assert.deepEqual(playbooks({ turnover: 0.02, positions: 40 }).map((p) => p.id), ["patient"]);
  assert.deepEqual(playbooks({ turnover: 0.2, positions: 40 }), []);
  assert.match(playbooks({ turnover: 0.5, positions: 30 })[0]!.why, /50%/);
  assert.deepEqual(playbooks({ turnover: 0, positions: 0 }), []);
});
