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

const banned = ["not loaded in this version", "not scheduled", "permanent hosted", "not in this payload", "Updates are run by"];
const bannedHits: string[] = [];
function walkBan(dir: string) {
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) walkBan(p);
    else if (/\.(tsx?|mjs|css|md)$/.test(name) && !p.includes(`${path.sep}docs${path.sep}`)) {
      const text = fs.readFileSync(p, "utf8");
      for (const phrase of banned) if (text.includes(phrase)) bannedHits.push(`${p}: ${phrase}`);
    }
  }
}
for (const dir of ["client", "server", "shared"]) walkBan(dir);
assert.deepEqual(bannedHits, [], `banned copy:\n${bannedHits.join("\n")}`);
console.log(`verify-templates: PASS (${files.length} files, no literal \${NAME}, no banned copy)`);
