import "dotenv/config";
import fs from "node:fs";
import Database from "better-sqlite3";
import {durableGet,durableSet,privateScope,managedStorage,persistSource} from "../server/durable";
if(!managedStorage)throw Error("Configure managed storage first");
const sqlite=new Database("data.db",{readonly:true});
const columns=sqlite.prepare("PRAGMA table_info(workspaces)").all() as {name:string}[];
if(!["visitor","payload"].every(n=>columns.some(c=>c.name===n)))throw Error("Unexpected local database schema");
let workspaces=0,sources=0;
for(const row of sqlite.prepare("SELECT visitor,payload FROM workspaces").all() as {visitor:string;payload:string}[]){
 const scope=privateScope(row.visitor);
 if(!await durableGet(scope,"workspace")){await durableSet(scope,"workspace",JSON.parse(row.payload));workspaces++;}
}
for(const name of fs.readdirSync("data").filter(n=>n.endsWith(".json")&&!["filing-index.json","issuer-names.json","sec-tickers.json","congress.json","commentary.json","meta.json","ticker-map.json"].includes(n)&&!n.startsWith("sector-"))){
 const value=JSON.parse(fs.readFileSync("data/"+name,"utf8"));
 if(!await durableGet("public","filing:"+value.id)){await persistSource("public","filing:"+value.id,value);sources++;}
}
for(const name of ["congress","commentary"]){
 if(fs.existsSync(`runtime/${name}.json`)&&!await durableGet("public",name)){await persistSource("public",name,JSON.parse(fs.readFileSync(`runtime/${name}.json`,"utf8")));sources++;}
}
sqlite.close();
console.log(`Managed bootstrap: ${workspaces} previously absent workspaces and ${sources} source datasets copied; existing cloud rows left unchanged.`);
