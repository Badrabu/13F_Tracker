import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const port=process.env.QA_LOCAL_PORT || "5000", base=`http://127.0.0.1:${port}`;
const b=await chromium.launch();
try {
  const p=await b.newPage({viewport:{width:1280,height:900},reducedMotion:"reduce"});
  const errors=[]; p.on("pageerror",e=>errors.push(e.message));
  const visitor=`qa-evidence-${Date.now()}`;
  await p.route(base+"/api/**",r=>r.continue({headers:{...r.request().headers(),"x-visitor-id":visitor}}));
  const shot=async n=>{if(process.env.QA_SHOTS){await mkdir(process.env.QA_SHOTS,{recursive:true}); await p.screenshot({path:`${process.env.QA_SHOTS}/${n}.png`});}};
  const panel=p.locator(".desktop-evidence"), dialog=p.getByRole("dialog"), body=p.getByTestId("move-evidence");
  const move=p.locator(".move-open");
  const contents=async()=>body.evaluate(el=>({
    company:el.querySelector("h2")?.textContent,
    shares:el.querySelector(".detail-numbers")?.textContent,
    history:el.querySelector(".history-bars")?.textContent,
    facts:el.querySelector(".detail-facts")?.textContent,
    urls:[...el.querySelectorAll(".filing-links a")].map(a=>a.href),
    notes:[...el.querySelectorAll(".caveat")].map(n=>n.textContent),
    tags:el.querySelector(".tags")?.textContent,
  }));
  async function width(w){await p.setViewportSize({width:w,height:900});}
  async function noOverflow(){assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,p.url());}
  async function close(){await p.keyboard.press("Escape"); await body.waitFor({state:"detached"});}
  await p.goto(base+"/#/changes"); await move.first().waitFor();
  await shot("desktop-closed");
  await move.first().focus(); await p.keyboard.press("Enter"); await panel.waitFor();
  assert.ok(await panel.evaluate(el=>el===document.activeElement)); assert.equal(await dialog.count(),0);
  const a=await contents(); assert.ok(a.urls.length && a.notes.some(v=>/exclude options/.test(v)));
  const url=p.url(); await shot("desktop-open");
  await move.nth(1).click(); const second=await contents();
  assert.equal(second.company,await move.nth(1).locator("h2").textContent()); assert.notDeepEqual(a,second);
  assert.equal(p.url(),url); assert.equal(await p.locator("[data-evidence-selected]").count(),1);
  const before=await move.nth(1).boundingBox(); await panel.getByRole("button",{name:"Close evidence"}).click();
  assert.ok(await move.nth(1).evaluate(el=>el===document.activeElement)); assert.ok(Math.abs((await move.nth(1).boundingBox()).y-before.y)<5);
  await move.first().click();
  for(const w of [1199,1200,768,375,1440]){
    await width(w); await (w<1200?dialog:panel).waitFor();
    assert.equal(await body.count(),1); assert.deepEqual(await contents(),a); await noOverflow();
    if(w===375) await shot("mobile-dialog");
  }
  await close(); await move.first().click(); await p.getByTestId("quarter-picker").selectOption("2026-06-30");
  await body.waitFor({state:"detached"}); await move.first().waitFor();
  for(const [path,trigger] of [["cross-investor",".overlap-row"],["dossiers/leopold","[data-testid^=dmove-]"],["names/594918104","[data-testid^=ne-evidence-]"],["filers/leopold",".move-open"]]){
    await p.goto(`${base}/#/${path}`); const row=p.locator(trigger).first(); await row.click();
    await panel.waitFor(); assert.ok((await contents()).urls.length); await noOverflow();
    await close(); assert.ok(await row.evaluate(el=>el===document.activeElement));
  }
  await p.goto(base+"/#/changes"); await move.first().click();
  await panel.getByTestId("detail-name-check").click(); await p.getByTestId("name-check").waitFor();
  assert.equal(await body.count(),0); await p.goBack(); await move.first().waitFor();
  if(process.env.QA_LOCAL_PORT){
    assert.equal((await (await fetch(base+"/api/storage")).json()).mode,"local");
    await p.getByRole("button",{name:"Reduction",exact:true}).click();
    const cut=p.locator(".move-card").filter({has:p.locator(".tag",{hasText:/CUT/})}).first();
    await cut.locator(".move-open").click(); assert.match((await contents()).tags,/CUT/); await close();
    await p.getByRole("button",{name:"Full exits",exact:true}).click();
    const withCalls=p.locator(".move-card").filter({hasText:"SHARES OUT / CALLS STILL ON"}).first();
    await withCalls.locator(".move-open").click();
    assert.match((await contents()).tags,/SHARES OUT \/ CALLS STILL ON/);
    assert.equal(await body.locator(".detail-numbers strong").last().innerText(),"0");
    const exitBody=await contents(); await width(768); await dialog.waitFor();
    assert.deepEqual(await contents(),exitBody); await width(1280); await panel.waitFor();
    await body.getByTestId("detail-save").click(); await body.getByRole("button",{name:"Unsave change"}).waitFor();
    await body.getByTestId("detail-save").click(); await body.getByRole("button",{name:"Save for research"}).waitFor();
    const cusip=await body.locator(".evidence-identity").textContent(); await body.getByTestId("mute-security").click(); await body.waitFor({state:"detached"});
    await p.waitForFunction(c=>![...document.querySelectorAll(".move-open")].some(el=>el.textContent.includes(c)),cusip.split("CUSIP ").pop());
  }
  assert.deepEqual(errors,[]); console.log("PASS: desktop origins, switch/close, focus/position, source and share evidence parity, resize, stale selection and navigation"+(process.env.QA_LOCAL_PORT?", local save/unsave/mute and full exit":""));
}finally{await b.close();}
