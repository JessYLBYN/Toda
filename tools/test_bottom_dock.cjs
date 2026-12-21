// Isolated desktop and local-service fixtures. Never operate the system Dock.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const path=require('node:path'),{pathToFileURL}=require('node:url');
async function desktop(browser){
 const page=await browser.newPage({viewport:{width:960,height:700},locale:'zh-CN'});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.setDefaultTimeout(5000);
 const $=s=>page.locator(s),rail=$('#captainRail'),dock=$('#dock');
 const pick=side=>$('#orderDesktop button[data-edge='+side+']').click();
 await page.goto(pathToFileURL(path.resolve(__dirname,'../output/Toda-Layout-More.html')).href);
 await $('.contents.ready').waitFor();
 const moveTo=async button=>{
  const r=await button.boundingBox();
  await page.mouse.move(r.x+r.width/2,r.y+r.height/2);
 };
 const launcher=rail.locator('button').first();
 let previous='top';
 for(const side of ['left','right','bottom']){
  await pick(side);
  assert.equal(await page.evaluate(()=>TodaPreferences.state.position),previous);
  assert.equal(await $('#notch').getAttribute('data-dock')||'top',previous);
  if(side==='left')await page.mouse.move(60,80);
  else if(side==='right')await page.keyboard.press('Escape');
  else await page.mouse.click(850,60);
  await $('#dropdown').waitFor({state:'hidden'});
  await rail.waitFor();
  assert.equal(await $('#notch').getAttribute('data-dock'),side);
  // The demo animates the canvas back from its sideways peek on a dock change.
  await rail.evaluate(node=>Promise.all(node.getAnimations({subtree:true})
   .filter(a=>a.transitionProperty==='transform').map(a=>a.finished)));
  assert(await rail.evaluate((node,side)=>{
   const r=node.getBoundingClientRect(),s=getComputedStyle(node);
   if(side==='bottom'){
    const island=document.querySelector('#notch > .island'),meter=island.getBoundingClientRect();
    return r.x===32&&r.height===32&&r.right===meter.left&&r.y===meter.y&&r.height===meter.height&&
     s.backgroundColor!=='rgba(0, 0, 0, 0)'&&s.backgroundColor===getComputedStyle(island).backgroundColor&&
     getComputedStyle(island).borderTopLeftRadius==='0px'&&
     [...node.querySelectorAll('canvas,img')].every(c=>{
      const h=c.getBoundingClientRect();
      return h.width===30&&h.top===r.top+1&&h.bottom===r.bottom-1&&h.left>=r.left&&h.right<=r.right;
     });
   }
   return r.width===40&&r.height===5*64+32&&s.backgroundColor==='rgba(0, 0, 0, 0)'&&s.boxShadow==='none'&&s.overflow==='hidden'&&
    [...node.querySelectorAll('canvas,img')].every(c=>{
     const h=c.getBoundingClientRect();
     const exposed=side==='left'?h.right-r.left:r.right-h.left;
     const m=new DOMMatrix(getComputedStyle(c).transform);
     const offCentre=['02-ring','03-worm'].includes(c.parentElement.dataset.captain);
     const direction=side==='right'&&offCentre?-1:1;
     return m.a===direction&&m.d===1&&m.b===0&&m.c===0&&h.width===64&&h.height===64&&Math.abs(exposed-32)<.1;
    });
  },side));
  const slot=await launcher.boundingBox();
  const blankX=side==='left'?slot.x+slot.width-2:side==='right'?slot.x+2:slot.x+slot.width/2;
  const blankY=side==='bottom'?slot.y+2:slot.y+slot.height/2;
  await page.mouse.move(blankX,blankY);
  await page.waitForTimeout(180);
  assert(await $('#dropdown').isHidden(),side+' empty space beside the face is not a launcher');
  await moveTo(launcher);
  await page.mouse.move(850,60);
  await page.waitForTimeout(180);
  assert(await $('#dropdown').isHidden(),side+' passing over a head must not flash the panel');
  await moveTo(launcher);await page.waitForTimeout(320);
  assert(await $('#dropdown').isHidden()&&await $('#captainPeek').isVisible());
  const face=await launcher.locator('canvas').boundingBox(),large=await $('#captainPeek canvas').boundingBox();
  assert.equal(large.width,face.width*3);
  assert(large.x>=0&&large.x+large.width<=960&&large.y>0&&large.y+large.height<=700);
  if(side==='right'){
   const right=slot.x+slot.width,y=slot.y+slot.height/2;
   // The pointer stays on the same half-face, even though it travels
   // farther than the movement threshold used by the top launcher.
   for(let i=0;i<6;i++){
    await page.mouse.move(right-(i%2?12:4),y);
    await page.waitForTimeout(45);
   }
   assert(await $('#captainPeek').isVisible()&&await $('#dropdown').isHidden(),'moving inside the face keeps its tip');
   await moveTo($('#pet'));await $('.contents.ready').waitFor();
   await page.mouse.move(right,y);
   await page.waitForTimeout(340);
   assert.equal(await $('#pet').getAttribute('aria-expanded'),'true','a brief outward overshoot keeps it open');
   await page.mouse.move(right-1,y);
   await page.waitForTimeout(270);
   assert.equal(await $('#pet').getAttribute('aria-expanded'),'true','the last pixel cancels dismissal');
   // Simulate a leave caused by hiding the launcher under the pointer.
   await page.mouse.move(right-8,y);
   await $('#notch').dispatchEvent('pointerleave',{pointerType:'mouse',clientX:right-8,clientY:y});
   await page.waitForTimeout(310);
   assert.equal(await $('#pet').getAttribute('aria-expanded'),'true','ignore stale leave inside the panel');
   await page.mouse.move(right,y);
   await $('#dropdown').waitFor({state:'hidden'});
   await page.mouse.click(right-1,y);
  }else if(side==='left')await moveTo($('#pet'));
  else await launcher.click();
  await $('#orderDesktop').waitFor();
  await $('.contents.ready').waitFor();
  assert(await rail.isHidden()&&await $('#captainPeek').isHidden());
  const box=await $('#dropdown').boundingBox();
  assert.equal(side==='left'?box.x:side==='right'?960-box.x-box.width:700-box.y-box.height,0);
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.move(850,60);
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.waitForTimeout(310);
  assert(await $('#orderDesktop').isVisible()&&await $('#pet').getAttribute('aria-expanded')==='true',
   side+' moving back inside cancels dismissal');
  previous=side;
 }
 await page.mouse.move(900,80);
 await $('#dropdown').waitFor({state:'hidden'});
 const bottom=async locator=>{const r=await locator.boundingBox();return r.y+r.height};
 assert.equal(await bottom(rail),700);
 await page.mouse.move(480,699);
 await page.waitForFunction(()=>document.querySelector('#notch').hasAttribute('data-raised'));
 await page.waitForTimeout(390);
 assert(await bottom(rail)<(await dock.boundingBox()).y);
 await dock.locator('img').first().hover();
 await page.waitForTimeout(180);
 assert(await bottom(rail)+5<=(await dock.locator('img').first().boundingBox()).y);
 await page.mouse.move(480,350);
 await page.waitForFunction(()=>document.querySelector('#captainRail').getBoundingClientRect().bottom===innerHeight);
 await page.setViewportSize({width:1512,height:982});
 await page.mouse.move(756,981);
 await page.waitForTimeout(380);
 assert((await dock.boundingBox()).y<982);
 assert.equal(await bottom(rail),982,'horizontal clearance avoids unnecessary movement');
 await page.mouse.move(756,400);
 assert(await $('#meter').isVisible(),'a working bottom rail includes token usage');
 await $('#meter').hover();await $('#usageBubble').waitFor();
 assert(await $('#dropdown').isHidden());
 await page.mouse.move(756,400);
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('notch:tasks',{detail:[]})));
 assert(await $('#meter').isVisible(),'an idle bottom rail embeds the live counter');
 assert.equal(await bottom($('#meterRegion')),982);
 assert.equal(await $('#meter .digit').count(),await $('#orderMeter .digit').count());
 await $('#meter').click();
 await $('#orderDesktop').waitFor();
 assert(await $('#meter').isHidden(),'opening the panel conceals the idle counter');
 await pick('top');
 await page.keyboard.press('Escape');
 await $('#dropdown').waitFor({state:'hidden'});
 assert(await $('#meter').isVisible());
 assert.deepEqual(errors,[]);
 await page.close();
 console.log('PASS draft isolation, full bottom faces, clipped side heads, panel anchors, hover in/out, Dock overlap, magnification, return, wide screen, empty rail');
}
async function workArea(browser){
 const page=await browser.newPage({viewport:{width:1512,height:982},reducedMotion:'reduce'});
 page.setDefaultTimeout(4000);
 const origin='http://127.0.0.1:17389';
 let inset=72;
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==origin)return route.abort();
  if(url.pathname==='/display.json')return route.fulfill({json:{screens:[
   {x:-1512,y:0,width:1512,height:982,gap:132,bottomInset:45},
   {x:0,y:0,width:1512,height:982,gap:0,bottomInset:inset}
  ]}});
  if(url.pathname==='/display.js')return route.fulfill({path:path.join(__dirname,'../assets/notch/display.js')});
  return route.fulfill({contentType:'text/html',body:'<body style="margin:0"><div id="desktopScene" style="height:982px"><div id="notch" data-dock="bottom"></div></div><script src="/display.js"></script>'});
 });
 await page.addInitScript(()=>{
  for(const [name,value] of Object.entries({screenX:0,screenY:0,outerWidth:1512,outerHeight:982}))
   Object.defineProperty(window,name,{value,configurable:true});
 });
 await page.goto(origin);
 const lift=px=>page.waitForFunction(px=>document.getElementById('notch').style.getPropertyValue('--lift')===px+'px',px);
 await lift(80);
 await page.evaluate(()=>{Object.defineProperty(window,'outerHeight',{value:910});window.dispatchEvent(new Event('resize'))});
 await lift(0); // The window already ends at the top of the Dock.
 inset=1;
 await Promise.all([page.waitForResponse(origin+'/display.json'),
  page.evaluate(()=>{Object.defineProperty(window,'outerHeight',{value:982});window.dispatchEvent(new Event('focus'))})]);
 await lift(0);
 await page.evaluate(()=>window.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',screenY:981})));
 await lift(104);
 await page.evaluate(()=>window.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',screenY:350})));
 await lift(0);
 await page.close();
 console.log('PASS work area inset, existing window clearance, auto-hide anticipation and return');
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{await desktop(browser);await workArea(browser)}finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
