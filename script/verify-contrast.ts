// Ledger Light (:root) and the v1.17 dark desk ([data-theme="dark"]).
// Text pairs need 4.5:1; non-text indicators (active bar, tab underline, focus ring) need 3:1.
import assert from "node:assert/strict";
import fs from "node:fs";

const css = fs.readFileSync("client/src/index.css", "utf8");
const block = (re: RegExp) => {
  const m = css.match(re);
  assert.ok(m, String(re));
  const tok: Record<string, string> = {};
  for (const [, k, v] of m[0].matchAll(/--([a-z0-9-]+):(#[0-9a-fA-F]{6})/g)) tok[k] = v;
  return tok;
};
const themes = {
  light: block(/:root\{[\s\S]*?\n\}/),
  dark: block(/\[data-theme="dark"\]\{[\s\S]*?\n\}/),
};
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
  // Hot Tape chips (rest and hover)
  ["green", "surface-2"], ["red", "surface-2"], ["ink", "surface-2"], ["green", "blue-light"], ["red", "blue-light"], ["ink", "blue-light"], ["text-muted", "blue-light"],
];
const indicators: [string, string][] = [["gold", "surface"], ["gold", "gold-bg"], ["gold", "bg"], ["blue", "surface"]];
const lines: string[] = [];
for (const [name, tok] of Object.entries(themes)) {
  for (const [f, b] of text) { assert.ok(tok[f] && tok[b], `${name} missing token ${f}/${b}`); const r = ratio(tok[f], tok[b]); lines.push(`${name} ${f} on ${b} ${r.toFixed(2)}`); assert.ok(r >= 4.5, `${name} ${f} on ${b}: ${r.toFixed(2)} < 4.5`); }
  for (const [f, b] of indicators) { const r = ratio(tok[f], tok[b]); lines.push(`${name} ${f} indicator on ${b} ${r.toFixed(2)}`); assert.ok(r >= 3, `${name} ${f} indicator on ${b}: ${r.toFixed(2)} < 3`); }
}
const light = themes.light, dark = themes.dark;
// Ledger Light buttons: white text on blue and red, including hover.
assert.ok(ratio("#FFFFFF", light.blue) >= 4.5 && ratio("#FFFFFF", light["blue-hover"]) >= 4.5 && ratio("#FFFFFF", light.red) >= 4.5 && ratio("#FFFFFF", light["red-hover"]) >= 4.5, "light button text");
// Dark desk buttons: near-black ink on the bright accent, including hover.
assert.ok(ratio(dark.bg, dark.blue) >= 4.5 && ratio(dark.bg, dark["blue-hover"]) >= 4.5 && ratio(dark.bg, dark.red) >= 4.5 && ratio(dark.bg, dark["red-hover"]) >= 4.5, "dark button text");
const outside = css.replace(/:root\{[\s\S]*?\n\}/, "").replace(/\[data-theme="dark"\]\{[\s\S]*?\n\}/, "").match(/#[0-9a-fA-F]{6}\b/g) || [];
assert.deepEqual(outside, [], `hex colors outside tokens: ${outside.join(", ")}`);
if (process.env.VERBOSE) console.log(lines.join("\n"));
console.log(`verify-contrast: PASS (light and dark, ${text.length} text pairs >= 4.5:1, ${indicators.length} indicators >= 3:1, button text, no stray hex colors)`);
