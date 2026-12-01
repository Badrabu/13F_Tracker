// Route through the running server so every refresh shares its lock (no schedule is configured).
export {};
const visitor=process.argv[2]||"local-qa",base="http://127.0.0.1:5000";
const headers={"Content-Type":"application/json","X-Visitor-Id":visitor};
const r=await fetch(base+"/api/refresh",{method:"POST",headers,body:"{}"});
if(!r.ok)throw Error(`Refresh not started: HTTP ${r.status}`);
for(let n=0;n<400;n++){
 const s=await fetch(base+"/api/refresh",{headers}).then(r=>r.json());
 if(!s.running){console.log(JSON.stringify(s,null,2));if(s.results.some((r:any)=>r.status==="Error"))process.exitCode=1;break;}
 if(n===399)throw Error("Refresh still running after ten minutes; inspect server status");
 await new Promise(r=>setTimeout(r,1500));
}
