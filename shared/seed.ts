import type { Investor, WorkspaceState } from "./schema";
const entries = [
  ["leopold","Leopold Aschenbrenner","Situational Awareness LP","13F","https://www.sec.gov/edgar/browse/?CIK=0002045724"],
  ["druckenmiller","Stanley Druckenmiller","Duquesne Family Office","13F","https://www.sec.gov/edgar/browse/?CIK=0001536411"],
  ["pelosi","Nancy / Paul Pelosi","Household disclosures","Congress","https://disclosures-clerk.house.gov/public_disc/financial-pdfs/2025/10075701.pdf"],
  ["khanna","Ro Khanna","Household disclosures","Congress","https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/2024/8220127.pdf"],
  ["buffett","Warren Buffett / Berkshire","Berkshire Hathaway","13F","https://www.sec.gov/edgar/browse/?CIK=0001067983"],
  ["ackman","Bill Ackman","Pershing Square Inc.","13F","https://www.sec.gov/Archives/edgar/data/2026053/000117266126005427/xslForm13F_X02/primary_doc.xml"],
  ["burry","Michael Burry","Public commentary / historical Scion","Commentary","https://www.heraldtribune.com/story/business/2026/04/13/evan-guido-michael-burry-closes-fund-what-investors-should-know/89383543007/"],
  ["tepper","David Tepper","Appaloosa LP","13F","https://www.sec.gov/Archives/edgar/data/1656456/000165645626000004/0001656456-26-000004-index.htm"],
  ["wood","Cathie Wood","ARK Investment Management","13F","https://www.sec.gov/Archives/edgar/data/1697748/000110465926126785/0001104659-26-126785-index.html"],
  ["loeb","Dan Loeb","Third Point LLC","13F","https://www.sec.gov/Archives/edgar/data/1040273/000104027326000003/primary_doc.xml"],
  ["einhorn","David Einhorn","DME Capital Management / Greenlight","13F","https://www.sec.gov/Archives/edgar/data/1489933/000117266126005372/0001172661-26-005372-index.htm"],
  ["klarman","Seth Klarman","Baupost Group","13F","https://www.sec.gov/Archives/edgar/data/1061768/000106176826000015/0001061768-26-000015-index.htm"],
  ["cohen","Steve Cohen","Point72 Asset Management","13F","https://sec.gov/Archives/edgar/data/1603466/000091957426008126/xslForm13F_X02/primary_doc.xml"],
  ["griffin","Ken Griffin","Citadel Advisors","13F","https://www.sec.gov/Archives/edgar/data/1423053/000110465926128228/0001104659-26-128228-index.htm"],
  ["lilu","Li Lu","Himalaya Capital Management","13F","https://www.sec.gov/Archives/edgar/data/1709323/000204358526000030/0002043585-26-000030-index.html"],
];
export const initialInvestors: Investor[] = entries.map(([id,name,firm,category,url],i)=>({
  id,name,firm,category:category as Investor["category"],url,
  priority:i<4,paused:false,muted:false,removed:false,
}));
export const initialState: WorkspaceState = {
  investors:initialInvestors,
  settings:{minChange:25,minWeight:1,includeNew:true,includeExits:true},
  saved:[],mutedSecurities:[],
};
