import fs from "node:fs";
import path from "node:path";
import type { FilingSet, FilingDoc, Holding, ResearchData, Move, Coverage } from "@shared/schema";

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
export function loadResearch():ResearchData {
 const directory=path.resolve("data");
 const sets=fs.readdirSync(directory).filter(n=>n.endsWith(".json")&&n!=="filing-index.json").map(n=>JSON.parse(fs.readFileSync(path.join(directory,n),"utf8")) as FilingSet);
 const moves:Move[]=[],coverage:Coverage[]=[];
 let filingCount=0;
 for(const s of sets){
   const originals=s.docs.filter(d=>!d.amendmentType&&!d.error);
   const amendments=s.docs.filter(d=>!!d.amendmentType&&!d.error);
   const valid=s.docs.every(d=>!d.error&&d.reportedCount===d.parsedCount&&d.parsedCount>0);
   const sourceRows=s.docs.map(d=>({period:d.period,filed:d.filed,url:d.url,amended:!!d.amendmentType}));
   if(!valid){coverage.push({investorId:s.id,status:"Source only",reason:"A filing could not be fully parsed. No comparison has been generated.",filings:sourceRows});continue;}
   filingCount+=s.docs.length;
   const periods=originals.map(d=>d.period).sort().reverse();
   if(periods[0]!=="2026-09-30"||periods[1]!=="2026-06-30"){coverage.push({investorId:s.id,status:"Source only",reason:"Comparable current-quarter filings are unavailable.",filings:sourceRows});continue;}
   const books=periods.map(period=>{
     const base=originals.find(d=>d.period===period)!;
     let rows=base.rows;
     const extras=amendments.filter(d=>d.period===period).sort((a,b)=>a.filed.localeCompare(b.filed));
     for(const a of extras){
       if(a.amendmentType==="RESTATEMENT")rows=a.rows;
       else if(a.amendmentType==="NEW HOLDINGS")rows=[...rows,...a.rows];
       else throw Error("Unsupported amendment type: "+a.amendmentType);
     }
     const holdings=aggregate(rows);
     return {period,base,holdings,total:[...holdings.values()].reduce((sum,h)=>sum+h.value,0),docs:[base,...extras]};
   });
   const [current,previous,older]=books;
   coverage.push({
     investorId:s.id,status:"Compared",
     reason:`Complete row-count checks passed. ${periods.length} quarters imported; non-option SH rows compared.${amendments.length?" Amendments incorporated in filing-date order.":""}${s.id==="ackman"?" Q1 reporting scope differs; multi-quarter pattern labels disabled.":""}`,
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
     const sources=books.flatMap(b=>b.docs).map(d=>({label:`${d.period} · ${d.amendmentType?"13F amendment":"13F filing"}`,url:d.url}));
     moves.push({
       id:`${s.id}-${cusip}-${current.period}`,investorId:s.id,company:cleanName(security.name),
       cusip,securityClass:security.class,kind,previous:p,current:n,change:p?(n-p)/p*100:null,
       weightBefore,weightAfter,relevance:Math.max(weightBefore,weightAfter),pattern,
       period:current.period,previousPeriod:previous.period,filed:current.base.filed,
       history:[...(s.id==="ackman"?books.slice(0,2):books)].reverse().map(b=>({period:b.period,shares:b.holdings.get(cusip)?.shares||0})),sources,
     });
   }
 }
 return {observedAt:"2026-11-17",period:"2026-09-30",previousPeriod:"2026-06-30",moves,coverage,filingCount};
}
