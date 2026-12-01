import "dotenv/config";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {durableGet,persistSource,hydrateSources,privateScope} from "../server/durable";
import {scopePath} from "../server/ingest";
const visitor="qa-cloud-recovery",scope=privateScope(visitor),set=JSON.parse(fs.readFileSync("data/lilu.json","utf8"));
set.id="qa_cloud_recovery";
await persistSource(scope,"filing:qa_cloud_recovery",set);
const file=path.join(scopePath(visitor),"filings","qa_cloud_recovery.json");
if(fs.existsSync(file))fs.renameSync(file,file+".previous");
await hydrateSources(visitor);
assert.equal(JSON.parse(fs.readFileSync(file,"utf8")).id,set.id,"hydrate imported sources from cloud");
assert.equal(await durableGet(privateScope("qa-isolation-other"),"filing:qa_cloud_recovery"),null);
const headers={apikey:process.env.SUPABASE_ANON_KEY!,Authorization:`Bearer ${process.env.SUPABASE_ANON_KEY}`,"Content-Type":"application/json"};
const raw=await fetch(`${process.env.SUPABASE_URL}/rest/v1/filing_watch_records?select=scope&limit=1`,{headers});
assert([401,403].includes(raw.status),"anonymous direct table access denied");
const bad=await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/filing_watch_rpc`,{method:"POST",headers,body:JSON.stringify({p_token:"invalid",p_action:"get",p_scope:scope,p_name:"workspace"})});
assert([401,403].includes(bad.status),"invalid backend token denied");
// Secrets stay server-only: the browser bundle must not contain env names, the Supabase host or any secret value.
// Run after `npm run build`. The server bundle may name the env vars but must never inline their values.
const walk=(dir:string):string[]=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);
assert.ok(fs.existsSync("dist/public/index.html"),"run npm run build before verify-durable");
const secretValues=[process.env.SUPABASE_URL,process.env.SUPABASE_ANON_KEY,process.env.FILING_WATCH_DB_TOKEN].filter((v):v is string=>!!v&&v.length>8);
const ref=process.env.SUPABASE_URL?new URL(process.env.SUPABASE_URL).hostname.split(".")[0]:"";
for(const file of walk("dist/public")){
 const text=fs.readFileSync(file,"latin1");
 for(const needle of ["SUPABASE","FILING_WATCH_DB_TOKEN","supabase.co",...(ref?[ref]:[]),...secretValues])assert.ok(!text.includes(needle),`${file} must not contain ${needle.length>24?"a secret value":needle}`);
}
if(fs.existsSync("dist/index.cjs")){const server=fs.readFileSync("dist/index.cjs","utf8");for(const v of secretValues)assert.ok(!server.includes(v),"server bundle must read secrets from env at runtime, not inline them");}
console.log("PASS: cloud source write/read, missing-local-file recovery, visitor isolation, direct-table denial, invalid-token denial, no secrets in dist/public or inlined in dist/index.cjs.");
