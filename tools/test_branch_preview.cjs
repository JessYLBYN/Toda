// Offline regression for the six actual workflow projections in the --review scene.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const file=pathToFileURL(path.resolve(__dirname,'../output/分支进度预览.html')).href;
const scenes=[
 ['缩短首页卡片 入场间隔',null,0,0],
 ['对比缓动曲线 排查尾帧延迟','active',0,0,/补查中/],
 ['等你选定 卡片缓动版本','waiting',0,0,/等待确认/],
 ['更换缓动后 复核卡片尾帧','rework',2,0,/复核中 0\/2/],
 ['新版缓动生效 尾帧待核对','rework',1,1,/已复核 1\/2/],
 ['缩短首页卡片 入场间隔',null,0,0]
];
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const page=await browser.newPage({locale:'zh-CN',reducedMotion:'reduce'});
  const errors=[],$=s=>page.locator(s);
  page.setDefaultTimeout(5000);
  page.on('pageerror',err=>errors.push(err.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('external request')});
  await page.goto(file);
  await $('.contents.ready').waitFor();
  const current=$('.stage-list [aria-current=step]'),tip=$('#stageTip');
  for(const [width,height] of [[1150,800],[950,645],[510,620],[475,450]]){
   await page.setViewportSize({width,height});
   const panel=await $('#dropdown').boundingBox(),bar=await $('#reviewScenes').boundingBox();
   assert(panel.y+panel.height<=bar.y+1,'fixture controls must not cover chat');
   for(const [i,[title,phase,pending,verified,copy]] of scenes.entries()){
    await $('#reviewScenes button').nth(i).click();
    assert.equal(await current.count(),1);
    assert.equal(await current.textContent(),title);
    if(width<=530)assert.equal(await $('#compactStage').innerText(),'缩短首页卡片 入场间隔');
    if(width>530){
     const name=current.locator('.stage-name');
     assert(await name.evaluate(n=>getComputedStyle(n).fontSize==='11px'&&
       n.clientHeight===30&&n.scrollHeight===n.clientHeight&&n.scrollWidth===n.clientWidth),
       'readable two-line title: '+title);
     assert(await $('.stage-name').evaluateAll(all=>all.every(n=>
       n.clientHeight<=30&&n.scrollHeight===n.clientHeight&&n.scrollWidth===n.clientWidth)));
    }
    assert.equal(await $('#taskProgress').getAttribute('data-branch'),phase);
    assert.equal(await $('[data-review-state=pending]').count(),pending);
    assert.equal(await $('[data-review-state=reviewed]').count(),verified);
    assert.equal(await $('.review-path').count(),phase?1:0);
    assert(await current.evaluate(el=>{
     const a=el.getBoundingClientRect(),b=el.parentElement.getBoundingClientRect();
     return Math.abs((a.top+a.bottom-b.top-b.bottom)/2)<1.1;
    }),'step off centre at '+width+' × '+height);
    if(phase){
     await current.hover();
     await tip.waitFor();
     assert.match(await tip.innerText(),copy);
     assert.equal(await tip.locator('strong').count(),width>530?0:1);
     assert.match(await tip.innerText(),/让首页卡片 到位前减速[\s\S]*缩短首页卡片 入场间隔/);
     assert(await tip.evaluate(el=>el.scrollHeight<=el.clientHeight+1));
    }else if(i){
     await $('[data-review-result] .stage-marker').hover();
     await tip.waitFor();
     assert.match(await tip.innerText(),/补查结论[\s\S]*新版缓动已接入/);
    }
   }
  }
  const locales=await page.evaluate(()=>{
   const buttons=document.querySelectorAll('#reviewScenes button');
   for(const locale of TodaI18n.locales){
    TodaI18n.use(locale);
    for(const i of [1,2,3,4,5]){
     buttons[i].click();
     const notes=Array.from(document.querySelectorAll('[data-review-note]'),el=>el.dataset.reviewNote);
     if(notes.some(t=>!t||t.includes('undefined'))||i<5&&!notes.length)throw Error(locale+' scene '+i);
    }
   }
   return TodaI18n.locales.length;
  });
  assert.equal(locales,33);
  assert.deepEqual(errors,[]);
  console.log('PASS offline branch preview, six scenes, four viewport sizes and 33 locales');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
