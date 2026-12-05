import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const base="http://127.0.0.1:5000", b=await chromium.launch();
try {
  for(const width of [375,768,1280]){
    const ctx=await b.newContext({viewport:{width,height:820},reducedMotion:"reduce"});
    const p=await ctx.newPage(), requests=[], errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    p.on("request",r=>requests.push([new URL(r.url()),r.method()]));
    await p.route(base+"/api/**",r=>r.continue({headers:{...r.request().headers(),"x-visitor-id":"qa-directory"}}));
    await p.goto(base+"/#/watchlist"); await p.getByRole("heading",{name:"Watchlist",exact:true}).waitFor();
    if(width===375)await p.getByTestId("nav-more").click();
    await p.getByTestId("nav-Dossiers").click(); await p.getByRole("heading",{name:"Dossiers",exact:true}).waitFor();
    const dir=p.getByTestId("dossiers-index"), input=dir.getByRole("searchbox"), rows=dir.getByRole("listitem");
    const names=await dir.locator("a[data-filer]").allTextContents();
    assert.ok(names.length>5); assert.deepEqual(names,[...names].sort((a,b)=>a.localeCompare(b)));
    assert.equal(await dir.getByTestId("dir-row-pelosi").count(),0);
    if(process.env.QA_SHOTS){await mkdir(process.env.QA_SHOTS,{recursive:true});await p.screenshot({path:`${process.env.QA_SHOTS}/directory-${width}.png`});}
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    await p.getByTestId("scope-floor").click();
    await p.getByTestId("quarter-picker").selectOption("2026-06-30");
    for(const term of ["leopold","Situational Awareness","0002045724"]){
      await input.fill(term); assert.equal(await rows.count(),1); assert.ok(await rows.first().getByRole("link",{name:/Leopold/}).isVisible());
    }
    await input.fill("no-such-filer-z"); await dir.getByRole("button",{name:"Clear search"}).click();
    assert.ok(await input.evaluate(el=>el===document.activeElement));
    // Broad search keeps enough rows to test actual scroll restoration.
    await input.fill("a"); const link=dir.locator("a[data-filer]").last(), id=await link.getAttribute("data-filer");
    await link.scrollIntoViewIfNeeded(); await link.focus();
    const y=await p.evaluate(()=>scrollY);
    assert.equal(requests.filter(([u,m])=>u.pathname.startsWith("/api/dossier/")||u.hostname.endsWith("sec.gov")||u.pathname.startsWith("/api/")&&m!=="GET").length,0);
    await p.keyboard.press("Enter"); await p.getByTestId("dossier").waitFor();
    assert.equal(new URL(p.url()).hash,`#/dossiers/${id}?scope=floor&q=2026-Q2`);
    await p.goBack(); await dir.waitFor(); assert.equal(await input.inputValue(),"a");
    assert.match(p.url(),/#\/dossiers\?scope=floor&q=2026-Q2$/);
    await p.waitForFunction(y=>Math.abs(scrollY-y)<5,y); assert.ok(await link.evaluate(el=>el===document.activeElement));
    await p.goForward(); await p.getByTestId("dossier").waitFor();
    await p.goto(base+"/#/dossiers/leopold"); await p.locator("[data-testid^=dmove-]").first().click();
    await (width>=1200?p.locator(".desktop-evidence"):p.getByRole("dialog")).waitFor();
    assert.deepEqual(errors,[]); await ctx.close();
  }
  // Isolated browser fixtures: only override reads. No real follows/imports are sent.
  for(const viewer of ["owner","other","empty"]){
    const ctx=await b.newContext(); const p=await ctx.newPage(); const writes=[];
    await p.route(base+"/api/**",async r=>{
      if(r.request().method()!=="GET"){writes.push(r.request().method());return r.abort();}
      const path=new URL(r.request().url()).pathname;
      const response=await r.fetch({headers:{...r.request().headers(),"x-visitor-id":`qa-dir-${viewer}`}});
      if(path!=="/api/workspace" && path!=="/api/research")return r.fulfill({response});
      const d=await response.json();
      if(path==="/api/workspace"){
        const seed=d.investors.find(i=>i.id==="leopold");
        for(const i of d.investors){if(i.id==="leopold")i.paused=true;if(i.id==="buffett")i.muted=true;if(viewer==="empty"||i.id==="wood")i.removed=true;}
        if(viewer==="owner")for(const id of ["custom-loading","custom-failed"])d.investors.push({...seed,id,name:id,firm:"Private QA firm",url:"https://www.sec.gov/edgar/browse/?CIK=12345678"});
      }else if(viewer==="owner")d.coverage.push({investorId:"custom-failed",status:"Import failed",reason:"Fixture",filings:[]});
      return r.fulfill({response,json:d});
    });
    await p.goto(base+"/#/dossiers"); const dir=p.getByTestId("dossiers-index"); await dir.waitFor();
    assert.equal(await dir.getByTestId("dir-row-wood").count(),0);
    if(viewer==="empty"){await dir.getByRole("button",{name:"Browse The Floor"}).click();}
    else {
      assert.match(await dir.getByTestId("dir-row-leopold").innerText(),/Paused/);
      assert.match(await dir.getByTestId("dir-row-buffett").innerText(),/Muted/);
      assert.equal(await dir.getByTestId("directory-follow-buffett").getAttribute("data-state"),"Following");
      if(viewer==="owner"){
        for(const [id,status] of [["custom-loading","Loading"],["custom-failed","Failed"]]){
          assert.equal(await dir.getByTestId("directory-follow-"+id).getAttribute("data-state"),status);
          assert.match(await dir.getByTestId("dir-row-"+id).innerText(),/No filing available/);
        }
      }else assert.equal(await dir.locator('[data-testid^="dir-row-custom"]').count(),0);
      await p.getByTestId("scope-floor").click();
    }
    assert.equal(await dir.getByTestId("directory-follow-wood").getAttribute("data-state"),"Follow");
    assert.equal(await dir.locator('[data-testid^="dir-row-custom"]').count(),0);
    assert.deepEqual(writes,[]); await ctx.close();
  }
  console.log("PASS: directory navigation, 375/768/1280, CIK/manager/firm search, quarter, scope, scroll/focus history, no fan-out or imports, viewer boundaries and follow fixtures.");
} finally { await b.close(); }
