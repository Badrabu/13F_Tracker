import type { Express, Request } from "express";
import type { Server } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { storage } from "./storage";
import { workspaceStateSchema } from "@shared/schema";
import { loadResearch } from "./research";
import { gzipSync } from "node:zlib";
import { refreshState,runRefresh,cikFromUrl,writeJson,stateFile,recoverInterruptedRefreshes } from "./ingest";
import {managedStorage,durableGet,hydrateSources,hydratePublic} from "./durable";
import {followedCustom,syncFollows,sweepCold,followCapError,isBuiltinId} from "./follows";
import {searchFilers,secSearchError} from "./secSearch";
import {requestVisitor} from "./cursorVisitor";
import {dossier,nameCheck,clearPageCache,CUSIP_RE} from "./pages";
import {rotation} from "./rotation";
import {buildHome} from "./home";
import {rotationIds} from "@shared/rotation";
import {readStatus,readTracked} from "./tracked";
import {builtCrowd,builtStocks} from "../worker/stocksRoute";
import {holdingsFor} from "./holdings";
const readCf=async <T,>(file:string)=>fs.existsSync(path.join("dist/public",file))?JSON.parse(fs.readFileSync(path.join("dist/public",file),"utf8")) as T:undefined;
async function stockPage(req:Request,kind:"stocks"|"crowd"){
  const period=typeof req.query.period==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(req.query.period)?req.query.period:undefined;
  const scope=req.query.scope==="floor"?"floor":"desk";
  const id=scope==="desk"?await requestVisitor(req):undefined;
  const ws=scope==="desk"&&id?await storage.getWorkspace(id):undefined;
  const ids=rotationIds(scope,ws?.investors||[]);
  const built=JSON.parse(fs.readFileSync("dist/public/cf/meta.json","utf8")) as {defaultPeriod:string};
  const p=period||built.defaultPeriod;
  return kind==="stocks"?builtStocks(scope,ids,p,readCf):builtCrowd(scope,ids,p,readCf);
}
export async function registerRoutes(httpServer:Server,app:Express):Promise<Server>{
 app.use("/api",(_req,res,next)=>{res.setHeader("Cache-Control","private, no-store");next();});
 recoverInterruptedRefreshes();
 // Cold sweep: clears shared filings nobody has followed for COLD_AFTER_DAYS. Runs at start, daily and after
 // follow changes. It never contacts SEC; re-following a cold filer re-imports it.
 const sweep=()=>hydratePublic().then(()=>sweepCold()).then(c=>{if(c.length){cache.clear();clearPageCache();console.log(`cold sweep cleared ${c.length} shared filer(s)`);}}).catch(e=>console.error("cold sweep failed:",(e as Error).message));
 void sweep();setInterval(sweep,864e5).unref();
 const cache=new Map<string,{at:number;json:string;gzip:Buffer}>();
 app.get("/api/home",async(req,res)=>{
   const period=typeof req.query.period==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(req.query.period)?req.query.period:undefined;
   const scope=req.query.scope==="desk"?"desk":"floor";
   const id=scope==="desk"?await requestVisitor(req):undefined;
   const ws=scope==="desk"&&id?await storage.getWorkspace(id):undefined;
   const active=ws?.investors.filter(i=>i.category==="13F"&&!i.removed&&!i.paused).map(i=>i.id);
   res.json(buildHome(period,scope,active));
 });
 app.get("/api/auth/me",(_req,res)=>{
   res.json({accounts:false,billing:false,user:null});
 });
 app.use("/api/auth",(_req,res)=>{res.status(501).json({error:"Accounts are not set up on this deployment."});});
 app.use("/api/billing",(_req,res)=>{res.status(501).json({error:"Accounts are not set up on this deployment."});});
 app.get("/api/registry",(_req,res)=>{
   res.type("application/json").send(fs.readFileSync(path.join("data","registry","top50.json")));
 });
 app.get("/api/holdings",(req,res)=>{
   const period=typeof req.query.period==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(req.query.period)?req.query.period:undefined;
   res.json(holdingsFor(period));
 });
 app.get("/api/meta",(_req,res)=>{
   const file="dist/public/cf/meta.json";
   if(fs.existsSync(file)){res.type("application/json").send(fs.readFileSync(file));return;}
   res.json({});
 });
 app.get("/api/stocks",async(req,res)=>{res.json(await stockPage(req,"stocks"));});
 app.get("/api/crowd",async(req,res)=>{res.json(await stockPage(req,"crowd"));});
 app.get("/api/research",async(req,res)=>{
   const id=await requestVisitor(req);
   const period=typeof req.query.period==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(req.query.period)?req.query.period:undefined;
   await hydrateSources(id);
   const key=`${id}|${period||"default"}`;
   let payload=cache.get(key);
   if(!payload||Date.now()-payload.at>5000){
    const ws=await storage.getWorkspace(id);
    await syncFollows(id,ws); // registers follows saved before v1.8; writes only when something changed
    const active=ws.investors.filter(i=>i.category==="13F"&&!i.removed&&!i.paused).map(i=>i.id);
    const json=JSON.stringify(loadResearch(id,"data",{period,active,custom:followedCustom(ws)}));
    payload={at:Date.now(),json,gzip:gzipSync(json)};
    if(cache.size>100)cache.clear();cache.set(key,payload);
   }
   res.type("application/json").vary("Accept-Encoding");
   if(/\bgzip\b/.test(req.get("Accept-Encoding")||"")){
     res.setHeader("Content-Encoding","gzip");
     res.send(payload.gzip);
   }else res.send(payload.json);
 });
 // v1.12 Dossier and Name Check: same visitor rules and filer set as /api/research.
 const pageOpts=async(req:Request)=>{
   const id=await requestVisitor(req);
   await hydrateSources(id);
   const ws=await storage.getWorkspace(id);
   const period=typeof req.query.period==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(req.query.period)?req.query.period:undefined;
   const active=ws.investors.filter(i=>i.category==="13F"&&!i.removed&&!i.paused).map(i=>i.id);
   return {id,opts:{period,active,custom:followedCustom(ws)}};
 };
 app.get("/api/dossier/:id",async(req,res)=>{
   const fid=String(req.params.id||"");
   if(!fid||fid.length>100)return res.status(400).json({message:"Invalid filer."});
   const {id,opts}=await pageOpts(req);
   const d=dossier(id,fid,"data",opts);
   if(!d)return res.status(404).json({message:"That filer isn't on your desk or The Floor."});
   res.json(d);
 });
 app.get("/api/name/:cusip",async(req,res)=>{
   const cusip=String(req.params.cusip||"").toUpperCase();
   if(!CUSIP_RE.test(cusip))return res.status(400).json({message:"A CUSIP is 9 letters and digits."});
   const {id,opts}=await pageOpts(req);
   res.json(nameCheck(id,cusip,"data",opts));
 });
 // Sector map: My Desk = followed 13F filers (not paused or muted, like Hot Tape); The Floor = the starter set.
 app.get("/api/rotation",async(req,res)=>{
   const {id,opts}=await pageOpts(req);
   const ws=await storage.getWorkspace(id);
   const scope=req.query.scope==="floor"?"floor":"desk";
   const fund=typeof req.query.fund==="string"&&/^[a-zA-Z0-9_-]{1,80}$/.test(req.query.fund)?req.query.fund:undefined;
   const ids=rotationIds(scope,ws.investors,fund);
   const sector=typeof req.query.sector==="string"&&/^[a-z-]{1,40}$/.test(req.query.sector)?req.query.sector:undefined;
   res.json(rotation(id,"data",{period:opts.period,scope,ids,custom:opts.custom,sector}));
 });
 app.get("/api/tracked",(_req,res)=>{
   const file=path.resolve("dist/public/cf/tracked.json");
   res.set("Cache-Control","public, max-age=60");
   if(fs.existsSync(file))return res.json(JSON.parse(fs.readFileSync(file,"utf8")));
   const status=new Map(readStatus().filers.map(s=>[s.cik,s]));
   const filers=readTracked().filers.map(t=>{
     const s=status.get(t.cik);
     const state=s?.state==="failed"||s?.state==="insufficient"?s.state:s?.state==="ready"?"ready":"scheduled";
     return {id:t.id,cik:t.cik,name:t.name,state,reason:s?.reason||""};
   });
   res.json({filers});
 });
 app.get("/api/refresh",async(req,res)=>res.json(refreshState(await requestVisitor(req))));
 app.post("/api/refresh",async(req,res)=>{
   const id=await requestVisitor(req),state=await storage.getWorkspace(id);
   const only=req.body?.investorId;
   if(only&&typeof only!=="string")return res.status(400).json({message:"Invalid investor"});
   if(only&&!state.investors.some(i=>i.id===only&&!i.removed))return res.status(404).json({message:"Investor is not on your watchlist"});
   const {status,job}=await runRefresh(id,state.investors,only);
   job.finally(()=>{cache.clear();clearPageCache();});
   res.status(202).json(status);
 });
 const searchGate=new Map<string,number>();
 app.get("/api/sec-search",async(req,res)=>{
   const id=await requestVisitor(req),q=String(req.query.q||"");
   if(q.length>120)return res.status(400).json({error:{code:"query_too_long",message:"That search is too long. Use up to 120 characters."}});
   const now=Date.now();if(now-(searchGate.get(id)||0)<500)return res.status(429).json({error:{code:"rate_limited",message:"Searching too quickly. Pause a moment and try again."}});
   searchGate.set(id,now);if(searchGate.size>500)searchGate.clear();
   try{res.json(await searchFilers(q));}catch(e){const err=secSearchError(e);res.status(err.status).json(err.body);}
 });
 app.get("/api/storage",async(_req,res)=>{if(managedStorage)await durableGet("system","health");res.json({mode:managedStorage?"managed":"local"});});
 app.get("/api/workspace",async(req,res)=>res.json(await storage.getWorkspace(await requestVisitor(req))));
 app.get("/api/backup",async(req,res)=>{
   res.attachment("filing-watch-workspace.json").json({format:"filing-watch-workspace-v1",exportedAt:new Date().toISOString(),workspace:await storage.getWorkspace(await requestVisitor(req))});
 });
 app.put("/api/workspace",async(req,res)=>{
   const parsed=workspaceStateSchema.safeParse(req.body);
   if(!parsed.success)return res.status(400).json({message:"Invalid workspace settings. Check names, HTTPS source links and numeric thresholds."});
   if(new Set(parsed.data.investors.map(i=>i.id)).size!==parsed.data.investors.length)return res.status(400).json({message:"Duplicate investor IDs are not allowed."});
   const id=await requestVisitor(req),old=await storage.getWorkspace(id);
   const added=parsed.data.investors.filter(i=>!old.investors.some(o=>o.id===i.id)&&i.category==="13F");
   if(added.some(i=>!cikFromUrl(i.url)))return res.status(400).json({message:"New institutional investors require an official SEC URL containing their CIK."});
   const capError=followCapError(old,parsed.data);
   if(capError)return res.status(400).json({message:capError});
   // Restored custom filers are follows too: they reuse the shared copy, or re-import if it went cold.
   const restored=parsed.data.investors.filter(i=>i.category==="13F"&&!i.removed&&!isBuiltinId(i.id)&&old.investors.some(o=>o.id===i.id&&o.removed));
   await hydrateSources(id); // registry must reflect the cloud copy before it is updated
   const result=await storage.putWorkspace(id,parsed.data);
   await syncFollows(id,result);
   cache.clear();clearPageCache();void sweep();
   const toImport=[...added,...restored];
   if(toImport.length)void runRefresh(id,toImport,undefined,true,{reuse:true}).then(({job})=>job.finally(()=>{cache.clear();clearPageCache();})).catch(e=>{
    if(!refreshState(id).running)writeJson(stateFile(id),{running:false,current:"Import needs retry",completed:0,total:toImport.length,finishedAt:new Date().toISOString(),results:toImport.map(i=>({id:i.id,status:"Error",message:(e as Error).message}))});
   });
   return res.json(result);
 });
 return httpServer;
}
