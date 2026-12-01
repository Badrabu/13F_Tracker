import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import type { FilingSet,FilingDoc,Holding,Investor,RefreshState,CongressData,CongressTrade,CommentaryData } from "@shared/schema";
import {persistSource,privateScope} from "./durable";
export const runtime=path.resolve("runtime");
fs.mkdirSync(runtime,{recursive:true});
export const scopePath=(visitor:string)=>path.join(runtime,"visitors",createHash("sha256").update(visitor).digest("hex"));
export function readJson<T>(file:string,fallback:T):T {try{return JSON.parse(fs.readFileSync(file,"utf8"));}catch{return fallback;}}
export function writeJson(file:string,data:unknown){
 fs.mkdirSync(path.dirname(file),{recursive:true});
 const tmp=file+".tmp";fs.writeFileSync(tmp,JSON.stringify(data));fs.renameSync(tmp,file);
}
export function cikFromUrl(input:string){
 try{const u=new URL(input);if(!["sec.gov","www.sec.gov","data.sec.gov"].includes(u.hostname)||u.protocol!=="https:")return null;
 const raw=u.searchParams.get("CIK")||u.searchParams.get("cik")||u.pathname.match(/\/data\/(\d+)\//)?.[1]||u.pathname.match(/CIK(\d+)\.json/)?.[1];
 return raw&&/^\d{1,10}$/.test(raw)?String(Number(raw)):null;}catch{return null;}
}
const allowed=new Set(["www.sec.gov","sec.gov","data.sec.gov","disclosures-clerk.house.gov","michaeljburry.substack.com"]);
let lastRequest=0;
export async function getPublic(url:string):Promise<Buffer>{
 const wait=Math.max(0,600-(Date.now()-lastRequest));if(wait)await new Promise(r=>setTimeout(r,wait));lastRequest=Date.now();
 for(let attempt=0;attempt<2;attempt++){
  let target=url;
  for(let hop=0;hop<4;hop++){
   const u=new URL(target);if(u.protocol!=="https:"||!allowed.has(u.hostname))throw Error("Unsupported source host");
   const r=await fetch(target,{redirect:"manual",headers:{"User-Agent":"FilingWatch research contact badrdeen.mail@gmail.com","Accept":"*/*"},signal:AbortSignal.timeout(45000)});
   if(r.status>=300&&r.status<400&&r.headers.get("location")){target=new URL(r.headers.get("location")!,target).href;continue;}
   if((r.status===429||r.status>=500)&&attempt===0){await new Promise(r=>setTimeout(r,1500));break;}
   if(!r.ok)throw Error(`Source returned HTTP ${r.status}; last good data retained`);
   if(Number(r.headers.get("content-length"))>64e6)throw Error("Source exceeds safe size limit");
   const b=Buffer.from(await r.arrayBuffer());if(b.length>64e6)throw Error("Source exceeds safe size limit");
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
 // Principal-amount (PRN) rows and anything else that isn't SH are excluded but counted.
 const rowCounts={shares:rows.length,options:optionRows.length,other:all.length-rows.length-optionRows.length};
 return {...meta,amendmentType:xmlValue(raw,"amendmentType"),reportedCount:count,parsedCount:all.length,rows,optionRows,rowCounts,valueScale:valueScaleFor(meta.filed)};
}
export async function importInvestor(investor:Investor,visitor:string){
 const cik=cikFromUrl(investor.url);if(!cik)throw Error("Use an official SEC source URL containing its CIK");
 const standard=path.resolve("data",investor.id+".json");
 const isStandard=/^[a-z]+$/.test(investor.id)&&fs.existsSync(standard);
 const file=isStandard?standard:path.join(scopePath(visitor),"filings",encodeURIComponent(investor.id)+".json");
 const previous=readJson<FilingSet|null>(file,null);
 if(isStandard&&previous&&String(Number(previous.cik))!==cik)throw Error("Built-in source CIK does not match the registered reporting entity");
 const submissions=JSON.parse((await getPublic(`https://data.sec.gov/submissions/CIK${cik.padStart(10,"0")}.json`)).toString());
 let recent=submissions.filings?.recent;if(!recent)throw Error("SEC submissions response was incomplete");
 function entries(r:any){return (r.accessionNumber||[]).map((a:string,i:number)=>({accession:a,form:r.form[i],period:r.reportDate[i],filed:r.filingDate[i]})).filter((d:any)=>["13F-HR","13F-HR/A"].includes(d.form)&&/^\d{4}-\d\d-\d\d$/.test(d.period));}
 let docs=entries(recent);
 for(const archive of (submissions.filings?.files||[]).slice(0,3)){
  if(new Set(docs.filter((d:any)=>d.form==="13F-HR").map((d:any)=>d.period)).size>=3)break;
  if(!/^[\w-]+\.json$/.test(archive.name))continue;
  docs.push(...entries(JSON.parse((await getPublic("https://data.sec.gov/submissions/"+archive.name)).toString())));
 }
 const periods=[...new Set<string>(docs.filter((d:any)=>d.form==="13F-HR").map((d:any)=>d.period))].sort().reverse().slice(0,3);
 if(periods.length<2)throw Error("Fewer than two reported quarters available; no comparison invented");
 const selected=docs.filter((d:any)=>periods.includes(d.period)).sort((a:any,b:any)=>a.filed.localeCompare(b.filed));
 const imported:FilingDoc[]=[];
 for(const d of selected){
  const cached=previous?.docs.find(c=>c.accession===d.accession&&!c.error&&c.optionRows);
  if(cached){imported.push(cached);continue;}
  const url=`https://www.sec.gov/Archives/edgar/data/${cik}/${d.accession.replaceAll("-","")}/${d.accession}.txt`;
  imported.push(parseFiling((await getPublic(url)).toString(),{accession:d.accession,period:d.period,filed:d.filed,url}));
 }
 const set:FilingSet={id:investor.id,cik,name:submissions.name,observed_at:new Date().toISOString(),docs:imported};
 const changed=JSON.stringify(previous?.docs)!==JSON.stringify(imported);
 if(previous&&changed)writeJson(path.join(runtime,"filing-backups",`${investor.id}-${Date.now()}.json`),previous);
 await persistSource(isStandard?"public":privateScope(visitor),"filing:"+investor.id,set);
 writeJson(file,set);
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
let active=false;
let activeDone:Promise<void>|null=null;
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
export async function runRefresh(visitor:string,investors:Investor[],onlyId?:string,queue=false){
 while(active&&queue&&activeDone)await activeDone;
 if(active)throw Object.assign(Error("A source refresh is already running. Retry after it finishes."),{status:409});
 active=true;
 const selected=investors.filter(i=>!i.removed&&!i.paused&&(!onlyId||i.id===onlyId));
 const tasks=selected.filter(i=>i.category==="13F").map(i=>({id:i.id,label:i.name,run:()=>importInvestor(i,visitor)}));
 if(selected.some(i=>i.id==="pelosi"||i.id==="khanna"))tasks.push({id:"congress",label:"Household disclosures",run:importCongress});
 if(selected.some(i=>i.id==="burry"))tasks.push({id:"burry",label:"Michael Burry commentary",run:importCommentary});
 const status:RefreshState={running:true,startedAt:new Date().toISOString(),current:"Starting",completed:0,total:tasks.length,results:[]};
 writeJson(stateFile(visitor),status);
 const job=(async()=>{try{
  for(const t of tasks){status.current=t.label;writeJson(stateFile(visitor),status);
   try{status.results.push({id:t.id,...await t.run()});}catch(e){status.results.push({id:t.id,status:"Error",message:(e as Error).message});}
   status.completed++;writeJson(stateFile(visitor),status);
  }
 }finally{status.running=false;status.finishedAt=new Date().toISOString();status.current="Finished";writeJson(stateFile(visitor),status);active=false;}})();
 activeDone=job;
 return {status,job};
}
