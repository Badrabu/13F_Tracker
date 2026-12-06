import assert from "node:assert/strict";
import test from "node:test";
import { SEC_UNAVAILABLE } from "../shared/copy";
import { searchFilers, secSearchError } from "../server/secSearch";

const queries = ["Altimeter", "Brad Gerstner", "0001541617", "1541617", "CIK0001541617", "CIK 1541617", "Coatue Management", "coatue", "Philippe Laffont"];

test("SEC search uses redirect manual and never returns a raw upstream message", async () => {
  const inits: RequestInit[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    inits.push(init || {});
    return new Response(null, { status: 302, headers: { Location: "https://www.sec.gov/" } });
  }) as typeof fetch;
  try {
    for (const q of queries) {
      const body = await searchFilers(q);
      assert.ok(body.results.length >= 1, q);
      assert.equal(body.results[0]?.cik === "0001541617" || body.results[0]?.cik === "0001135730", true);
    }
    let thrown: unknown;
    try { await searchFilers("Nopezzz"); } catch (e) { thrown = e; }
    const err = secSearchError(thrown);
    assert.equal(err.status, 503);
    assert.equal(err.body.error.message, SEC_UNAVAILABLE);
    assert.equal(JSON.stringify(err.body).includes("302"), false);
    assert.equal(JSON.stringify(err.body).includes("SEC redirected"), false);
    assert.ok(inits.length > 0);
    assert.ok(inits.every((init) => init.redirect === "manual"));
  } finally {
    globalThis.fetch = original;
  }
});
