// Dark is :root and :root[data-theme="dark"]. Light is :root[data-theme="light"].
// Text 4.5:1. Buy/sell graphics 3:1. Buy/sell text (the -strong tokens) 4.5:1.
import assert from "node:assert/strict";
import fs from "node:fs";

const css = fs.readFileSync("client/src/styles/tokens.css", "utf8");
const block = (re: RegExp) => {
  const m = css.match(re);
  assert.ok(m, String(re));
  const tok: Record<string, string> = {};
  for (const [, k, v] of m[0].matchAll(/--([a-z0-9-]+):(#[0-9a-fA-F]{6})/g)) tok[k] = v;
  return tok;
};
const themes = {
  dark: block(/:root,:root\[data-theme="dark"\]\{[\s\S]*?\n\}/),
  light: block(/:root\[data-theme="light"\]\{[\s\S]*?\n\}/),
};
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const text: [string, string][] = [
  ["text", "bg"], ["text", "surface"], ["text", "surface-2"],
  ["ink", "bg"], ["ink", "surface"], ["ink", "surface-2"],
  ["text-muted", "bg"], ["text-muted", "surface"], ["text-muted", "surface-2"],
  ["text-soft", "bg"], ["text-soft", "surface"], ["text-soft", "surface-2"],
  ["buy-strong", "bg"], ["buy-strong", "surface"], ["buy-strong", "surface-2"],
  ["sell-strong", "bg"], ["sell-strong", "surface"], ["sell-strong", "surface-2"],
  ["flow-pos", "bg"], ["flow-pos", "surface"], ["flow-pos", "surface-2"], ["flow-pos", "flow-pos-bg"],
  ["flow-neg", "bg"], ["flow-neg", "surface"], ["flow-neg", "surface-2"], ["flow-neg", "flow-neg-bg"],
];
const graphics: [string, string][] = [["buy", "surface"], ["sell", "surface"], ["flow-pos", "surface"], ["flow-neg", "surface"]];
const lines: string[] = [];
for (const [name, tok] of Object.entries(themes)) {
  for (const [f, b] of text) { assert.ok(tok[f] && tok[b], `${name} missing token ${f}/${b}`); const r = ratio(tok[f], tok[b]); lines.push(`${name} ${f} on ${b} ${r.toFixed(2)}`); assert.ok(r >= 4.5, `${name} ${f} on ${b}: ${r.toFixed(2)} < 4.5`); }
  for (const [f, b] of graphics) { const r = ratio(tok[f], tok[b]); lines.push(`${name} ${f} graphic on ${b} ${r.toFixed(2)}`); assert.ok(r >= 3, `${name} ${f} graphic on ${b}: ${r.toFixed(2)} < 3`); }
}
const outside = css.replace(/:root,:root\[data-theme="dark"\]\{[\s\S]*?\n\}/, "").replace(/:root\[data-theme="light"\]\{[\s\S]*?\n\}/, "").match(/#[0-9a-fA-F]{6}\b/g) || [];
assert.deepEqual(outside, [], `hex colors outside tokens: ${outside.join(", ")}`);
if (process.env.VERBOSE) console.log(lines.join("\n"));
console.log(`verify-contrast: PASS (light and dark, ${text.length} text pairs >= 4.5:1, ${graphics.length} graphics >= 3:1, no stray hex colors)`);
