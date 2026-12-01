// v1.10: short tags and display names. The computed rules in server/research.ts are unchanged (see verify-labels).
import assert from "node:assert/strict";
import { moveTag, optionTag, awaitingLabel, viewLabel, FOOTER_LINE, SNAPSHOT_LINE, LAG_LINE } from "../shared/labels";

const M = "\u2212";
assert.deepEqual(moveTag({ kind: "New position", change: 100, label: "New position" } as any), { text: "NEW POSITION" });
assert.equal(moveTag({ kind: "Addition", change: 42.04, label: "Addition" } as any).text, "ADDED +42.0%");
const trim = moveTag({ kind: "Reduction", change: -18.3, label: "Trim (still 2.1% / #5 holding)" } as any);
assert.deepEqual(trim, { text: `TRIMMED ${M}18.3%`, detail: "still 2.1% / #5 holding" });
assert.equal(moveTag({ kind: "Reduction", change: -64, label: "Reduction (still 0.4% / #31)" } as any).text, `CUT ${M}64.0%`);
assert.equal(moveTag({ kind: "Full exit", change: -100, label: "Full exit" } as any).text, "EXITED");
assert.equal(moveTag({ kind: "Full exit", change: -100, label: "Shares exited; calls still reported" } as any).text, "SHARES OUT / CALLS STILL ON");
assert.equal(moveTag({ kind: "Full exit", change: -100, label: "Shares exited; calls increased by a comparable amount" } as any).text, "SHARES OUT / CALLS UP");

const o = (l: string) => optionTag(l).text;
assert.equal(o("Calls added"), "CALLS ADDED");
assert.equal(o("Calls added; shares exited"), "CALLS ADDED / SHARES OUT");
assert.equal(o("Calls increased"), "CALLS UP");
assert.equal(o("Calls increased; shares exited"), "CALLS UP / SHARES OUT");
assert.equal(o("Calls closed"), "CALLS CLOSED");
assert.equal(o("Calls closed / shares kept"), "CALLS CLOSED / SHARES KEPT");
assert.equal(o("Calls reduced"), "CALLS REDUCED");
assert.deepEqual(optionTag("Puts added (shares or calls also reported)"), { text: "PUTS ADDED", detail: "shares or calls also reported" });
assert.equal(o("Puts increased"), "PUTS UP");
assert.equal(o("Puts reduced"), "PUTS REDUCED");
assert.equal(o("Puts closed"), "PUTS CLOSED");

assert.equal(awaitingLabel("2026-09-30"), "Awaiting Q3 2026 filing");
assert.equal(awaitingLabel("2026-12-31"), "Awaiting Q4 2026 filing");
assert.equal(viewLabel("Changes"), "The Moves");
assert.equal(viewLabel("Sources"), "The Fine Print");
assert.equal(viewLabel("Watchlist"), "Watchlist");
for (const t of [FOOTER_LINE, SNAPSHOT_LINE, LAG_LINE]) assert.ok(!/live|real-time|buy|sell|recommend/i.test(t), t);
console.log("verify-names: PASS (move tags, option tags, awaiting label, view names, no advice wording)");
