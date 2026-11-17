import type { Express, Request } from "express";
import type { Server } from "node:http";
import { storage } from "./storage";
import { workspaceStateSchema } from "@shared/schema";
import { loadResearch } from "./research";
import { gzipSync } from "node:zlib";
function visitor(req:Request):string{
  const id=req.get("X-Visitor-Id");
  if(id)return id.slice(0,200);
  if(req.hostname==="127.0.0.1"||req.hostname==="localhost")return "local-qa";
  throw Object.assign(new Error("Browser workspace identity unavailable. Open this app in its private preview."),{status:400});
}
export async function registerRoutes(httpServer:Server,app:Express):Promise<Server>{
 const research=loadResearch();
 const researchJson=JSON.stringify(research);
 const researchGzip=gzipSync(researchJson);
 app.get("/api/research",(req,res)=>{
   res.type("application/json").vary("Accept-Encoding");
   if(/\bgzip\b/.test(req.get("Accept-Encoding")||"")){
     res.setHeader("Content-Encoding","gzip");
     res.send(researchGzip);
   }else res.send(researchJson);
 });
 app.get("/api/workspace",(req,res)=>res.json(storage.getWorkspace(visitor(req))));
 app.put("/api/workspace",(req,res)=>{
   const parsed=workspaceStateSchema.safeParse(req.body);
   if(!parsed.success)return res.status(400).json({message:"Invalid workspace settings. Check names, HTTPS source links and numeric thresholds."});
   if(new Set(parsed.data.investors.map(i=>i.id)).size!==parsed.data.investors.length)return res.status(400).json({message:"Duplicate investor IDs are not allowed."});
   return res.json(storage.putWorkspace(visitor(req),parsed.data));
 });
 return httpServer;
}
