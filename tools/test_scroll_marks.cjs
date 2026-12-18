// Run after build_toda_desktop.cjs. Extra rows live only in the test page.
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const url = pathToFileURL(path.resolve(__dirname,'../output/Toda-Chat.html')).href;

(async()=>{
 const browser = await chromium.launch({channel:'chrome',headless:true});
 try {
  for (const [width,colorScheme,reducedMotion] of [[1512,'light','no-preference'],[390,'dark','reduce']]) {
   const page = await browser.newPage({viewport:{width,height:850},colorScheme,reducedMotion,locale:'zh-CN'});
   const errors = [];
   page.on('pageerror',e=>errors.push(e.message));
   page.setDefaultTimeout(3000);
   await page.goto(url);
   const $ = selector=>page.locator(selector);
   const marks = $('.scroll-marks.visible');
   await $('.contents.ready').waitFor();
   const fill = selector=>$(selector).evaluate(list=>{
    const items = [...list.children];
    for(let i=0;i<15;i++) list.append(items[i%items.length].cloneNode(true));
   });
   async function move(selector,fraction) {
    const list = $(selector);
    await list.hover();
    const [before,delta] = await list.evaluate((el,f)=>[
     el.clientWidth,Math.round((el.scrollHeight-el.clientHeight)*f-el.scrollTop)
    ],fraction);
    assert(delta,selector);
    await page.mouse.wheel(0,delta);
    await marks.waitFor();
    await page.waitForFunction(f=>{
     const ticks = [...document.querySelectorAll('.scroll-marks.visible i')];
     const i = Math.round(f*(ticks.length-1));
     return ticks.length>0 && Number(getComputedStyle(ticks[i]).opacity)>.89;
    },fraction);
    const result = await list.evaluate(el=>{
     const rail = document.querySelector('.scroll-marks.visible');
     const box = rail.getBoundingClientRect();
     const ticks = [...rail.children].map(t=>t.getBoundingClientRect().width);
     const right = Math.max(...Array.from(el.children,c=>c.getBoundingClientRect().right));
     return {gap:box.left-right,width:el.clientWidth,steps:new Set(ticks).size,
      inside:box.top>=el.getBoundingClientRect().top && box.bottom<=el.getBoundingClientRect().bottom};
    });
    assert.equal(result.width,before);
    assert(result.inside && result.gap>=2 && result.steps>=4,selector+JSON.stringify(result));
    assert.equal(await marks.count(),1);
   }
   await $('#chatMembers').hover();
   await $('#chatMembers').evaluate(e=>e.scrollTop=4);
   await page.waitForTimeout(80);
   assert.equal(await marks.count(),0);
   await move('#chatMembers',.5);
   await move('#chatMembers',1);
   await move('#chatMembers',0);
   await $('.scroll-marks').waitFor({state:'detached'});
   await fill('#messages');
   await move('#messages',.5);
   await $('#chatName').hover();
   assert.equal(await marks.count(),0);
   await $('#openHome').click();await $('#listTab').click();
   await $('#runningTasks').hover();
   await page.mouse.wheel(0,75);
   await page.waitForTimeout(90);
   assert.equal(await marks.count(),0);
   await fill('#runningTasks');
   await move('#runningTasks',.5);
   await $('#usageTab').click();
   await fill('#agentUsage');
   await fill('#modelUsage');
   if(width>480){
    await move('#agentUsage',.5);
    await move('#modelUsage',.5);
   }else await move('#usagePanel',.5);
   await $('#openSettings').click();
   await $('#generalTab').click();
   await $('#languagePicker').click();
   await move('#languageMenu',.5);
   await page.keyboard.press('Escape');
   assert.equal(await marks.count(),0);
   assert.deepEqual(errors,[]);
   await page.close();
   console.log('PASS wheel activation, position, gaps, independent lists and dismissal',width,colorScheme);
  }
  const touch = await browser.newPage({viewport:{width:390,height:720},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  touch.setDefaultTimeout(3000);
  await touch.goto(url);
  await touch.locator('.contents.ready').waitFor();
  const cdp = await touch.context().newCDPSession(touch);
  const swipe = (type,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:y?[{x:38,y}]:[]});
  await swipe('touchStart',390);
  for (let y=380;y>=284;y-=12) {
   await swipe('touchMove',y);
   await touch.waitForTimeout(16);
  }
  await swipe('touchEnd');
  await touch.locator('.scroll-marks.visible').waitFor();
  assert(await touch.locator('#chatMembers').evaluate(el=>el.scrollTop>0));
  await touch.locator('.scroll-marks').waitFor({state:'detached'});
  assert(await touch.locator('#chatPanel').isVisible());
  const panel = await touch.locator('#dropdown').boundingBox();
  await touch.touchscreen.tap(100,panel.y+panel.height+30);
  assert(await touch.locator('#chatPanel').isHidden());
  console.log('PASS touch scroll keeps panel open and tap outside dismisses it');
 } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
