import type { Express, Request } from "express";
import type { Server } from "node:http";
import { storage } from "./storage";
import { workspaceStateSchema } from "@shared/schema";
import { loadResearch } from "./research";
import { gzipSync } from "node:zlib";
import { refreshState,runRefresh,cikFromUrl,writeJson,stateFile,recoverInterruptedRefreshes } from "./ingest";
import {managedStorage,durableGet,hydrateSources} from "./durable";
import {searchSec} from "./secSearch";
function visitor(req:Request):string{
  const id=req.get("X-Visitor-Id");
  if(id)return id.slice(0,200);
  if(req.hostname==="127.0.0.1"||req.hostname==="localhost")return "local-qa";
  throw Object.assign(new Error("Browser workspace identity unavailable. Open this app in its private preview."),{status:400});
}
export async function registerRoutes(httpServer:Server,app:Express):Promise<Server>{
 recoverInterruptedRefreshes();
 const cache=new Map<string,{at:number;json:string;gzip:Buffer}>();
 app.get("/api/research",async(req,res)=>{
   const id=visitor(req);
   const period=typeof req.query.period==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(req.query.period)?req.query.period:undefined;
   await hydrateSources(id);
   const key=`${id}|${period||"default"}`;
   let payload=cache.get(key);
   if(!payload||Date.now()-payload.at>5000){
    const ws=await storage.getWorkspace(id);
    const active=ws.investors.filter(i=>i.category==="13F"&&!i.removed&&!i.paused).map(i=>i.id);
    const json=JSON.stringify(loadResearch(id,"data",{period,active}));
    payload={at:Date.now(),json,gzip:gzipSync(json)};
    if(cache.size>100)cache.clear();cache.set(key,payload);
   }
   res.type("application/json").vary("Accept-Encoding");
   if(/\bgzip\b/.test(req.get("Accept-Encoding")||"")){
     res.setHeader("Content-Encoding","gzip");
     res.send(payload.gzip);
   }else res.send(payload.json);
 });
 app.get("/api/refresh",(req,res)=>res.json(refreshState(visitor(req))));
 app.post("/api/refresh",async(req,res)=>{
   const id=visitor(req),state=await storage.getWorkspace(id);
   const only=req.body?.investorId;
   if(only&&typeof only!=="string")return res.status(400).json({message:"Invalid investor"});
   if(only&&!state.investors.some(i=>i.id===only&&!i.removed))return res.status(404).json({message:"Investor is not on your watchlist"});
   const {status,job}=await runRefresh(id,state.investors,only);
   job.finally(()=>cache.clear());
   res.status(202).json(status);
 });
 const searchGate=new Map<string,number>();
 app.get("/api/sec-search",async(req,res)=>{
   const id=visitor(req),q=String(req.query.q||"");
   if(q.length>120)return res.status(400).json({message:"Search is too long."});
   const now=Date.now();if(now-(searchGate.get(id)||0)<500)return res.status(429).json({message:"Searching too quickly. Pause a moment and try again."});
   searchGate.set(id,now);if(searchGate.size>500)searchGate.clear();
   try{res.json({results:await searchSec(q)});}catch(e:any){res.status(e.status||502).json({message:e.message||"SEC search failed."});}
 });
 app.get("/api/storage",async(_req,res)=>{if(managedStorage)await durableGet("system","health");res.json({mode:managedStorage?"managed":"local"});});
 app.get("/api/workspace",async(req,res)=>res.json(await storage.getWorkspace(visitor(req))));
 app.get("/api/backup",async(req,res)=>{
   res.attachment("filing-watch-workspace.json").json({format:"filing-watch-workspace-v1",exportedAt:new Date().toISOString(),workspace:await storage.getWorkspace(visitor(req))});
 });
 app.put("/api/workspace",async(req,res)=>{
   const parsed=workspaceStateSchema.safeParse(req.body);
   if(!parsed.success)return res.status(400).json({message:"Invalid workspace settings. Check names, HTTPS source links and numeric thresholds."});
   if(new Set(parsed.data.investors.map(i=>i.id)).size!==parsed.data.investors.length)return res.status(400).json({message:"Duplicate investor IDs are not allowed."});
   const id=visitor(req),old=await storage.getWorkspace(id);
   const added=parsed.data.investors.filter(i=>!old.investors.some(o=>o.id===i.id)&&i.category==="13F");
   if(added.some(i=>!cikFromUrl(i.url)))return res.status(400).json({message:"New institutional investors require an official SEC URL containing their CIK."});
   const result=await storage.putWorkspace(id,parsed.data);
   if(added.length)void runRefresh(id,added,undefined,true).then(({job})=>job.finally(()=>cache.clear())).catch(e=>{
    if(!refreshState(id).running)writeJson(stateFile(id),{running:false,current:"Import needs retry",completed:0,total:added.length,finishedAt:new Date().toISOString(),results:added.map(i=>({id:i.id,status:"Error",message:(e as Error).message}))});
   });
   return res.json(result);
 });
 return httpServer;
}
