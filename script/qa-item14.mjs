import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
const local = "http://127.0.0.1:5000";
const base = process.env.QA_PREVIEW || local;
const shots = process.env.QA_SHOTS;
if (shots) await mkdir(shots, {recursive:true});
const browser = await chromium.launch();
try {
  const p = await browser.newPage({viewport:{width:375,height:812}, reducedMotion:"reduce"});
  const errors = [];
  p.on("pageerror", e => errors.push(e.message));
  if (base === local) await p.route(local+"/api/**", r => r.continue({headers:{...r.request().headers(),"x-visitor-id":"qa-mobile-tabs"}}));
  await p.goto(base+"/#/changes?q=2026-Q2"); await p.locator(".move-card").first().waitFor();
  const bar=p.locator(".mobile-tabs"), more=p.getByTestId("nav-more");
  assert.deepEqual(await bar.locator("button").allTextContents(), ["Moves","Crowd","Options","Watchlist","More"]);
  assert.equal(await p.getByRole("navigation",{name:"Primary",exact:true}).count(),1);
  for (const btn of await bar.locator("button").all()) assert.ok((await btn.boundingBox()).height >=44);
  if(shots) await p.screenshot({path:`${shots}/moves-375.png`});
  for(const [key,slug] of [["Cross-investor","cross-investor"],["Options","options"],["Watchlist","watchlist"]]){
    await p.getByTestId(`nav-${key}`).click();
    await p.waitForURL(u=>u.hash.startsWith("#/"+slug));
    assert.equal(await p.getByTestId(`nav-${key}`).getAttribute("aria-current"),"page");
    if(key!=="Watchlist") assert.match(p.url(),/q=2026-Q2/);
  }
  await more.focus(); await p.keyboard.press("Enter");
  await p.getByRole("menuitem").first().waitFor();
  if(shots) await p.screenshot({path:`${shots}/more-375.png`});
  await p.keyboard.press("Escape"); assert.ok(await more.evaluate(el=>el===document.activeElement));
  for(const [key,slug] of [["Sources","sources"],["Preferences","preferences"],["Congress","congress"]]){
    await more.click(); await p.getByTestId("nav-"+key).click(); await p.waitForURL(u=>u.hash.startsWith("#/"+slug));
    assert.equal(await more.getAttribute("aria-current"),"location");
  }
  await p.reload(); await p.getByRole("heading",{name:"Congress Disclosures",exact:true}).waitFor();
  await p.getByTestId("nav-Changes").click(); await p.waitForURL(/#\/changes\?q=2026-Q2$/);
  await p.goBack(); await p.getByRole("heading",{name:"Congress Disclosures",exact:true}).waitFor();
  await p.goForward(); await p.getByRole("heading",{name:"The Moves",exact:true}).waitFor();
  await p.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
  assert.ok(await p.evaluate(()=>document.querySelector(".workspace").getBoundingClientRect().bottom<=document.querySelector(".mobile-tabs").getBoundingClientRect().top+1));
  for(const width of [700,701,768,1280]){
    await p.setViewportSize({width,height:900});
    await p.waitForFunction(w=>!!document.querySelector(".mobile-tabs")===(w<=700),width);
    assert.equal(await p.getByRole("navigation",{name:"Primary",exact:true}).count(),1);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    if(shots && width>=768){await p.evaluate(()=>scrollTo(0,0)); await p.screenshot({path:`${shots}/moves-${width}.png`});}
  }
  assert.deepEqual(errors,[]);
  console.log("PASS: mobile tabs, all More destinations, Escape/focus, comparative quarter, history, bottom clearance and desktop/tablet navigation.");
} finally { await browser.close(); }
