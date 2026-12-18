// Exercise both views against the standalone bundle. No outside requests.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const {roster}=require('./furfur_motion_data.cjs');
async function test(){
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1060,height:830}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.url().startsWith('http'))errors.push('external request')});
  await page.goto(pathToFileURL(path.join(__dirname,'../output/Furfur-Motion.html')).href);
  const tabs=page.locator('nav button'),tiles=page.locator('#gallery button');
  assert.equal(await tabs.count(),6);assert.equal(await tiles.count(),roster.length);
  await page.locator('#rate').click();assert.equal(await page.locator('#rate').innerText(),'0.5×');
  await page.locator('#rate').click();
  for(const mode of ['gallery','solo']){
    if(mode==='solo')await tiles.nth(1).click();
    for(let i=0;i<6;i++){
      await tabs.nth(i).click();
      const label=await tabs.nth(i).innerText();
      for(let loop=0;loop<2;loop++){
        if(loop)await page.locator('#reset').click();
        const stats=await page.evaluate(async mode=>{
          const s=document.querySelector('#seek'),duration=Number(s.max);
          const actors=Array.from(document.querySelectorAll(mode==='gallery'?'#gallery canvas':'.focus canvas'));
          const stamp=document.createElement('canvas');stamp.width=stamp.height=18;
          const ctx=stamp.getContext('2d',{willReadFrequently:true});
          const hashes=actors.map(()=>new Set());
          const start=performance.now();let last=Number(s.value),events=0,done=false;
          while(performance.now()-start<duration+2000){
            await new Promise(requestAnimationFrame);
            const next=Number(s.value);
            if(next!==last&&events++%5===0){
              actors.forEach((c,k)=>{
                ctx.clearRect(0,0,18,18);ctx.drawImage(c,0,0,18,18);
                hashes[k].add(stamp.toDataURL());
              });
            }
            if((duration===1800 && next===duration)||next<last){done=true;break}
            last=next;
          }
          return {done,widths:actors.map(c=>c.clientWidth),min:Math.min(...hashes.map(h=>h.size)),events};
        },mode);
        assert(stats.done&&stats.min>2,JSON.stringify({mode,label,stats}));
        if(mode==='solo')assert.deepEqual(stats.widths.slice(1),[22,66]);
        if(loop)console.log(mode,label,'two plays',stats.events,'updates');
      }
    }
  }
  await page.locator('#seek').fill('852');await page.locator('#theme').click();
  assert.equal(await page.locator('#theme').getAttribute('aria-pressed'),'true');
  for(let j=0;j<roster.length;j++){
    await page.locator('.selector button').nth(j).click();
    assert((await page.locator('#title').innerText()).includes(roster[j].name));
    assert.equal(await page.locator('#seek').inputValue(),'852');
  }
  await page.locator('#next').click();assert.equal(await page.locator('#title').innerText(),roster[0].name);
  await page.keyboard.press('ArrowLeft');assert.equal(await page.locator('#title').innerText(),roster.at(-1).name);
  await page.keyboard.press('Escape');assert(await page.locator('#gallery').isVisible());
  await page.emulateMedia({reducedMotion:'reduce'});await tabs.first().click();
  assert.equal(await page.locator('#toggle').getAttribute('aria-label'),'播放');
  for(const w of [320,390,768,1440]){
    await page.setViewportSize({width:w,height:820});
    for(const target of ['#one','#all']){
      await page.locator(target).click();
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
  }
  const saving=page.waitForEvent('download');await page.locator('#save').click();
  const file=await saving;assert.equal(await file.failure(),null);
  assert.match(file.suggestedFilename(),/^Furfur-13-thinking-\d+.png$/);
  assert.deepEqual(errors,[]);console.log('OK • 13 actors, 6 states, two modes, playback, seeking, keyboard, backgrounds, reduced motion, 4 viewport widths, offline PNG');
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1});
