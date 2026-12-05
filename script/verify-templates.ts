// Fails if a user-visible string prints ${NAME} literally because it was quoted instead of a template.
// Usage: npx tsx script/verify-templates.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const roots = ["client/src", "shared"];
const files: string[] = [];
function walk(dir: string) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p);
    else if (/\.(tsx?|css)$/.test(name)) files.push(p);
  }
}
for (const r of roots) walk(r);

const bad: string[] = [];
for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  const withoutTemplates = text.replace(/`(?:\\`|[^`])*`/g, "``");
  const re = /\$\{[A-Z_]+\}/g;
  for (const m of withoutTemplates.matchAll(re)) bad.push(`${file}: ${m[0]}`);
}
assert.deepEqual(bad, [], `literal \${NAME} outside a template:\n${bad.join("\n")}`);
console.log(`verify-templates: PASS (${files.length} files, no literal \${NAME})`);
