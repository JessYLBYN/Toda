// Exercise the same projection and chat renderer used in the local app.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const file=pathToFileURL(path.resolve(__dirname,'../output/项目阶段预览.html')).href;
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const page=await browser.newPage({locale:'zh-CN',reducedMotion:'reduce',viewport:{width:1150,height:800}});
  const errors=[],$=sel=>page.locator(sel);
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('external request')});
  await page.goto(file);
  await $('.contents.ready').waitFor();
  const active=$('#taskProgress [aria-current]'),header=$('#compactStage');
  const nav=$('#projectScenes nav button'),next=$('#projectScenes div button').last();
  assert.equal(await header.innerText(),'开发桌面端 计时与补记');
  assert.match(await active.textContent(),/重复计时/);
  const screenshot=async name=>{
   if(process.env.TODA_PROJECT_SHOTS)await $('#dropdown').screenshot({path:path.join(process.env.TODA_PROJECT_SHOTS,name+'.png')});
  };
  await screenshot('subtask');
  await nav.first().click();
  let pos=0;
  for(const [phase,events] of [3,5,3,3,9,2,2].entries()){
   for(let j=0;j<events;j++){
    if(pos++)await next.click();
    assert.equal(await active.count(),1);
    const mainRows=$('.stage-list li:not([data-review])');
    assert.equal(await mainRows.count(),7);
    assert.equal(await header.innerText(),await mainRows.nth(phase).getAttribute('aria-label'));
    assert(await active.evaluate(el=>{
     const a=el.getBoundingClientRect(),b=el.parentElement.getBoundingClientRect();
     return Math.abs((a.top+a.bottom-b.top-b.bottom)/2)<1.1;
    }));
    assert(await $('.stage-name').evaluateAll(all=>all.every(n=>n.scrollHeight<=30&&n.scrollWidth<=n.clientWidth)));
    if([5,16,22].includes(pos)){
     assert.equal(await $('[data-phase=paused]').count(),1);
     assert.equal(await $('[data-phase=paused] .review-path path').count(),1);
     const origin=await $('[data-phase=paused] .stage-marker').boundingBox();
     const fork=await $('.review-path').boundingBox(),mark=await active.locator('.stage-marker').boundingBox();
     assert(Math.abs(fork.y-(origin.y+origin.height/2))<1);
     assert(Math.abs(fork.y+fork.height-(mark.y+mark.height/2))<1);
     await active.hover();
     assert.match(await $('#stageTip small').innerText(),/支线/);
    }
    if(pos===13){
     await screenshot('review');
     await active.hover();
     assert.match(await $('#stageTip small').innerText(),/补查中.*对比存储方案.*串联计时补记/);
    }
    if(pos===19)assert.equal(await $('#taskProgress').getAttribute('data-branch'),'waiting');
    if(pos===21){
     assert.equal(await $('.review-path').count(),0);
     await active.hover();
     assert.match(await $('#stageTip').innerText(),/支线结论[\s\S]*重复计时已解决/);
     await screenshot('return');
    }
   }
  }
  assert.equal(pos,27);
  assert(await next.isDisabled());
  for(const [width,height] of [[630,615],[510,620],[375,540]]){
   await page.setViewportSize({width,height});
   const box=await $('#dropdown').boundingBox(),controls=await $('#projectScenes').boundingBox();
   assert(box.y+box.height<=controls.y+1);
   assert(await header.isVisible());
  }
  const locales=await page.evaluate(()=>{
   const buttons=document.querySelectorAll('#projectScenes nav button');
   for(const locale of TodaI18n.locales){
    TodaI18n.use(locale);buttons[4].click();document.querySelector('#projectScenes div button:last-child').click();
    const h=document.querySelector('#compactStage').textContent;
    if(h!=='开发桌面端 计时与补记')throw Error(locale+' unexpected main phase: '+h);
   }
   return TodaI18n.locales.length;
  });
  assert.equal(locales,33);
  assert.deepEqual(errors,[]);
  console.log('PASS 27 visible project states, 7 phases, 3 local tasks, 2 earlier reviews, 33 locales');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
