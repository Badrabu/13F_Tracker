import fs from "node:fs";
import path from "node:path";
import type { FilingSet, Holding, ResearchData, Move, Coverage, CongressData, CommentaryData } from "@shared/schema";
import { runtime, scopePath, readJson } from "./ingest";

function aggregate(rows:Holding[]){
  const map=new Map<string,Holding>();
  for(const row of rows){
    if(!row.cusip||!Number.isFinite(row.shares)||!Number.isFinite(row.value)||row.shares<0||row.value<0)throw Error("Invalid holding row");
    const prior=map.get(row.cusip);
    map.set(row.cusip,prior?{...prior,shares:prior.shares+row.shares,value:prior.value+row.value}:{...row});
  }
  return map;
}
function cleanName(n:string){return n===n.toUpperCase()?n.toLowerCase().replace(/\b\w/g,s=>s.toUpperCase()):n;}
const normalizedSecurity=(h:Holding)=>`${h.name} ${h.class}`.toLowerCase().replace(/[^a-z0-9]/g,"");
export function loadResearch(visitor?:string):ResearchData {
 const directory=path.resolve("data");
 const sets=fs.readdirSync(directory).filter(n=>n.endsWith(".json")&&n!=="filing-index.json").map(n=>JSON.parse(fs.readFileSync(path.join(directory,n),"utf8")) as FilingSet);
 if(visitor){
  const custom=path.join(scopePath(visitor),"filings");
  if(fs.existsSync(custom))for(const f of fs.readdirSync(custom).filter(n=>n.endsWith(".json")))sets.push(readJson<FilingSet>(path.join(custom,f),null!));
 }
 const moves:Move[]=[],coverage:Coverage[]=[];
 let filingCount=0;
 for(const s of sets){
   const originals=s.docs.filter(d=>!d.amendmentType&&!d.error);
   const amendments=s.docs.filter(d=>!!d.amendmentType&&!d.error);
   const valid=s.docs.every(d=>!d.error&&d.reportedCount===d.parsedCount&&d.parsedCount>0);
   const sourceRows=s.docs.map(d=>({period:d.period,filed:d.filed,url:d.url,amended:!!d.amendmentType}));
   if(!valid){coverage.push({investorId:s.id,status:"Source only",reason:"A filing could not be fully parsed. No comparison has been generated.",filings:sourceRows});continue;}
   filingCount+=s.docs.length;
   const periods=[...new Set(originals.map(d=>d.period))].sort().reverse().slice(0,3);
   if(periods.length<2){coverage.push({investorId:s.id,status:"Source only",reason:"Two complete reporting quarters are unavailable.",filings:sourceRows});continue;}
   const books=periods.map(period=>{
     const base=originals.find(d=>d.period===period)!;
     let rows=base.rows;
     let options=base.optionRows||[];
     let optionsChecked=base.optionRows!==undefined;
     const extras=amendments.filter(d=>d.period===period).sort((a,b)=>a.filed.localeCompare(b.filed));
     for(const a of extras){
       if(a.amendmentType==="RESTATEMENT"){rows=a.rows;options=a.optionRows||[];optionsChecked=a.optionRows!==undefined;}
       else if(a.amendmentType==="NEW HOLDINGS"){rows=[...rows,...a.rows];options=[...options,...a.optionRows||[]];optionsChecked=optionsChecked&&a.optionRows!==undefined;}
       else throw Error("Unsupported amendment type: "+a.amendmentType);
     }
     const holdings=aggregate(rows);
     const names=new Set([...holdings.values()].map(normalizedSecurity));
     const optionTypes=new Map<string,Set<string>>();
     for(const h of options){if(!optionTypes.has(h.cusip))optionTypes.set(h.cusip,new Set());optionTypes.get(h.cusip)!.add(h.option.toLowerCase());}
     return {period,base,holdings,names,optionTypes,optionsChecked,total:[...holdings.values()].reduce((sum,h)=>sum+h.value,0),docs:[base,...extras]};
   });
   const [current,previous,older]=books;
   coverage.push({
     investorId:s.id,status:"Compared",
     reason:`Reporting entity: ${s.name}. Complete row-count checks passed. ${periods.length} quarters imported; non-option SH rows compared.${amendments.length?" Amendments incorporated in filing-date order.":""}${s.id==="ackman"?" Q1 reporting scope differs; multi-quarter pattern labels disabled.":""}`,
     filings:sourceRows,
   });
   const ids=new Set([...current.holdings.keys(),...previous.holdings.keys()]);
   for(const cusip of ids){
     const now=current.holdings.get(cusip),before=previous.holdings.get(cusip),old=older?.holdings.get(cusip);
     const n=now?.shares||0,p=before?.shares||0,o=old?.shares||0;
     if(n===p)continue;
     const kind:Move["kind"]=!p?"New position":!n?"Full exit":n>p?"Addition":"Reduction";
     const weightBefore=previous.total?(before?.value||0)/previous.total*100:0;
     const weightAfter=current.total?(now?.value||0)/current.total*100:0;
     let pattern:string|null=null;
     if(older&&s.id!=="ackman"){
       if(!p&&n&&o)pattern="Re-entry";
       else if(n>p&&p>o&&o>0)pattern="Consecutive additions";
       else if((n-p)*(p-o)<0&&p>0&&o>0)pattern="Direction reversal";
     }
     const security=now||before!;
     const reviewReasons:string[]=[];
     if(n&&p&&now&&before&&now.value&&before.value){
       const ratio=n/p,priceRatio=(now.value/n)/(before.value/p);
       const factors=[2,3,4,5,6,7,8,10,15,20,0.5,1/3,0.25,0.2,0.1];
       if(factors.some(f=>Math.abs(ratio/f-1)<.015)&&Math.abs(ratio*priceRatio-1)<.2)reviewReasons.push("Possible split or corporate action: near-integer share ratio with roughly unchanged reported value. Not independently verified.");
     }
     if(!n||!p){
       const otherBook=!n?current:previous;
       if(otherBook.names.has(normalizedSecurity(security)))reviewReasons.push("Possible identifier change: matching issuer/class appears under another CUSIP. Review before treating as a trade.");
     }
     if(reviewReasons.length)pattern=null;
     const sameOptions=current.optionTypes.get(cusip);
     const optionContext=!current.optionsChecked?"Option rows not yet checked; refresh this source.":sameOptions?.size?`Current filing also reports ${[...sameOptions].join(" and ")} option rows for this CUSIP. A share exit is not an all-exposure exit.`:"No put/call rows for this CUSIP in the current filing. Other exposure may still exist.";
     const sources=books.flatMap(b=>b.docs).map(d=>({label:`${d.period} · ${d.amendmentType?"13F amendment":"13F filing"}`,url:d.url}));
     moves.push({
       id:`${s.id}-${cusip}-${current.period}`,investorId:s.id,company:cleanName(security.name),
       cusip,securityClass:security.class,kind,previous:p,current:n,change:p?(n-p)/p*100:null,
       weightBefore,weightAfter,relevance:Math.max(weightBefore,weightAfter),pattern,
       reviewReasons,optionContext,
       period:current.period,previousPeriod:previous.period,filed:current.base.filed,
       history:[...(s.id==="ackman"?books.slice(0,2):books)].reverse().map(b=>({period:b.period,shares:b.holdings.get(cusip)?.shares||0})),sources,
     });
   }
 }
 const periods=[...new Set(moves.map(m=>m.period))].sort().reverse();
 const period=periods[0]||"",previousPeriod=moves.find(m=>m.period===period)?.previousPeriod||"";
 return {observedAt:sets.map(s=>s.observed_at).sort().reverse()[0]||"",period,previousPeriod,moves,coverage,filingCount,
 congress:readJson<CongressData|undefined>(path.join(runtime,"congress.json"),undefined),
 commentary:readJson<CommentaryData|undefined>(path.join(runtime,"commentary.json"),undefined)};
}
