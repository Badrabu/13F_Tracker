// v1.10: short tags and display names. The computed rules in server/research.ts are unchanged (see verify-labels).
import assert from "node:assert/strict";
import fs from "node:fs";
import { moveTag, optionTag, awaitingLabel, viewLabel, formatShareChange, FOOTER_LINE, SNAPSHOT_LINE, LAG_LINE } from "../shared/labels";
import { displayIssuerName, issuerNamesSchema } from "../shared/issuerNames";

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
assert.equal(viewLabel("Changes"), "Moves");
assert.equal(viewLabel("Sources"), "About the data");
assert.equal(moveTag({ kind: "Addition", change: 6421.1, label: "Addition", previous: 12000, current: 783000 } as any).text, "ADDED >+1,000%");
assert.deepEqual(formatShareChange(12000, 783000), { text: ">+1,000%", detail: "Shares rose from 12,000 to 783,000." });
assert.equal(viewLabel("Watchlist"), "Watchlist");
for (const t of [FOOTER_LINE, SNAPSHOT_LINE, LAG_LINE]) assert.ok(!/live|real-time|buy|sell|recommend/i.test(t), t);

const overrides = issuerNamesSchema.parse(JSON.parse(fs.readFileSync("data/issuer-names.json", "utf8")));
const entities: Record<string, string> = {
  "874039100": "TAIWAN SEMICONDUCTOR MANUFACTURING CO LTD",
  N07059210: "ASML HOLDING NV",
  "861012102": "STMicroelectronics N.V.",
  "02079K305": "Alphabet Inc.",
  "02079K107": "Alphabet Inc.",
};
const ctx = { overrides, entityNames: entities, shareClasses: { "02079K": 2 } };
const name = (n: string, cusip: string, securityClass = "COM") => displayIssuerName({ name: n, cusip, securityClass }, ctx);
assert.equal(name("Taiwan Semiconductor Manufac", "874039100", "SPONSORED ADS"), "Taiwan Semiconductor Manufacturing CO LTD");
assert.equal(name("Space Exploration Techn Corp", "84615Q103", "CLASS A COM STK"), "Space Exploration Technologies Corp");
assert.equal(name("Space Exploration Technologies", "84615Q103", "CLASS A COM STK"), "Space Exploration Technologies Corp");
assert.equal(name("Seagate Technology Hldngs Pl", "G7997R103", "ORD SHS"), "Seagate Technology Holdings plc");
assert.equal(name("Stmicroelectronics N V", "861012102", "NY REGISTRY"), "STMicroelectronics N.V.");
assert.equal(name("Asml Hldg Nv", "N07059210", "N Y REGISTRY SHS"), "ASML Holding NV");
assert.equal(name("ALPHABET INC", "02079K305", "CAP STK CL A"), "Alphabet Inc. · Class A");
assert.equal(name("ALPHABET INC", "02079K107", "CAP STK CL C"), "Alphabet Inc. · Class C");
assert.equal(name("ALPHABET INC", "02079K305", "CAP STK CL A"), name("Alphabet Inc", "02079K305", "CAP STK CL A"));
const unknown = name("Totally Unknown Issuer", "ZZZZZZ999");
assert.equal(unknown, "Totally Unknown Issuer");
assert.equal(name(unknown, "ZZZZZZ999"), unknown);
assert.throws(() => issuerNamesSchema.parse({ ABCDEF: { name: "No Source" } }));
console.log("verify-names: PASS (move tags, option tags, awaiting label, view names, no advice wording, issuer display names)");
