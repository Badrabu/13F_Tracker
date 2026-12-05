import fs from "node:fs";
import path from "node:path";
import type { FilingSet, Holding, ResearchData, Move, Coverage, CongressData, CommentaryData, OptionBook, OptionMove, ReadoutData, Exposure } from "@shared/schema";
import { runtime, scopePath, readJson, valueScaleFor } from "./ingest";
import { RETAINED_QUARTERS, COLD_AFTER_DAYS } from "./config";
import { readRegistry, readShared } from "./follows";
import { tradingFlow } from "@shared/delta";
import { labelIssuer } from "./issuers";
export { RETAINED_QUARTERS };
import type { FilingDoc, RowCounts } from "@shared/schema";
export const docScale=(d:FilingDoc)=>d.valueScale??valueScaleFor(d.filed);
// Stored files written before rowCounts existed: derive the same breakdown from the stored rows.
export const docRows=(d:FilingDoc):RowCounts=>d.rowCounts??{shares:d.rows.length,options:(d.optionRows||[]).length,other:Math.max(0,d.parsedCount-d.rows.length-(d.optionRows||[]).length)};
const inDollars=(d:FilingDoc,rows:Holding[])=>{const k=docScale(d);return k===1?rows:rows.map(r=>({...r,value:r.value*k}));};

function aggregate(rows:Holding[]){
  const map=new Map<string,Holding>();
  for(const row of rows){
    if(!row.cusip||!Number.isFinite(row.shares)||!Number.isFinite(row.value)||row.shares<0||row.value<0)throw Error("Invalid holding row");
    const prior=map.get(row.cusip);
    map.set(row.cusip,prior?{...prior,shares:prior.shares+row.shares,value:prior.value+row.value}:{...row});
  }
  return map;
}
export function cleanName(n:string){return n===n.toUpperCase()?n.toLowerCase().replace(/\b\w/g,s=>s.toUpperCase()):n;}
const normalizedSecurity=(h:Holding)=>`${h.name} ${h.class}`.toLowerCase().replace(/[^a-z0-9]/g,"");
// Label rules. These are descriptions of reported numbers, not inferred intent.
export const TRIM_MAX_CUT=30; // a cut under 30% of the share position (position remains) is a "Trim"
export const COMPARABLE_CALLS=0.5; // calls added >= 50% of shares exited counts as "comparable"
export function shareLabel(kind:Move["kind"],p:number,n:number,weightAfter:number,rank:number|undefined,callsBefore:number,callsAfter:number,highVolume:boolean):string{
 if(kind==="Full exit"&&callsAfter>0&&!highVolume){
  return callsAfter-callsBefore>=COMPARABLE_CALLS*p?"Shares exited; calls increased by a comparable amount":"Shares exited; calls still reported";
 }
 if(kind==="Reduction"){
  const cut=(p-n)/p*100,tail=`still ${weightAfter.toFixed(1)}% / #${rank||"–"}`;
  return cut<TRIM_MAX_CUT?`Trim (${tail} holding)`:`Reduction (${tail})`;
 }
 return kind;
}
export function optionLabel(type:"Call"|"Put",before:number,now:number,sharesBefore:number,sharesAfter:number,otherNow:number,highVolume:boolean):string{
 const exited=sharesBefore>0&&sharesAfter===0&&!highVolume;
 if(type==="Call")return !before?(exited?"Calls added; shares exited":"Calls added"):!now?(sharesAfter>0?"Calls closed / shares kept":"Calls closed"):now>before?(exited?"Calls increased; shares exited":"Calls increased"):"Calls reduced";
 return !before?(sharesAfter>0||otherNow>0?"Puts added (shares or calls also reported)":"Puts added"):!now?"Puts closed":now>before?"Puts increased":"Puts reduced";
}
const quarterName=(p:string)=>`Q${Math.ceil(Number(p.slice(5,7))/3)} ${p.slice(0,4)}`;
/**
 * opts.custom: the viewer's followed custom 13F filers ({id, cik}). Each resolves to the ONE shared copy for that CIK
 * (falling back to a pre-v1.8 per-viewer copy). Without opts.custom, the viewer's legacy folder is read as before.
 */
type LoadOpts={period?:string;active?:string[];custom?:{id:string;cik:string}[]};
/** Reads the viewer's filing sets: seed filers plus followed custom filers (shared copy per CIK). */
export function loadSets(visitor?:string,dataDir="data",opts:LoadOpts={}){
 const directory=path.resolve(dataDir);
 const extra:Coverage[]=[],importErrors=new Map<string,string>();
 const skip=new Set(["filing-index.json","issuer-names.json","sec-tickers.json","congress.json","commentary.json","meta.json","ticker-map.json"]);
 const sets=fs.readdirSync(directory).filter(n=>n.endsWith(".json")&&!skip.has(n)&&!n.startsWith("sector-")).map(n=>JSON.parse(fs.readFileSync(path.join(directory,n),"utf8")) as FilingSet);
 if(visitor){
  const custom=path.join(scopePath(visitor),"filings");
  if(opts.custom){
   const registry=readRegistry();
   for(const f of opts.custom){
    const e=registry.filers[f.cik];
    let shared=readShared(f.cik);
    if(shared===undefined)shared=readJson<FilingSet|undefined>(path.join(custom,encodeURIComponent(f.id)+".json"),undefined);
    const failedAfter=(since?:string)=>!!e?.lastError&&!!e.lastAttemptAt&&(!since||e.lastAttemptAt>since);
    if(shared==="cold"){
     extra.push(failedAfter(e?.coldAt)
      ?{investorId:f.id,status:"Import failed",reason:`Fetching this filer again from SEC EDGAR didn't finish: ${e!.lastError} Refresh to retry.`,filings:[],importError:e!.lastError}
      :{investorId:f.id,status:"Cold",reason:`Nobody followed this filer for ${COLD_AFTER_DAYS} days, so its filings were cleared from the shared cache. Refresh to fetch them again from SEC EDGAR.`,filings:[]});
     continue;
    }
    if(!shared){
     if(failedAfter())extra.push({investorId:f.id,status:"Import failed",reason:`The SEC EDGAR import didn't finish: ${e!.lastError} Refresh to retry.`,filings:[],importError:e!.lastError});
     continue;
    }
    sets.push({...shared,id:f.id});
    if(failedAfter(e?.lastImportAt))importErrors.set(f.id,e!.lastError!);
   }
  }else if(fs.existsSync(custom))for(const f of fs.readdirSync(custom).filter(n=>n.endsWith(".json")))sets.push(readJson<FilingSet>(path.join(custom,f),null!));
 }
 return {sets,extra,importErrors};
}
/** Pass 1: every retained quarter's book per filer (only the latest RETAINED_QUARTERS). Used by research, Dossier and Name Check. */
export function prepareBooks(sets:FilingSet[]){
 return sets.map(s=>{
   const originals=s.docs.filter(d=>!d.amendmentType&&!d.error);
   const amendments=s.docs.filter(d=>!!d.amendmentType&&!d.error);
   const valid=s.docs.every(d=>!d.error&&d.reportedCount===d.parsedCount&&d.parsedCount>0);
   const sourceRows=s.docs.map(d=>({period:d.period,filed:d.filed,url:d.url,amended:!!d.amendmentType,rows:docRows(d),valueScale:docScale(d)}));
   if(!valid)return {s,sourceRows,error:"A filing could not be fully parsed. No comparison has been generated."};
   const periods=[...new Set(originals.map(d=>d.period))].sort().reverse().slice(0,RETAINED_QUARTERS);
   if(periods.length<2)return {s,sourceRows,error:"Two complete reporting quarters are unavailable."};
   const books=periods.map(period=>{
     const base=originals.find(d=>d.period===period)!;
     let rows=inDollars(base,base.rows);
     let options=inDollars(base,base.optionRows||[]);
     let optionsChecked=base.optionRows!==undefined;
     const extras=amendments.filter(d=>d.period===period).sort((a,b)=>a.filed.localeCompare(b.filed));
     for(const a of extras){
       if(a.amendmentType==="RESTATEMENT"){rows=inDollars(a,a.rows);options=inDollars(a,a.optionRows||[]);optionsChecked=a.optionRows!==undefined;}
       else if(a.amendmentType==="NEW HOLDINGS"){rows=[...rows,...inDollars(a,a.rows)];options=[...options,...inDollars(a,a.optionRows||[])];optionsChecked=optionsChecked&&a.optionRows!==undefined;}
       else throw Error("Unsupported amendment type: "+a.amendmentType);
     }
     const holdings=aggregate(rows);
     const names=new Set([...holdings.values()].map(normalizedSecurity));
     const optionTypes=new Map<string,Set<string>>();
     for(const h of options){if(!optionTypes.has(h.cusip))optionTypes.set(h.cusip,new Set());optionTypes.get(h.cusip)!.add(h.option.toLowerCase());}
     const optionAgg=new Map<string,{name:string;shares:number;value:number}>();
     for(const h of options){const t=/put/i.test(h.option)?"Put":"Call";const k=`${h.cusip}|${t}`;const o=optionAgg.get(k);optionAgg.set(k,o?{...o,shares:o.shares+h.shares,value:o.value+h.value}:{name:h.name,shares:h.shares,value:h.value});}
     const rank=new Map([...holdings.values()].sort((a,b)=>b.value-a.value).map((h,i)=>[h.cusip,i+1]));
     return {period,base,holdings,names,optionTypes,optionsChecked,optionAgg,optionLines:options.length,rank,total:[...holdings.values()].reduce((sum,h)=>sum+h.value,0),docs:[base,...extras]};
   });
   return {s,sourceRows,periods,books,amendments};
 });
}
export type Prepared=ReturnType<typeof prepareBooks>[number];
export type Book=NonNullable<Prepared["books"]>[number];
/** Flags a share change that may be a split or an identifier change rather than a trade. Shared by The Moves and the holdings delta. */
export function reviewReasonsFor(cusip:string,current:Book,previous:Book):string[]{
 const now=current.holdings.get(cusip),before=previous.holdings.get(cusip);
 const n=now?.shares||0,p=before?.shares||0;
 const reasons:string[]=[];
 if(n===p)return reasons;
 if(n&&p&&now&&before&&now.value&&before.value){
   const ratio=n/p,priceRatio=(now.value/n)/(before.value/p);
   const factors=[2,3,4,5,6,7,8,10,15,20,0.5,1/3,0.25,0.2,0.1];
   if(factors.some(f=>Math.abs(ratio/f-1)<.015)&&Math.abs(ratio*priceRatio-1)<.2)reasons.push("Possible split or corporate action: near-integer share ratio with roughly unchanged reported value. Not independently verified.");
 }
 if(!n||!p){
   const otherBook=!n?current:previous;
   if(otherBook.names.has(normalizedSecurity((now||before)!)))reasons.push("Possible identifier change: matching issuer/class appears under another CUSIP. Review before treating as a trade.");
 }
 return reasons;
}
/** The Moves refuses this pair: Pershing Square's Q1 reporting scope differs from later quarters. */
export const skippedPair=(id:string,previousPeriod:string)=>id==="ackman"&&previousPeriod.endsWith("-03-31")
 ?"Q1 reporting scope differs from later quarters, so a Q2 vs Q1 comparison would be misleading. No comparison generated for this period.":undefined;
/** Comparison periods: the newer quarter of each adjacent pair still on disk. Same rule for every view. */
export function selectPeriod(prepared:Prepared[],requested?:string,active?:string[]){
 const comparable=(x:Prepared)=>x.periods?x.periods.slice(0,-1):[];
 const periodsAvailable=[...new Set(prepared.flatMap(comparable))].sort().reverse();
 const activePrepared=active?.length?prepared.filter(x=>active.includes(x.s.id)):prepared;
 const defaultPeriod=[...new Set(activePrepared.flatMap(comparable))].sort().reverse()[0]||periodsAvailable[0]||"";
 const selected=requested&&periodsAvailable.includes(requested)?requested:defaultPeriod;
 return {periodsAvailable,defaultPeriod,selected};
}
export function loadResearch(visitor?:string,dataDir="data",opts:LoadOpts={}):ResearchData {
 const {period:requested,active}=opts;
 const {sets,extra,importErrors}=loadSets(visitor,dataDir,opts);
 const prepared=prepareBooks(sets);
 const {periodsAvailable,defaultPeriod,selected}=selectPeriod(prepared,requested,active);
 const moves:Move[]=[],coverage:Coverage[]=[],optionBooks:OptionBook[]=[];
 let filingCount=0;
 for(const x of prepared){
   const s=x.s,sourceRows=x.sourceRows;
   if(!x.periods||!x.books){coverage.push({investorId:s.id,status:"Source only",reason:x.error!,filings:sourceRows});continue;}
   filingCount+=s.docs.length;
   const {periods,books,amendments}=x;
   const idx=periods.indexOf(selected);
   if(idx<0||idx===periods.length-1){
     const latest=periods[0];
     if(latest<selected)coverage.push({investorId:s.id,status:"Awaiting filing",comparedThrough:latest,latestPeriod:latest,reason:`Latest complete 13F covers ${quarterName(latest)}. The ${quarterName(selected)} filing isn't in yet; 13Fs are due 45 days after quarter end.`,filings:sourceRows});
     else coverage.push({investorId:s.id,status:"Not retained",comparedThrough:latest,latestPeriod:latest,reason:`Only the latest ${RETAINED_QUARTERS} quarters are kept. ${quarterName(selected)} for this filer is older than what's on disk; older filings are available on SEC EDGAR.`,filings:sourceRows});
     continue;
   }
   const current=books[idx],previous=books[idx+1],older=books[idx+2];
   const skip=skippedPair(s.id,previous.period);
   if(skip){
     coverage.push({investorId:s.id,status:"Source only",comparedThrough:periods[0],latestPeriod:periods[0],reason:skip,filings:sourceRows});
     continue;
   }
   coverage.push({
     investorId:s.id,status:"Compared",comparedThrough:current.period,latestPeriod:periods[0],
     reason:`Reporting entity: ${s.name}. Complete row-count checks passed. ${periods.length} quarters retained; ${quarterName(current.period)} vs ${quarterName(previous.period)} non-option SH rows compared.${amendments.length?" Amendments incorporated in filing-date order.":""}${s.id==="ackman"?" Q1 reporting scope differs; multi-quarter pattern labels disabled.":""}`,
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
     const reviewReasons=reviewReasonsFor(cusip,current,previous);
     if(reviewReasons.length)pattern=null;
     const sameOptions=current.optionTypes.get(cusip);
     const optionContext=!current.optionsChecked?"Option rows not yet checked; refresh this source.":sameOptions?.size?`Current filing also reports ${[...sameOptions].join(" and ")} option rows for this CUSIP. A share exit is not an all-exposure exit.`:"No put/call rows for this CUSIP in the current filing. Other exposure may still exist.";
     const exp=(b:typeof current,sh:number):Exposure=>{const calls=b.optionAgg.get(`${cusip}|Call`)?.shares||0,puts=b.optionAgg.get(`${cusip}|Put`)?.shares||0;return {shares:sh,calls,puts,net:sh+calls-puts};};
     const expNow=exp(current,n),expBefore=exp(previous,p);
     const hasOptions=!!(expNow.calls||expNow.puts||expBefore.calls||expBefore.puts);
     const label=shareLabel(kind,p,n,weightAfter,current.rank.get(cusip),expBefore.calls,expNow.calls,current.optionLines>500);
     const sources=books.slice(idx).flatMap(b=>b.docs).map(d=>({label:`${d.period} · ${d.amendmentType?"13F amendment":"13F filing"}`,url:d.url,rows:docRows(d),valueScale:docScale(d)}));
     moves.push({
       id:`${s.id}-${cusip}-${current.period}`,investorId:s.id,company:labelIssuer(security.name, cusip, security.class),
       cusip,securityClass:security.class,kind,previous:p,current:n,change:p?(n-p)/p*100:null,
       flow:tradingFlow(p,n,before?.value||0,now?.value||0),
       weightBefore,weightAfter,relevance:Math.max(weightBefore,weightAfter),pattern,
       reviewReasons,optionContext,label,exposure:hasOptions?{previous:expBefore,current:expNow}:undefined,
       period:current.period,previousPeriod:previous.period,filed:current.base.filed,
       history:[...(s.id==="ackman"?books.slice(idx,idx+2):books.slice(idx))].reverse().map(b=>({period:b.period,shares:b.holdings.get(cusip)?.shares||0})),sources,
     });
   }
   const highVolume=current.optionLines>500;
   const om:OptionMove[]=[];
   for(const key of new Set([...current.optionAgg.keys(),...previous.optionAgg.keys()])){
     const [cusip,type]=key.split("|") as [string,"Call"|"Put"];
     const a=current.optionAgg.get(key),b=previous.optionAgg.get(key);
     const now=a?.shares||0,before=b?.shares||0;
     if(now===before)continue;
     const sharesAfter=current.holdings.get(cusip)?.shares||0,sharesBefore=previous.holdings.get(cusip)?.shares||0;
     const otherNow=current.optionAgg.get(`${cusip}|${type==="Call"?"Put":"Call"}`)?.shares||0;
     const label=optionLabel(type,before,now,sharesBefore,sharesAfter,otherNow,highVolume);
     om.push({id:`${s.id}-${key}-${current.period}`,investorId:s.id,company:labelIssuer((a||b)!.name, cusip, ""),cusip,type,label,previous:before,current:now,valueBefore:b?.value||0,valueAfter:a?.value||0,sharesBefore,sharesAfter,period:current.period,previousPeriod:previous.period,filed:current.base.filed,url:current.base.url});
   }
   om.sort((x,y)=>Math.max(y.valueAfter,y.valueBefore)-Math.max(x.valueAfter,x.valueBefore));
   if(current.optionLines||previous.optionLines){
     const sum=(t:string)=>[...current.optionAgg.entries()].filter(([k])=>k.endsWith(t));
     optionBooks.push({investorId:s.id,period:current.period,previousPeriod:previous.period,lines:current.optionLines,
       callLines:sum("|Call").length,putLines:sum("|Put").length,
       callValue:sum("|Call").reduce((t,[,v])=>t+v.value,0),putValue:sum("|Put").reduce((t,[,v])=>t+v.value,0),
       highVolume,note:highVolume?"High-volume options book; mostly hedging and market-making, so single lines rarely signal a view.":current.optionsChecked?"Long calls and puts as reported on the 13F. Written options and shorts are not reported.":"Option rows not yet checked; refresh this source.",
       moves:highVolume?om.slice(0,60):om,truncated:highVolume?Math.max(0,om.length-60):0});
   }
 }
 const period=selected;
 const previousPeriod=prepared.map(x=>{const i=x.periods?x.periods.indexOf(period):-1;return i>=0?x.periods![i+1]:undefined;}).find(Boolean)||"";
 coverage.push(...extra);
 const imported=new Map(sets.map(x=>[x.id,x.observed_at]));
 for(const c of coverage){c.lastImport??=imported.get(c.investorId);const err=importErrors.get(c.investorId);if(err)c.importError=err;}
 const filingCheck = sets.reduce((n, s) => {
   for (const d of s.docs) {
     const rowOk = !d.error && d.reportedCount === d.parsedCount && d.parsedCount > 0;
     if (rowOk) { n.match++; n.rowMatch++; }
     else { n.mismatch++; n.rowMismatch++; }
     if (d.valueCheck === "match") n.valueMatch++;
     else if (d.valueCheck === "mismatch") n.valueMismatch++;
     else n.valueNotReported++;
   }
   return n;
 }, { match: 0, mismatch: 0, rowMatch: 0, rowMismatch: 0, valueMatch: 0, valueMismatch: 0, valueNotReported: 0 });
 const readBaked = <T,>(name: string): T | undefined => {
   const runtimeFile = path.join(runtime, name);
   if (fs.existsSync(runtimeFile)) return readJson<T | undefined>(runtimeFile, undefined);
   const baked = path.join(dataDir, name);
   return fs.existsSync(baked) ? readJson<T | undefined>(baked, undefined) : undefined;
 };
 return {observedAt:sets.map(s=>s.observed_at).sort().reverse()[0]||"",period,previousPeriod,periods:periodsAvailable,defaultPeriod,moves,coverage,filingCount,filingCheck,
 congress:readBaked<CongressData>("congress.json"),
 commentary:readBaked<CommentaryData>("commentary.json"),
 options:optionBooks,readouts:readJson<ReadoutData|undefined>(path.join(runtime,"readouts.json"),undefined)};
}
