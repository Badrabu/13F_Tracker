import fs from "node:fs";
import crypto from "node:crypto";
const env=fs.readFileSync(".env","utf8");
const token=env.match(/^FILING_WATCH_DB_TOKEN=(.+)$/m)?.[1]||crypto.randomBytes(32).toString("hex");
if(!env.includes("FILING_WATCH_DB_TOKEN="))fs.appendFileSync(".env",`\nFILING_WATCH_DB_TOKEN=${token}\n`);
fs.chmodSync(".env",0o600);
console.log("Backend token SHA256:",crypto.createHash("sha256").update(token).digest("hex"));
