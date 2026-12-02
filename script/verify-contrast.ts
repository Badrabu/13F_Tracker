// v1.11 Ledger Light: reads the color tokens from client/src/index.css and checks WCAG contrast.
// Text pairs need 4.5:1; non-text indicators (active bar, tab underline) need 3:1.
import assert from "node:assert/strict";
import fs from "node:fs";

const css = fs.readFileSync("client/src/index.css", "utf8");
const tok: Record<string, string> = {};
for (const [, k, v] of css.matchAll(/--([a-z0-9-]+):(#[0-9a-fA-F]{6})/g)) tok[k] ??= v;
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const text: [string, string][] = [
  ["ink", "surface"], ["ink", "bg"], ["ink", "gold-bg"], ["ink", "neutral-bg"],
  ["text-muted", "surface"], ["text-muted", "bg"], ["text-muted", "surface-2"], ["text-soft", "neutral-bg"], ["text-soft", "surface"],
  ["blue", "surface"], ["blue", "blue-light"], ["blue", "bg"],
  ["green", "surface"], ["green", "green-bg"], ["red", "surface"], ["red", "red-bg"],
  ["gold-text", "surface"], ["gold-text", "gold-bg"], ["gold-text", "warn-bg"], ["gold-text", "bg"],
  ["note-ink", "note-bg"], ["navy", "gold-bg"],
  // v1.13 Hot Tape chips (rest and hover)
  ["green", "surface-2"], ["red", "surface-2"], ["ink", "surface-2"], ["green", "blue-light"], ["red", "blue-light"], ["ink", "blue-light"], ["text-muted", "blue-light"],
];
const indicators: [string, string][] = [["gold", "surface"], ["gold", "gold-bg"], ["gold", "bg"], ["blue", "surface"]];
const lines: string[] = [];
for (const [f, b] of text) { assert.ok(tok[f] && tok[b], `missing token ${f}/${b}`); const r = ratio(tok[f], tok[b]); lines.push(`${f} on ${b} ${r.toFixed(2)}`); assert.ok(r >= 4.5, `${f} on ${b}: ${r.toFixed(2)} < 4.5`); }
for (const [f, b] of indicators) { const r = ratio(tok[f], tok[b]); lines.push(`${f} indicator on ${b} ${r.toFixed(2)}`); assert.ok(r >= 3, `${f} indicator on ${b}: ${r.toFixed(2)} < 3`); }
// Primary button: white text on blue, and on hover
assert.ok(ratio("#FFFFFF", tok.blue) >= 4.5 && ratio("#FFFFFF", tok["blue-hover"]) >= 4.5 && ratio("#FFFFFF", tok.red) >= 4.5 && ratio("#FFFFFF", tok["red-hover"]) >= 4.5, "button text");
// No stray one-off hex colors outside the token block
const outside = css.replace(/:root\{[\s\S]*?\n\}/, "").match(/#[0-9a-fA-F]{6}\b/g) || [];
assert.deepEqual(outside, [], `hex colors outside tokens: ${outside.join(", ")}`);
if (process.env.VERBOSE) console.log(lines.join("\n"));
console.log(`verify-contrast: PASS (${text.length} text pairs >= 4.5:1, ${indicators.length} indicators >= 3:1, button text, no stray hex colors)`);
