// Point at a running local preview. Cross-check the exact API snapshot used by the page.
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const url = process.argv[2];
const fmt = n => n == null ? '—' : n.toLocaleString('en-US');

(async()=>{
 const browser = await chromium.launch({channel:'chrome', headless:true});
 try {
  for (const [theme,locale,width,height] of [['light','zh-CN',1512,982],['dark','en-US',800,600]]) {
   const page = await browser.newPage({colorScheme:theme,locale,viewport:{width,height},reducedMotion:'reduce'});
   const errors = [];
   page.on('pageerror',e=>errors.push(e.message));
   let reportRequests = 0;
   await page.route('**/usage/accounts',route=>{
    reportRequests++;
    const dates = data.days.map(day=>day.date);
    return route.fulfill({json:{dates,asOf:Date.now(),reports:{
     codex:{state:'ok',days:{[dates.at(-2)]:0,[dates.at(-3)]:1234567890}},
    }}});
   });
   const loc = selector => page.locator(selector);
   const response = page.waitForResponse(r => new URL(r.url()).pathname === '/usage.json');
   await page.goto(url);
   const data = await (await response).json();
   await loc('#pet').click();
   await loc('#usageTab').click();
   await loc('#usageDays button').first().waitFor({timeout:5000});
   assert.equal(await loc('#usageDays button').count(),7);
   assert.equal(await loc('#usageDate').count(),0);
   if (data.sources.length && !data.sources.some(s=>['partial','error'].includes(s.state))) {
    assert.equal(await loc('#usageState').isVisible(),false);
   }
   assert.equal(await loc('#menuStatus').isVisible(),false);
   assert.equal(await loc('#agentUsage [data-source]').count(),data.sources.length);
   assert.equal(await loc('#hourChart .hour').count(),24);
   assert.deepEqual(await loc('#menuSummary p').allTextContents(),locale==='zh-CN' ?
    ['近 24 小时输出 Token','今日输入','今日总量'] : ['Last 24 hours · Output tokens','Input today','Total today']);
   assert.equal(await loc('#summaryPeriod').textContent(),await loc('#meterPeriod').textContent());
   for (const [index,day] of data.days.entries()) {
    await loc('#usageDays button').nth(index).click();
    const today=data.days.at(-1);
    assert.equal(await loc('#summaryCount').textContent(),fmt(data.output24h));
    assert.equal(await loc('#outputCount').textContent(),fmt(data.output24h));
    assert.match(await loc('#meterPeriod').textContent(),/24.*(输出|Output)/);
    for(const target of ['#meter','#orderMeter']){
     const digits=await loc(target+' .digit:not(.unused)').evaluateAll(nodes=>nodes.map(n=>n.firstChild.dataset.value).join(''));
     assert.equal(digits,String(data.output24h??''));
    }
    assert.equal(await loc('#inputValue').textContent(),fmt(today.input));
    assert.equal(await loc('#totalValue').textContent(),fmt(today.total));
    assert.equal(await loc('#dayTotals').isVisible(),day!==today);
    if(day!==today)for(const v of [day.total,day.input,day.output])
     assert((await loc('#dayTotals').textContent()).includes(fmt(v)));
    assert.equal(await loc('#usageDays button[aria-pressed="true"]').getAttribute('data-date'),day.date);
    for(const [source,row] of Object.entries(day.agents)) {
     const text = await loc('[data-source="'+source+'"] strong').innerText();
     assert.ok(text.startsWith(fmt(row.total)));
    }
    if (day.total != null) {
     assert.equal(day.total,day.input+day.output);
     assert.equal(day.total,day.hours.reduce((a,b)=>a+(b||0),0));
     assert.equal(day.total,day.models.reduce((a,b)=>a+b.total,0));
     assert.equal(day.total,Object.values(day.agents).reduce((a,b)=>a+b.total,0));
    }
    assert.deepEqual(await loc('.hour').evaluateAll(nodes=>nodes.map(el=>el.title.split(' · ')[1])),day.hours.map(fmt));
    // The spring backdrop extends below #dropdown. Check the visible content against its frame.
    const sizes = await page.evaluate(()=>['menuContents','usagePanel','summaryCount','agentUsage','usageDays'].map(id=>{
     const e = document.getElementById(id);
     const frame = id === 'menuContents' ? document.getElementById('dropdown') : e;
     return [id,e.scrollWidth-frame.clientWidth,e.scrollHeight-frame.clientHeight];
    }));
    assert(sizes.every(([,w,h])=>w<=1&&h<=1),JSON.stringify(sizes));
   }
   await loc('#usageDays button').first().click();
   await page.keyboard.press('Escape');
   await loc('#dropdown').waitFor({state:'hidden'});
   assert.equal(await loc('#outputCount').textContent(),fmt(data.output24h));
   await loc('#pet').click();
   assert.equal(await loc('#usageDays button[aria-pressed="true"]').getAttribute('data-date'),data.days[0].date);
   assert.equal(reportRequests,0);
   if (data.sources.some(s=>s.id==='codex')) {
   await loc('#reportToggle').click();
   const cells = loc('#reportResult tbody tr td:first-of-type');
   await cells.first().waitFor({timeout:4000});
   assert.equal(reportRequests,1);
   assert.equal(await cells.count(),7);
   assert.deepEqual((await cells.allTextContents()).slice(0,3),['—','0','1,234,567,890']);
   assert.equal(await loc('#outputCount').textContent(),fmt(data.output24h));
   assert(await loc('#usageReports').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
   await page.keyboard.press('Escape');
   await loc('#dropdown').waitFor({state:'hidden'});
   await loc('#pet').click();
   assert(await loc('#usageReports').isVisible());
   assert.equal(reportRequests,1);
   await loc('#reportToggle').click();
   assert(await loc('#usageDays').isVisible());
   } else assert.equal(await loc('#reportToggle').isVisible(),false);
   await loc('#usageDays button').first().click();
   await loc('#listTab').click();
   assert.equal(await loc('#summaryCount').textContent(),fmt(data.output24h));
   assert.equal(await loc('#totalValue').textContent(),fmt(data.days.at(-1).total));
   assert.deepEqual(errors,[]);
   console.log('PASS live daily data, enabled sources, 24 hours, separate on-demand reports, tab reset, no overflow:',theme,width);
   await page.close();
  }
  const page = await browser.newPage({reducedMotion:'reduce'});
  const sample = {total:1234567890,input:1200000000,output:34567890};
  const days = Array.from({length:7},(_,i)=>({...sample,date:'2026-01-0'+(i+1),agents:{codex:sample},hours:[sample.total,...Array(23).fill(null)],models:[{name:'gpt-test',total:sample.total}]}));
  let count = 0;
  await page.route('**/usage.json',route => ++count === 1 ?
   route.fulfill({json:{days,output24h:1000000001,total24h:2222222222,sources:[{id:'codex',name:'Codex',state:'ready'}],asOf:Date.now()}}) : route.abort());
  await page.addInitScript(()=>{
   const delay = window.setTimeout.bind(window);
   window.setTimeout = (fn,ms,...args)=>delay(fn,ms===15000 ? 500 : ms,...args);
  });
  await page.goto(url);
  await page.locator('#pet').click();
  await page.locator('#usageTab').click();
  await page.locator('#usageState[data-stale]').waitFor({timeout:4000});
  assert.doesNotMatch(await page.locator('#usageState').textContent(),/\d{1,2}:\d{2}/);
  assert.equal(await page.locator('#meter .digit').count(),10);
  assert.equal(await page.locator('#outputCount').textContent(),'1,000,000,001');
  assert.equal(await page.locator('#inputValue').textContent(),fmt(sample.input));
  assert.equal(await page.locator('#totalValue').textContent(),fmt(sample.total));
  assert.equal(await page.locator('#summaryCount').textContent(),'1,000,000,001');
  assert.equal(await page.locator('#summaryCount').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
  console.log('PASS 10-digit totals and offline refresh keeps last snapshot marked stale');
  const counters=(day,output24h)=>page.evaluate(([day,rolling])=>{
   renderUsage(day,rolling);
   return ['outputCount','summaryCount','inputValue','totalValue'].map(id=>document.getElementById(id).textContent);
  },[day,output24h]);
  assert.deepEqual(await counters({input:null,output:null,total:null},700),['700','700','—','—']);
  assert.deepEqual(await counters({input:8100,output:27,total:8127},727),['727','727','8,100','8,127']);
  assert.deepEqual(await counters({input:50,output:0,total:50},0),['0','0','50','50']);
  console.log('PASS rolling output across midnight, daily input and sum, zero output');
 } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
