// EDGAR lookup for the "Add investor" search. Separate request lane (~6/s) keeps
// total SEC traffic under the 10 requests/second fair-access limit even during refresh.
const UA="FilingWatch research contact badrdeen.mail@gmail.com";
const hosts=new Set(["efts.sec.gov","data.sec.gov"]);
let last=0;
async function secJson(url:string):Promise<any>{
 const u=new URL(url);if(u.protocol!=="https:"||!hosts.has(u.hostname))throw Error("Unsupported source host");
 const wait=Math.max(0,160-(Date.now()-last));last=Date.now()+wait;if(wait)await new Promise(r=>setTimeout(r,wait));
 const r=await fetch(url,{redirect:"error",headers:{"User-Agent":UA,Accept:"application/json"},signal:AbortSignal.timeout(15000)});
 if(r.status===404)return null;
 if(!r.ok)throw Object.assign(Error(`SEC search is unavailable right now (HTTP ${r.status}). Try again shortly.`),{status:502});
 return r.json();
}
export type SecMatch={cik:string;entity:string;latest13F:{period:string;filed:string;form:string}|null};
async function describe(cik:string,fallback=""):Promise<SecMatch|null>{
 const s=await secJson(`https://data.sec.gov/submissions/CIK${cik.padStart(10,"0")}.json`);
 if(!s)return null;
 const r=s.filings?.recent||{};let latest:SecMatch["latest13F"]=null;
 (r.form||[]).forEach((f:string,i:number)=>{if(/^13F-HR(\/A)?$/.test(f)&&(!latest||r.filingDate[i]>latest.filed))latest={form:f,period:r.reportDate[i],filed:r.filingDate[i]};});
 return {cik:String(Number(cik)),entity:String(s.name||fallback),latest13F:latest};
}
const cache=new Map<string,{at:number;value:SecMatch[]}>();
export async function searchSec(raw:string):Promise<SecMatch[]>{
 const q=raw.trim().replace(/\s+/g," ").slice(0,80);
 const direct=q.match(/^\d{1,10}$/)?.[0]||q.match(/CIK=?0*(\d{1,10})/i)?.[1]||q.match(/\/edgar\/data\/(\d{1,10})\//)?.[1];
 if(!direct&&q.length<3)return [];
 const key=(direct||q).toLowerCase(),hit=cache.get(key);
 if(hit&&Date.now()-hit.at<6*3600e3)return hit.value;
 let out:SecMatch[];
 if(direct){const m=await describe(direct);out=m?[m]:[];}
 else{
  // 1) Recent 13F-HR filings whose filer name contains every query word (precise for active filers).
  const words=q.toLowerCase().split(" ").filter(w=>w.length>1);
  const start=new Date(Date.now()-730*864e5).toISOString().slice(0,10),end=new Date().toISOString().slice(0,10);
  const fts=await secJson(`https://efts.sec.gov/LATEST/search-index?q=${encodeURIComponent(`"${q}"`)}&forms=13F-HR&dateRange=custom&startdt=${start}&enddt=${end}`).catch(()=>null);
  const ciks:string[]=[],names=new Map<string,string>();
  for(const h of fts?.hits?.hits||[]){const src=h._source||{};(src.ciks||[]).forEach((c:string,i:number)=>{const n=String(src.display_names?.[i]||"").replace(/\s*\(CIK \d+\)\s*$/,"");const id=String(Number(c));if(/^\d{1,10}$/.test(id)&&!names.has(id)&&words.every(w=>n.toLowerCase().includes(w))){names.set(id,n);ciks.push(id);}});}
  // 2) EDGAR entity-name suggestions (covers managers filing under a personal name and older filers).
  const res=await secJson(`https://efts.sec.gov/LATEST/search-index?keysTyped=${encodeURIComponent(q)}`);
  for(const h of (res?.hits?.hits||[]).slice(0,10)){const id=String(Number(h._id));if(/^\d{1,10}$/.test(id)&&!names.has(id)){names.set(id,String(h._source?.entity||""));ciks.push(id);}}
  out=[];for(const c of ciks.slice(0,8)){const m=await describe(c,names.get(c));if(m)out.push(m);}
  out.sort((a,b)=>(b.latest13F?.filed||"").localeCompare(a.latest13F?.filed||""));
 }
 if(cache.size>300)cache.clear();cache.set(key,{at:Date.now(),value:out});
 return out;
}
