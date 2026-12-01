import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {gzipSync,gunzipSync} from "node:zlib";
import {runtimeDir} from "./config";
export const managedStorage=!!(process.env.SUPABASE_URL&&process.env.SUPABASE_ANON_KEY&&process.env.FILING_WATCH_DB_TOKEN);
export const privateScope=(visitor:string)=>"visitor-"+createHash("sha256").update(visitor).digest("hex");
async function rpc(action:string,scope:string,name="",payload:unknown=null){
 if(!managedStorage)throw Error("Managed storage is not configured");
 const r=await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/filing_watch_rpc`,{
  method:"POST",headers:{"Content-Type":"application/json",apikey:process.env.SUPABASE_ANON_KEY!,Authorization:`Bearer ${process.env.SUPABASE_ANON_KEY}`},
  body:JSON.stringify({p_token:process.env.FILING_WATCH_DB_TOKEN,p_action:action,p_scope:scope,p_name:name,p_payload:payload}),signal:AbortSignal.timeout(45000),
 });
 if(!r.ok)throw Object.assign(Error(`Managed storage request failed (${r.status}). Local data has not been deleted; retry when storage is available.`),{status:503});
 return r.json();
}
export const durableGet=(scope:string,name:string)=>rpc("get",scope,name);
export const durableSet=(scope:string,name:string,payload:unknown)=>rpc("set",scope,name,payload);
export const durableList=(scope:string)=>rpc("list",scope);
export async function persistSource(scope:string,name:string,payload:unknown){
 if(managedStorage)await durableSet(scope,name,{encoding:"gzip-base64",data:gzipSync(JSON.stringify(payload)).toString("base64")});
}
const hydrated=new Set<string>();
const loading=new Map<string,Promise<void>>();
async function hydrate(scope:string,visitor?:string){
 if(!managedStorage||hydrated.has(scope))return;
 if(loading.has(scope))return loading.get(scope);
 const task=(async()=>{
  const rows=await durableList(scope) as {name:string;payload:unknown}[];
  for(const row of rows){
   let file:string|undefined;
   if(scope==="public"&&/^filing:[a-z]+$/.test(row.name))file=path.resolve("data",row.name.slice(7)+".json");
   if(scope==="public"&&["congress","commentary","readouts"].includes(row.name))file=path.join(runtimeDir(),row.name+".json");
   // v1.8 shared cache: one copy per CIK, plus the follower registry (same layout as server/follows.ts).
   if(scope==="public"&&/^filing:cik-\d{1,10}$/.test(row.name))file=path.join(runtimeDir(),"shared","filings",row.name.slice(7)+".json");
   if(scope==="public"&&row.name==="followers")file=path.join(runtimeDir(),"shared","followers.json");
   if(visitor&&/^filing:[a-zA-Z0-9_-]+$/.test(row.name))file=path.join(runtimeDir(),"visitors",createHash("sha256").update(visitor).digest("hex"),"filings",row.name.slice(7)+".json");
   if(file){const stored=row.payload as {encoding?:string;data?:string};const content=stored?.encoding==="gzip-base64"?gunzipSync(Buffer.from(stored.data!,"base64")).toString():JSON.stringify(row.payload);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+".hydrate",content);fs.renameSync(file+".hydrate",file);}
  }
  hydrated.add(scope);
 })().finally(()=>loading.delete(scope));
 loading.set(scope,task);return task;
}
export const hydratePublic=()=>hydrate("public");
export async function hydrateSources(visitor:string){await hydrate("public");await hydrate(privateScope(visitor),visitor);}
