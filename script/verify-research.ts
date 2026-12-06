import assert from "node:assert/strict";
import fs from "node:fs";
import { loadResearch } from "../server/research";
import { floorInvestors } from "../shared/follows";
import type { FilingSet, Holding } from "../shared/schema";
const starter=new Set(floorInvestors().filter(i=>i.category==="13F").map(i=>i.id));
const research=loadResearch();
const skip=new Set(["filing-index.json","issuer-names.json","sec-tickers.json","congress.json","commentary.json","meta.json","ticker-map.json"]);
const sets=fs.readdirSync("data").filter(n=>n.endsWith(".json")&&!skip.has(n)&&!n.startsWith("sector-")).map(n=>JSON.parse(fs.readFileSync(`data/${n}`,"utf8")) as FilingSet).filter(s=>starter.has(s.id));
assert.equal(sets.length,12);
assert.equal(sets.reduce((n,s)=>n+s.docs.length,0),38);
for(const s of sets)for(const doc of s.docs){
 assert.equal(doc.parsedCount,doc.reportedCount,doc.accession);
 assert(doc.parsedCount>0&&!doc.error,doc.accession);
 assert(doc.rows.every(r=>!r.option&&r.unit==="SH"),"options excluded");
}
assert.equal(new Set(research.moves.map(m=>m.id)).size,research.moves.length);
for(const m of research.moves){
 assert.notEqual(m.current,m.previous);
 assert(m.weightBefore>=0&&m.weightAfter>=0&&m.relevance<=100);
 assert(m.sources.length>=3&&m.sources.every(s=>s.url.startsWith("https://www.sec.gov/")));
 if(m.kind==="Full exit")assert.equal(m.current,0);
 if(m.kind==="New position")assert.equal(m.previous,0);
 if(m.investorId==="ackman"){assert.equal(m.pattern,null);assert.equal(m.history.length,2);}
}
const sum=(rows:Holding[],cusip:string)=>rows.filter(r=>r.cusip===cusip).reduce((s,r)=>s+r.shares,0);
const ackman=sets.find(s=>s.id==="ackman")!;
const addition=ackman.docs.find(d=>d.amendmentType==="NEW HOLDINGS")!;
assert(addition.rows.length>0);
for(const row of addition.rows){
 const m=research.moves.find(m=>m.investorId==="ackman"&&m.cusip===row.cusip);
 const base=ackman.docs.find(d=>d.period===addition.period&&!d.amendmentType)!;
 if(m)assert.equal(m.previous,sum([...base.rows,...addition.rows],row.cusip),"additive amendment");
}
const griffin=sets.find(s=>s.id==="griffin")!;
const replacement=griffin.docs.find(d=>d.amendmentType==="RESTATEMENT")!;
for(const m of research.moves.filter(m=>m.investorId==="griffin")){
 assert.equal(m.previous,sum(replacement.rows,m.cusip),"restatement replaces prior rows");
}
console.log(`PASS: ${research.filingCount} complete documents; ${research.coverage.length} managers; ${research.moves.length} unique share changes; amendment, option-exclusion, weight and history checks.`);
