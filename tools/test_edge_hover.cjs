// Test the screen-coordinate host bridge without touching the user's pointer or any agent.
const {chromium}=require('playwright-core');
const {pathToFileURL}=require('node:url');
const path=require('node:path'),assert=require('node:assert/strict');
const resources=process.argv[2];
const root=resources?path.join(resources,'Toda'):path.resolve(__dirname,'..');
const bridge=resources||path.join(__dirname,'macos');
async function checkHorizontal(page){
 await page.mouse.move(630,450);
 for(const skin of ['classic','christmas','furfur']){
  await page.evaluate(skin=>{
   TodaPreferences.state.skin=skin;
   window.dispatchEvent(new CustomEvent('toda:preference',{detail:'skin'}));
  },skin);
  for(const n of [0,1,5,8,11]){
   await page.evaluate(n=>window.dispatchEvent(new CustomEvent('notch:tasks',
    {detail:notchCaptains.demo().slice(0,n)})),n);
   for(const bar of [22,24,30,32,38]){
    const [top,bottom]=await page.evaluate(bar=>{
     const rail=el('captainRail'),island=el('meterRegion').parentElement;
     const box=e=>e.getBoundingClientRect();
     TodaSurface.screen(bar,0,0);
     function measure(edge){
      TodaPreferences.dockTo(edge);
      const r=box(rail),m=box(island),x=r.width?r.left:m.left;
      const frame=e=>{
       const b=box(e);
       return [b.x-x,b.y-m.y,b.width,b.height];
      };
      return {x,y:m.y,width:m.right-x,bar:m.height,ink:getComputedStyle(island).backgroundColor,
       railInk:getComputedStyle(rail).backgroundColor,joined:!r.width||r.right===m.left&&r.y===m.y&&r.height===m.height,
       meter:frame(el('meterRegion')),heads:[...rail.querySelectorAll('img')].map(i=>
        [frame(i),i.getAttribute('src'),getComputedStyle(i).objectViewBox]),
       badges:[...rail.querySelectorAll('.captain-extra:not([hidden]),.captain-overflow')].map(b=>[b.textContent,frame(b)]),
       more:rail.querySelector('.captain-overflow')?.textContent||''};
     }
     return [measure('top'),measure('bottom')];
    },bar);
    const {x,y,...layout}=top;
    assert.equal(y,0);
    assert(Math.abs(x+layout.width/2-640)<.1);
    assert.deepEqual(bottom,{x:Math.max(28,bar),y:800-bar,...layout},[skin,n,bar].join('/'));
    assert(layout.joined&&layout.bar===bar&&layout.ink===layout.railInk&&layout.ink!=='rgba(0, 0, 0, 0)');
    assert.equal(layout.heads.length,Math.min(5,n));
    for(const [[left,offset,width,height]] of layout.heads){
     assert(left>=0&&left+width<=layout.meter[0]);
     assert.deepEqual([offset,width,height],[1,bar-2,bar-2]);
    }
    assert.equal(layout.more,n>5?'+'+(n-5):'');
   }
  }
  console.log('PASS',skin,'identical horizontal strips for 5 bar heights and 0/1/5/8/11 tasks');
 }
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:800},locale:'zh-CN',reducedMotion:'reduce'});
  page.setDefaultTimeout(3500);
  const $=s=>page.locator(s),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/^https?:/,r=>r.abort());
  await page.addInitScript(()=>{
   window.todaScreen=[30,0,68];
   window.webkit={messageHandlers:{toda:{postMessage:m=>{if(m.bounds)window.crop=m}}}};
   localStorage.setItem('toda.ui.v1',JSON.stringify({position:'top',skin:'furfur'}));
  });
  await page.goto(pathToFileURL(path.join(root,'notch-preview.html')).href+'?captains=many');
  await page.addStyleTag({path:path.join(bridge,'Surface.css')});
  await page.addScriptTag({path:path.join(bridge,'Surface.js')});
  await page.evaluate(()=>renderUsage({total:12345678,input:10000000,output:2345678},8765432,false));
  const panel=$('#dropdown'),peek=$('#captainPeek'),usage=$('#usageBubble');
  const heads=$('#captainRail button:not(.captain-more)');
  const hover=async loc=>{
   const r=await loc.boundingBox();
   const pt=[r.x+r.width/2,r.y+r.height/2];
   await page.mouse.move(...pt);
   await page.waitForTimeout(155);
   await page.evaluate(([x,y])=>TodaSurface.enter(x,y),pt);
  };
  const close=async()=>{
   await $('.contents.ready').waitFor();
   assert(await peek.isHidden()&&await usage.isHidden());
   await page.mouse.move(630,450);
   await page.keyboard.press('Escape');await panel.waitFor({state:'hidden'});
  };
  const checkBounds=async (locator,name)=>{
   assert(await panel.isHidden(),name+' must not auto-open');
   const r=await locator.boundingBox();
   const [l,t,x,y]=await page.evaluate(()=>crop.bounds.at(-1));
   assert(r&&r.x>=0&&r.y>=0&&r.x+r.width<=1280&&r.y+r.height<=800,name+' outside display');
   assert(r.x>=Math.floor(l)&&r.y>=Math.floor(t)&&r.x+r.width<=Math.ceil(x)&&r.y+r.height<=Math.ceil(y),name+' clipped');
   if(process.env.TODA_SHOTS){
    const boxes=await page.evaluate(()=>crop.bounds);
    const left=Math.max(0,Math.floor(Math.min(...boxes.map(b=>b[0]))-10));
    const top=Math.max(0,Math.floor(Math.min(...boxes.map(b=>b[1]))-10));
    const width=Math.min(1280,Math.ceil(Math.max(...boxes.map(b=>b[2]))+10))-left;
    const height=Math.min(800,Math.ceil(Math.max(...boxes.map(b=>b[3]))+10))-top;
    await page.screenshot({path:'.build/edge-tips-'+name+'.png',clip:{x:left,y:top,width,height}});
   }
  };
  for(const edge of ['top','activity','bottom','left','right']){
   const side=['left','right'].includes(edge);
   await page.evaluate(edge=>{
    if(edge==='activity')TodaSurface.screen(30,0,68,772,840);
    else if(edge!=='top')TodaPreferences.dockTo(edge);
   },edge);
   await page.waitForFunction(edge=>crop.edge===edge,edge==='activity'?'top':edge);
   if(side){
    const rail=$('#captainRail'),strip=await rail.boundingBox();
    assert.deepEqual([strip.x,strip.width,strip.height],[edge==='left'?0:1240,40,5*64+32]);
    assert.deepEqual(await rail.evaluate(r=>[getComputedStyle(r).backgroundColor,getComputedStyle(r).boxShadow]),
     ['rgba(0, 0, 0, 0)','none']);
    for(const [i,h] of (await rail.locator('img').all()).entries()){
     const r=await h.boundingBox();
     assert.deepEqual([r.x,r.y,r.width,r.height],[edge==='left'?-32:1248,strip.y+64*i,64,64]);
    }
   }
   for(const i of [0,1,4]){
    await hover(heads.nth(i));
    assert(await peek.isVisible()&&await usage.isHidden()&&await panel.isHidden());
    assert.equal(await peek.locator('strong').textContent(),await page.evaluate(i=>notchCaptains.demo()[i].title,i));
    assert((await peek.locator('time').textContent()).length);
    assert.match(await peek.locator('span').textContent(),/^(Running|Thinking|Waiting) · gpt-6.2-sol$/);
    const art=peek.locator('img'),small=heads.nth(i).locator('img');
    assert.equal(await art.getAttribute('src'),await small.getAttribute('src'));
    assert.equal((await art.boundingBox()).width,3*(await small.boundingBox()).width);
    if(side){
     const tip=await peek.boundingBox();
     assert.equal(edge==='left'?tip.x:1280-tip.x-tip.width,40,'no dead zone between face and tip');
    }
    await checkBounds(peek,edge+'-head-'+i);
   }
   if(edge==='bottom'){
    const last=await heads.nth(4).boundingBox();
    await page.mouse.move(last.x+last.width/2,last.y-2);
    await page.waitForTimeout(180);
    assert(await peek.isVisible(),'the bottom edge has no dead gap before the tip');
   }
   await hover(peek.locator('img'));
   assert(await peek.isVisible()&&await panel.isHidden());
   await peek.locator('img').click();await close();
   await heads.first().click();await close();
   if(edge==='top'||edge==='activity'){
    await page.emulateMedia({reducedMotion:'no-preference'});
    for(const button of [heads.first(),$('#meter')]){
     const box=await button.boundingBox(),x=Math.floor(box.x+box.width/2);
     await page.mouse.move(x,15);
     await page.mouse.click(x,0);
     // WebKit can report an old coordinate after AppKit resizes the window.
     await $('#notch').dispatchEvent('pointerleave',{pointerType:'mouse',clientX:20,clientY:700});
     await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
     await $('.contents.ready').waitFor();
     assert(await page.evaluate(x=>el('notch').contains(document.elementFromPoint(x,0)),x));
     await page.mouse.move(x,1);
     await page.mouse.move(x,0);
     await page.waitForTimeout(380);
     assert.equal(await panel.getAttribute('aria-hidden'),'false','top row stays inside the open panel');
     await page.mouse.move(24,700);
     await page.evaluate(()=>TodaSurface.hide()); // AppKit reports a real exit.
     await panel.waitFor({state:'hidden'});
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    console.log('PASS',edge,'top row click, stationary pointer, return to edge, real exit');
   }
   if(side){
    assert(await $('#meter').isHidden());
    await $('#pet').hover();await close();
   }else{
    await hover(heads.first());
    await page.emulateMedia({reducedMotion:'no-preference'});
    await usage.evaluate(b=>{
     window.counterChanges=[];
     window.counterObserver=new MutationObserver(ms=>counterChanges.push(...ms.map(m=>m.attributeName)));
     counterObserver.observe(b,{attributeFilter:['hidden','style']});
    });
    await hover($('#meter'));
    assert(await usage.isVisible()&&await peek.isHidden());
    await checkBounds(usage,edge+'-usage');
    const r=await usage.boundingBox(),counter=await $('#meter').boundingBox();
    assert(edge==='bottom'?r.y+r.height<=counter.y:r.y>=counter.y+counter.height);
    if(edge!=='bottom'){
     for(const dx of [-2,3,-3,1])await page.mouse.move(counter.x+dx,counter.y+10);
    }
    // Enter the lower/upper half before the previous spring would have finished.
    await page.mouse.move(counter.x+5,edge==='bottom'?counter.y-22:counter.y+counter.height+22);
    await hover(usage);
    assert.deepEqual(await usage.evaluate(b=>{
     counterObserver.disconnect();
     return [counterChanges,b.hidden,getComputedStyle(b).opacity,getComputedStyle(b).transform];
    }),[['hidden'],false,'1','none'],'one steady counter across padding, digits, dwell and tooltip');
    await page.emulateMedia({reducedMotion:'reduce'});
    await usage.click();await close();
    await $('#meter').click();await close();
    if(edge!=='bottom'){
     await hover($('#pet'));assert(await panel.isHidden());
     await $('#pet').click();await close();
     const rail=await $('#captainRail').boundingBox();
     await page.mouse.click(rail.x+1,rail.y+1);await close();
    }
   }
   await hover(heads.first());
   await page.evaluate(()=>window.dispatchEvent(new CustomEvent('notch:tasks',{detail:[]})));
   assert(await peek.isHidden()&&await panel.isHidden());
   if(side){await $('#pet').hover();await close()}
   else {await hover($('#meter'));await checkBounds(usage,edge+'-idle');await $('#meter').click();await close()}
   await page.evaluate(()=>window.dispatchEvent(new CustomEvent('notch:tasks',{detail:notchCaptains.demo()})));
   console.log('PASS',edge,'hover geometry, host dwell, click, idle');
  }
  await checkHorizontal(page);
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
