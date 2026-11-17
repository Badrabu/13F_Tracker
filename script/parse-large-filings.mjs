import fs from "node:fs";
const path="data/griffin.json";
const data=JSON.parse(fs.readFileSync(path,"utf8"));
const files={"2026-09-30":"data/raw/griffin-q3.txt","2026-06-30":"data/raw/griffin-q2.txt"};
const value=(s,t)=>s.match(new RegExp("<(?:\\w+:)?"+t+"\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?"+t+">","i"))?.[1].trim().replaceAll("&amp;","&")||"";
data.docs=data.docs.map(doc=>{
 if(!doc.error)return doc;
 const raw=fs.readFileSync(doc.accession==="0001104659-26-104387"?"data/raw/griffin-amend.txt":files[doc.period],"utf8");
 const all=[...raw.matchAll(/<(?:\w+:)?infoTable\b[^>]*>([\s\S]*?)<\/(?:\w+:)?infoTable>/gi)].map(a=>({
  name:value(a[1],"nameOfIssuer"),class:value(a[1],"titleOfClass"),cusip:value(a[1],"cusip"),
  shares:Number(value(a[1],"sshPrnamt")),value:Number(value(a[1],"value")),
  option:value(a[1],"putCall"),unit:value(a[1],"sshPrnamtType"),
 }));
 const count=Number(value(raw,"tableEntryTotal"));
 if(count!==all.length||!count)throw Error("Incomplete filing "+doc.accession);
 const {error,...rest}=doc;
 return {...rest,reportedCount:count,parsedCount:all.length,amendmentType:value(raw,"amendmentType"),rows:all.filter(r=>!r.option&&r.unit==="SH")};
});
fs.writeFileSync(path,JSON.stringify(data));
console.log(data.docs.map(d=>({accession:d.accession,rows:d.rows.length,amendment:d.amendmentType,complete:d.reportedCount===d.parsedCount})));
