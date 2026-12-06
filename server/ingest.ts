import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import type { FilingSet,FilingDoc,Holding,Investor,RefreshState,CongressData,CongressTrade,CommentaryData } from "@shared/schema";
import {persistSource,privateScope} from "./durable";
import {runtimeDir,RETAINED_QUARTERS} from "./config";
import {cikFromUrl,builtinIdForCik,readShared,writeShared,recordImport,isTombstone,sharedFilingFile} from "./follows";
import {enqueueImport} from "./importQueue";
export {cikFromUrl};
export const runtime=runtimeDir();
fs.mkdirSync(runtime,{recursive:true});
export const scopePath=(visitor:string)=>path.join(runtime,"visitors",createHash("sha256").update(visitor).digest("hex"));
export function readJson<T>(file:string,fallback:T):T {try{return JSON.parse(fs.readFileSync(file,"utf8"));}catch{return fallback;}}
export function writeJson(file:string,data:unknown){
 fs.mkdirSync(path.dirname(file),{recursive:true});
 const tmp=file+".tmp";fs.writeFileSync(tmp,JSON.stringify(data));fs.renameSync(tmp,file);
}
const allowed=new Set(["www.sec.gov","sec.gov","data.sec.gov","disclosures-clerk.house.gov","michaeljburry.substack.com"]);
// Global pacing: each request reserves the next slot 600ms after the previous one, so concurrent imports
// (up to MAX_CONCURRENT_IMPORTS) never raise the combined SEC request rate.
let nextSlot=0;
let gapMs=600; // Express default, about 1.7 requests per second
export const setRps=(rps:number)=>{gapMs=Math.round(1000/Math.min(8,Math.max(1,rps)));};
let fetcher:typeof fetch=(...a)=>fetch(...a);
/** Test hook: replace the network fetch. */
export const setPublicFetcher=(f:typeof fetch)=>{fetcher=f;};
export const fetchStats={requests:0,retries:0,bytes:0};
/** attempts defaults to 2 so the Express import path stays as it was. The refresh CLI asks for 5. */
export async function getPublic(url:string,opts:{attempts?:number}={}):Promise<Buffer>{
 const attempts=Math.min(8,Math.max(1,opts.attempts??2));
 const slot=Math.max(Date.now(),nextSlot);nextSlot=slot+gapMs;const wait=slot-Date.now();if(wait>0)await new Promise(r=>setTimeout(r,wait));
 for(let attempt=0;attempt<attempts;attempt++){
  let target=url;
  for(let hop=0;hop<4;hop++){
   const u=new URL(target);if(u.protocol!=="https:"||!allowed.has(u.hostname))throw Error("Unsupported source host");
   fetchStats.requests++;
   const r=await fetcher(target,{redirect:"manual",headers:{"User-Agent":"FilingWatch research contact badrdeen.mail@gmail.com","Accept":"*/*"},signal:AbortSignal.timeout(45000)});
   if(r.status>=300&&r.status<400&&r.headers.get("location")){target=new URL(r.headers.get("location")!,target).href;continue;}
   if(r.status===403)throw Error("Source returned HTTP 403; last good data retained");
   if((r.status===429||r.status>=500)&&attempt<attempts-1){
    fetchStats.retries++;
    const retryAfter=Number(r.headers.get("retry-after"));
    const backoff=Number.isFinite(retryAfter)&&retryAfter>0?retryAfter*1000:Math.min(24000,1500*2**attempt);
    await new Promise(x=>setTimeout(x,backoff));break;
   }
   if(!r.ok)throw Error(`Source returned HTTP ${r.status}; last good data retained`);
   if(Number(r.headers.get("content-length"))>64e6)throw Error("Source exceeds safe size limit");
   const b=Buffer.from(await r.arrayBuffer());if(b.length>64e6)throw Error("Source exceeds safe size limit");
   fetchStats.bytes+=b.length;
   return b;
  }
 }
 throw Error("Source unavailable after bounded retry");
}
export const xmlValue=(s:string,t:string)=>s.match(new RegExp("<(?:\\w+:)?"+t+"\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?"+t+">","i"))?.[1].trim().replace(/^<!\[CDATA\[|\]\]>$/g,"").replaceAll("&amp;","&").replaceAll("&quot;",'"').replaceAll("&apos;","'").replaceAll("&lt;","<").replaceAll("&gt;",">")||"";
// SEC: 13F reports filed on or after 2023-01-03 state value in whole dollars; earlier reports used thousands.
// https://www.sec.gov/divisions/investment/13ffaq.htm (FAQ 36, 62)
export const DOLLAR_VALUES_FROM="2023-01-03";
export const valueScaleFor=(filed:string):1|1000=>filed<DOLLAR_VALUES_FROM?1000:1;
export function parseFiling(raw:string,meta:Omit<FilingDoc,"rows"|"reportedCount"|"parsedCount">):FilingDoc{
 const all=[...raw.matchAll(/<(?:\w+:)?infoTable\b[^>]*>([\s\S]*?)<\/(?:\w+:)?infoTable>/gi)].map(a=>({
 name:xmlValue(a[1],"nameOfIssuer"),class:xmlValue(a[1],"titleOfClass"),cusip:xmlValue(a[1],"cusip"),
 shares:Number(xmlValue(a[1],"sshPrnamt")),value:Number(xmlValue(a[1],"value")),
 option:xmlValue(a[1],"putCall"),unit:xmlValue(a[1],"sshPrnamtType"),
 }));
 const count=Number(xmlValue(raw,"tableEntryTotal"));
 if(count!==all.length||!count||all.some(r=>!r.cusip||!Number.isFinite(r.shares)||!Number.isFinite(r.value)))throw Error("Filing row-count/field validation failed; last good comparison retained");
 const rows=all.filter(r=>!r.option&&r.unit==="SH"),optionRows=all.filter(r=>!!r.option&&r.unit==="SH");
 const other=all.filter(r=>r.unit!=="SH");
 // Principal-amount (PRN) rows and anything else that isn't SH are excluded from holdings but counted, and their values are kept for the cover-total check.
 const rowCounts={shares:rows.length,options:optionRows.length,other:other.length};
 const sum=(list:typeof all)=>list.reduce((n,r)=>n+(Number.isFinite(r.value)?r.value:0),0);
 const parsedValue={shares:sum(rows),options:sum(optionRows),other:sum(other)};
 const reportedRaw=xmlValue(raw,"tableValueTotal");
 const reportedValueTotal=reportedRaw!==""&&Number.isFinite(Number(reportedRaw))?Number(reportedRaw):undefined;
 const summed=parsedValue.shares+parsedValue.options+parsedValue.other;
 const valueCheck=reportedValueTotal===undefined?"not_reported" as const:summed===reportedValueTotal?"match" as const:"mismatch" as const;
 return {...meta,amendmentType:xmlValue(raw,"amendmentType"),reportedCount:count,parsedCount:all.length,rows,optionRows,rowCounts,valueScale:valueScaleFor(meta.filed),...(reportedValueTotal===undefined?{}:{reportedValueTotal}),parsedValue,valueCheck};
}
/** Post-import SIC lookups: on in production, off elsewhere; FILING_WATCH_SECTOR_LOOKUP=1 or 0 overrides. */
export const sectorLookupEnabled=()=>process.env.FILING_WATCH_SECTOR_LOOKUP?process.env.FILING_WATCH_SECTOR_LOOKUP==="1":process.env.NODE_ENV==="production";
export type ImportResult={status:"Updated"|"Unchanged";message:string};
/**
 * Import a 13F filer. Built-in funds write data/<id>.json; every other filer writes ONE shared copy keyed by CIK.
 * reuse=true (a new follow) skips EDGAR when a shared copy already exists. Imports go through the global queue,
 * so two viewers following the same CIK at the same time share a single import.
 */
export async function importInvestor(investor:Investor,visitor:string,opts:{reuse?:boolean}={}):Promise<ImportResult>{
 const cik=cikFromUrl(investor.url);if(!cik)throw Error("Use an official SEC source URL containing its CIK");
 const standard=path.resolve("data",investor.id+".json");
 const isStandard=/^[a-z]+$/.test(investor.id)&&fs.existsSync(standard);
 if(!isStandard){
  const builtin=builtinIdForCik(cik);
  if(builtin&&fs.existsSync(path.resolve("data",builtin+".json")))return {status:"Unchanged",message:"Already in the shared starter set; no SEC request needed."};
  const shared=readShared(cik);
  if(opts.reuse&&shared&&shared!=="cold")return {status:"Unchanged",message:`${shared.name}: reused the shared copy; no SEC request needed.`};
 }
 return enqueueImport("cik:"+cik,async()=>{
  try{const result=await importFromEdgar(investor,visitor,cik,isStandard,standard);if(!isStandard)await recordImport(cik,true);return result;}
  catch(e){if(!isStandard)await recordImport(cik,false,(e as Error).message);throw e;}
 });
}
async function importFromEdgar(investor:Investor,visitor:string,cik:string,isStandard:boolean,standard:string):Promise<ImportResult>{
 // Custom filers: start from the shared copy, or a pre-v1.8 per-viewer copy (kept, never deleted).
 const legacy=path.join(scopePath(visitor),"filings",encodeURIComponent(investor.id)+".json");
 const sharedRaw=isStandard?null:readJson<FilingSet|null>(sharedFilingFile(cik),null);
 const previous=isStandard?readJson<FilingSet|null>(standard,null):(sharedRaw&&!isTombstone(sharedRaw)?sharedRaw:readJson<FilingSet|null>(legacy,null));
 if(isStandard&&previous&&String(Number(previous.cik))!==cik)throw Error("Built-in source CIK does not match the registered reporting entity");
 const submissions=JSON.parse((await getPublic(`https://data.sec.gov/submissions/CIK${cik.padStart(10,"0")}.json`)).toString());
 let recent=submissions.filings?.recent;if(!recent)throw Error("SEC submissions response was incomplete");
 function entries(r:any){return (r.accessionNumber||[]).map((a:string,i:number)=>({accession:a,form:r.form[i],period:r.reportDate[i],filed:r.filingDate[i]})).filter((d:any)=>["13F-HR","13F-HR/A"].includes(d.form)&&/^\d{4}-\d\d-\d\d$/.test(d.period));}
 let docs=entries(recent);
 for(const archive of (submissions.filings?.files||[]).slice(0,3)){
  if(new Set(docs.filter((d:any)=>d.form==="13F-HR").map((d:any)=>d.period)).size>=RETAINED_QUARTERS)break;
  if(!/^[\w-]+\.json$/.test(archive.name))continue;
  docs.push(...entries(JSON.parse((await getPublic("https://data.sec.gov/submissions/"+archive.name)).toString())));
 }
 const periods=[...new Set<string>(docs.filter((d:any)=>d.form==="13F-HR").map((d:any)=>d.period))].sort().reverse().slice(0,RETAINED_QUARTERS);
 if(periods.length<2)throw Error("Fewer than two reported quarters available; no comparison invented");
 const selected=docs.filter((d:any)=>periods.includes(d.period)).sort((a:any,b:any)=>a.filed.localeCompare(b.filed));
 const imported:FilingDoc[]=[];
 for(const d of selected){
  const cached=previous?.docs.find(c=>c.accession===d.accession&&!c.error&&c.optionRows);
  if(cached){imported.push(cached);continue;}
  const url=`https://www.sec.gov/Archives/edgar/data/${cik}/${d.accession.replaceAll("-","")}/${d.accession}.txt`;
  imported.push(parseFiling((await getPublic(url)).toString(),{accession:d.accession,period:d.period,filed:d.filed,url}));
 }
 const set:FilingSet={id:isStandard?investor.id:`cik-${cik}`,cik,name:submissions.name,observed_at:new Date().toISOString(),docs:imported};
 const changed=JSON.stringify(previous?.docs)!==JSON.stringify(imported);
 if(previous&&changed)writeJson(path.join(runtime,"filing-backups",`${isStandard?investor.id:"cik-"+cik}-${Date.now()}.json`),previous);
 if(isStandard){await persistSource("public","filing:"+investor.id,set);writeJson(standard,set);}
 else await writeShared(cik,set);
 if(changed||!previous){const {writeDeltaFor}=await import("./delta");writeDeltaFor(set);}
 // Sector SIC lookup for the new CUSIPs runs after the import, in the background, through the same queue and pacing.
 if(!isStandard&&sectorLookupEnabled())void import("./sectors").then(m=>enqueueImport("sectors:"+cik,()=>m.lookupAfterImport(set,getPublic))).catch(e=>console.error("sector lookup failed:",(e as Error).message));
 return {status:changed?"Updated" as const:"Unchanged" as const,message:`${submissions.name}: ${imported.length} complete documents; latest period ${periods[0]}. Options retained as context.`};
}
function isoDate(date:string){const [m,d,y]=date.split("/");return `${y.length===2?"20"+y:y}-${m.padStart(2,"0")}-${d.padStart(2,"0")}`;}
export function parseCongress(text:string,base:{investorId:string;reportId:string;filed:string;url:string}):CongressTrade[]{
 text=text.replaceAll("\f","").replace(/^[ \t]*ID[ \t]+Owner[^\n]*\n/gm,"").replace(/^[ \t]*(?:Type[ \t]+Date|Gains >|\$200\?)[^\n]*\n/gm,"");
 const start=/^[ \t]*(SP|DC|JT)[ \t]{2,}(.+?)[ \t]+(P|S(?:[ \t]+\(partial\)|[ \t]+\(full\))?|E)[ \t]{2,}(\d{2}\/\d{2}\/\d{4})[ \t]+(\d{2}\/\d{2}\/\d{4})[ \t]+(\$[\d,.]+[ \t]*-?)/gm;
 const hits=[...text.matchAll(start)],rows:CongressTrade[]=[];
 for(let i=0;i<hits.length;i++){
  const h=hits[i],block=text.slice(h.index!,hits[i+1]?.index??text.length);
  const headerPart=block.split(/\n\s*F\s+S\s*:/)[0];
  const amount=headerPart.match(/\$[\d,.]+/g)||[];
  if(!amount.length)continue;
  const continuation=headerPart.split("\n").slice(1).map(l=>l.replace(/\$[\d,.]+/g,"").trim()).filter(Boolean).join(" ");
  const asset=(h[2]+" "+continuation).replace(/\s+/g," ").trim();
  const detail=block.match(/\n\s*D\s*:\s*([\s\S]*?)(?=\n\s*\*|\n\s*I\s{2}|\n\s*C\s{2}|$)/)?.[1]?.replace(/\s+/g," ").trim()||"";
  rows.push({...base,id:`${base.investorId}-${base.reportId}-${i}`,asset,ticker:asset.match(/\(([A-Z.-]{1,10})\)/)?.[1]||"",owner:{SP:"Spouse",DC:"Dependent child",JT:"Joint"}[h[1]]!,direction:h[3].startsWith("P")?"Purchase":h[3].startsWith("S")?(h[3].includes("partial")?"Sale (partial)":h[3].includes("full")?"Sale (full)":"Sale"):"Exchange",tradeDate:isoDate(h[4]),amount:amount.length>=2?`${amount[0]} – ${amount[1]}`:amount[0]!,details:detail});
 }
 return rows;
}
export async function importCongress():Promise<{status:"Updated"|"Unchanged";message:string}>{
 const file=path.join(runtime,"congress.json"),old=readJson<CongressData|null>(file,null);
 const year=new Date().getUTCFullYear();
 const index=(await getPublic(`https://disclosures-clerk.house.gov/public_disc/financial-pdfs/${year}FD.xml`)).toString();
 const members=[...index.matchAll(/<Member>([\s\S]*?)<\/Member>/g)].map(m=>({last:xmlValue(m[1],"Last"),first:xmlValue(m[1],"First"),type:xmlValue(m[1],"FilingType"),filed:isoDate(xmlValue(m[1],"FilingDate")||"1/1/1900"),id:xmlValue(m[1],"DocID")}));
 const result:CongressData={checkedAt:new Date().toISOString(),trades:[],reports:[],parserVersion:2};
 for(const [investorId,last,first] of [["pelosi","Pelosi","Nancy"],["khanna","Khanna","Rohit"]]){
  const reports=members.filter(m=>m.last===last&&m.first===first&&m.type==="P").sort((a,b)=>b.filed.localeCompare(a.filed)).slice(0,6);
  for(const r of reports){
   const url=`https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/${year}/${r.id}.pdf`;
   const base={investorId,reportId:r.id,filed:r.filed,url};
   const cached=old?.reports.find(x=>x.reportId===r.id);
   if(cached&&old?.parserVersion===2&&cached.status==="Parsed"){result.reports.push(cached);result.trades.push(...old!.trades.filter(t=>t.reportId===r.id));continue;}
   try{
    const pdf=await getPublic(url);
    const extraction=spawnSync("pdftotext",["-layout","-","-"],{input:pdf,maxBuffer:20e6,timeout:30000});
    const text=extraction.stdout?.toString()||"";
    if(extraction.status!==0)throw Error("PDF extraction failed");
    const rows=parseCongress(text,base);
    const expected=[...text.matchAll(/\d\d\/\d\d\/\d{4}\s+\d\d\/\d\d\/\d{4}/g)].length;
    const complete=rows.length>0&&rows.length===expected;
    result.trades.push(...rows);
    result.reports.push({...base,status:complete?"Parsed":"Needs review",rows:rows.length,reason:complete?undefined:text.trim().length<50?"Scanned PDF: no text layer. Transaction and amount columns require reviewed OCR.":`Partial extraction: ${rows.length} rows imported; ${expected} date-pair rows detected. Review original PDF.`});
   }catch(e){const retained=old?.trades.filter(t=>t.reportId===r.id)||[];result.trades.push(...retained);result.reports.push({...base,status:"Needs review",rows:retained.length,reason:`${(e as Error).message}. ${retained.length} previously parsed transactions retained.`});}
  }
 }
 if(!result.reports.length)throw Error("No matching official PTR records found; last good data retained");
 await persistSource("public","congress",result);
 writeJson(file,result);
 return {status:JSON.stringify(old?.reports)===JSON.stringify(result.reports)?"Unchanged":"Updated",message:`${result.trades.length} parsed transactions; ${result.reports.filter(r=>r.status==="Needs review").length} reports need review. Latest six current-year PTRs per person.`};
}
export async function importCommentary(){
 const xml=(await getPublic("https://michaeljburry.substack.com/feed")).toString();
 const items=[...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0,12).map(m=>({id:xmlValue(m[1],"guid")||xmlValue(m[1],"link"),title:xmlValue(m[1],"title"),published:xmlValue(m[1],"pubDate"),url:xmlValue(m[1],"link")})).filter(i=>i.title&&i.url.startsWith("https://michaeljburry.substack.com/"));
 if(!items.length)throw Error("Public commentary feed unavailable; no holdings inferred");
 const file=path.join(runtime,"commentary.json"),old=readJson<CommentaryData|null>(file,null);
 const content={checkedAt:new Date().toISOString(),items};
 await persistSource("public","commentary",content);
 writeJson(file,content);
 return {status:JSON.stringify(old?.items)===JSON.stringify(items)?"Unchanged" as const:"Updated" as const,message:`${items.length} public article titles linked. No paywalled content or holdings inference.`};
}
// One refresh per viewer at a time; different viewers run side by side through the shared import queue.
const activeRefresh=new Map<string,Promise<void>>();
export const stateFile=(visitor:string)=>path.join(scopePath(visitor),"refresh.json");
export const refreshState=(visitor:string)=>readJson<RefreshState>(stateFile(visitor),{running:false,current:"Not checked yet",completed:0,total:0,results:[]});
export function recoverInterruptedRefreshes(){
 const root=path.join(runtime,"visitors");
 if(!fs.existsSync(root))return;
 for(const name of fs.readdirSync(root)){
  const file=path.join(root,name,"refresh.json"),s=readJson<RefreshState|null>(file,null);
  if(s?.running)writeJson(file,{...s,running:false,current:"Interrupted; retry available",finishedAt:new Date().toISOString(),results:[...s.results,{id:"refresh",status:"Error",message:"Server restarted before this check finished. Existing source data was retained; refresh again."}]});
 }
}
export async function runRefresh(visitor:string,investors:Investor[],onlyId?:string,queue=false,opts:{reuse?:boolean}={}){
 while(queue&&activeRefresh.has(visitor))await activeRefresh.get(visitor);
 if(activeRefresh.has(visitor))throw Object.assign(Error("A source refresh is already running. Retry after it finishes."),{status:409});
 const selected=investors.filter(i=>!i.removed&&!i.paused&&(!onlyId||i.id===onlyId));
 const tasks=selected.filter(i=>i.category==="13F").map(i=>({id:i.id,label:i.name,run:()=>importInvestor(i,visitor,opts)}));
 if(selected.some(i=>i.id==="pelosi"||i.id==="khanna"))tasks.push({id:"congress",label:"Household disclosures",run:()=>enqueueImport("congress",importCongress)});
 if(selected.some(i=>i.id==="burry"))tasks.push({id:"burry",label:"Michael Burry commentary",run:()=>enqueueImport("commentary",importCommentary)});
 const status:RefreshState={running:true,startedAt:new Date().toISOString(),current:"Starting",completed:0,total:tasks.length,results:[]};
 writeJson(stateFile(visitor),status);
 const job=(async()=>{await null;/* register the lock before any work, even with zero tasks */try{
  for(const t of tasks){status.current=t.label;writeJson(stateFile(visitor),status);
   try{status.results.push({id:t.id,...await t.run()});}catch(e){status.results.push({id:t.id,status:"Error",message:(e as Error).message});}
   status.completed++;writeJson(stateFile(visitor),status);
  }
 }finally{status.running=false;status.finishedAt=new Date().toISOString();status.current="Finished";writeJson(stateFile(visitor),status);activeRefresh.delete(visitor);}})();
 activeRefresh.set(visitor,job);
 return {status,job};
}
