import {chromium} from 'playwright';
const b=await chromium.launch();const V='qa-add-'+Date.now();
const ctx=await b.newContext({viewport:{width:1366,height:900}});await ctx.route('http://127.0.0.1:5000/api/**',r=>r.continue({headers:{...r.request().headers(),'x-visitor-id':V}}));const p=await ctx.newPage();
const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>m.type()==='error'&&errs.push(m.text()));
await p.goto('http://127.0.0.1:5000/',{waitUntil:'networkidle',timeout:60000});await p.getByTestId('metric-following').waitFor({timeout:60000});
await p.locator('nav button',{hasText:'Watchlist'}).first().click();
await p.getByTestId('add-investor').click();
await p.getByTestId('input-sec-search').fill('tiger global');
await p.getByTestId('sec-result-1167483').waitFor({timeout:30000});
await p.screenshot({path:'/tmp/add-results.png'});
console.log('results:',await p.getByTestId('sec-results').innerText());
await p.getByTestId('sec-result-1167483').click();
await p.getByTestId('input-display-name').fill('Chase Coleman');
await p.screenshot({path:'/tmp/add-picked.png'});
await p.getByTestId('submit-investor').click();
await p.waitForTimeout(2500);
const body=await p.locator('main').innerText();console.log('added card:',body.includes('Chase Coleman'), body.includes('Tiger Global Management LLC'));
// duplicate check
await p.getByTestId('add-investor').click();
await p.getByTestId('input-sec-search').fill('1167483');
await p.getByTestId('sec-result-1167483').waitFor({timeout:30000});
console.log('dup label:',await p.getByTestId('sec-result-1167483').innerText());
await p.getByTestId('sec-result-1167483').click();
console.log('dup warn:',await p.getByTestId('dup-warning').innerText(),'disabled:',await p.getByTestId('submit-investor').isDisabled());
await p.getByTestId('change-pick').click();
await p.getByTestId('input-sec-search').fill('zzqqxxnomatch');await p.waitForTimeout(4000);
console.log('nomatch:',await p.getByTestId('sec-results').innerText());
await p.getByTestId('mode-other').click();
console.log('other fields:',await p.getByTestId('input-investor-url').isVisible(),await p.getByTestId('input-investor-category').inputValue());
await p.getByTestId('cancel-add').click();
// wait for import
for(let i=0;i<40;i++){const s=await p.evaluate(()=>fetch('/api/refresh').then(r=>r.json()));if(!s.running){console.log('import:',JSON.stringify(s.results).slice(0,300));break;}await p.waitForTimeout(3000);}
// mobile
const m=await b.newContext({viewport:{width:375,height:780}});await m.route('http://127.0.0.1:5000/api/**',r=>r.continue({headers:{...r.request().headers(),'x-visitor-id':V}}));const mp=await m.newPage();
await mp.goto('http://127.0.0.1:5000/',{waitUntil:'networkidle'});await mp.locator('nav button',{hasText:'Watchlist'}).first().click();
await mp.getByTestId('add-investor').click();await mp.getByTestId('input-sec-search').fill('icahn');
await mp.getByTestId('sec-result-921669').waitFor({timeout:30000});await mp.screenshot({path:'/tmp/add-mobile.png'});
console.log('mobile overflow:',await mp.evaluate(()=>document.documentElement.scrollWidth>innerWidth));
console.log('VISITOR',V,'ERRS',JSON.stringify(errs));await b.close();
