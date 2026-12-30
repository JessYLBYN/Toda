// Use the real panel, capture, skin, and native crop messages with offline data.
const {chromium}=require('playwright-core');
const path=require('node:path'),{pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
async function quickDrop(browser,file){
 const page=await browser.newPage({viewport:{width:1060,height:700},locale:'zh-CN'});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(4000);
 try{
  await page.goto(pathToFileURL(path.join(root,file)).href+'?manual&captains=many');
  await page.evaluate(()=>menu(true));
  await page.locator('.contents.ready').waitFor();
  const handle=page.locator('#dockGrip');
  const box=await handle.boundingBox(),scene=await page.locator('#desktopScene').boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+6);
  await page.mouse.down();
  await page.mouse.move(scene.x+2,scene.y+scene.height/2);
  await page.mouse.up();
  await page.waitForFunction(()=>document.getElementById('notch').dataset.dock==='left'&&!TodaDocking.busy);
  assert(await page.locator('#dropdown').isHidden());
  assert.equal(await page.locator('#captainRail button').count(),6);
  assert.deepEqual(errors,[]);
  console.log('PASS quick drop',file);
 }finally{await page.close()}
}
async function run(browser,skin,reducedMotion,cutout,bottom){
 const page=await browser.newPage({viewport:{width:1280,height:800},locale:'zh-CN',reducedMotion});
 const errors=[];
 page.on('pageerror',err=>{errors.push(err.message);console.error(err.message)});
 page.setDefaultTimeout(4200);
 await page.addInitScript(({cutout,bottom,skin})=>{
  window.todaScreen=[30,cutout,bottom];
  window.webkit={messageHandlers:{toda:{postMessage:m=>{if(m.bounds)window.crop=m}}}};
  localStorage.setItem('toda.ui.v1',JSON.stringify({position:'right',skin}));
 },{cutout,bottom,skin});
 const $=s=>page.locator(s);
 const move=(x,y,steps=1)=>page.mouse.move(x,y,{steps});
 const button=$('#pet'),grip=$('#dockGrip'),panel=$('#dropdown'),flight=$('#dockFlight');
 const tasks=n=>page.evaluate(n=>{
  window.dispatchEvent(new CustomEvent('notch:tasks',{detail:notchCaptains.demo().slice(0,n)}));
 },n);
 const shot=async name=>{
  if(!process.env.TODA_SHOTS||reducedMotion==='reduce')return;
  await page.screenshot({path:path.join(root,'output/playwright/docking',name+'.png')});
 };
 const state=()=>page.evaluate(()=>[TodaPreferences.state.position,document.getElementById('notch').dataset.dock||'top',
  JSON.parse(localStorage.getItem('toda.ui.v1')).position,window.crop.edge]);
 const at={top:[610,2],right:[1279,390],bottom:[48,799-bottom],left:[1,400],center:[630,390]};
 async function direct(handle,edge,hold=false){
  const origin=await state(),box=await handle.boundingBox();
  const x=Math.max(6,Math.min(1274,box.x+box.width/2)),y=Math.min(794-bottom,box.y+box.height/2);
  await move(x,y);
  await page.mouse.down();
  await page.waitForFunction(()=>window.crop.tracking);
  if(hold){
   await page.evaluate(([x,y])=>TodaSurface.enter(x,y),[x,y]);
   await page.waitForTimeout(175);
   assert(await panel.isHidden(),'holding the launcher suppresses hover');
  }
  await move(...at[edge],hold?8:1);
  assert.deepEqual(await state(),origin);
  await page.mouse.up();
  await page.waitForFunction(()=>!window.crop.tracking&&!TodaDocking.busy);
  await page.waitForTimeout(150);
  assert.deepEqual(await state(),edge==='center'?origin:Array(4).fill(edge));
  assert(await panel.isHidden(),'release from '+origin[0]+' to '+edge+' must not open the panel');
  assert(await $('#usageBubble').isHidden());
 }
 const open=async()=>{
  await page.evaluate(()=>TodaSurface.show());
  await $('.contents.ready').waitFor();
 };
 const tokenBubble=async()=>{
  const bubble=$('#usageBubble');
  await $('#meter').hover();
  await page.waitForFunction(()=>!document.getElementById('usageBubble').hidden&&!frame);
  const r=await bubble.boundingBox();
  const [left,top,right,bottom]=await page.evaluate(()=>window.crop.bounds.at(-1));
  assert(Math.floor(left)<=r.x&&Math.ceil(right)>=r.x+r.width,'full token bubble width');
  assert(Math.floor(top)<=r.y&&Math.ceil(bottom)>=r.y+r.height,'full token bubble height');
  await move(r.x+12,r.y+r.height-3);
  assert(await bubble.isVisible()&&await panel.isHidden(),'hover into the lower half');
  await move(...at.center);
  await bubble.waitFor({state:'hidden'});
  await page.waitForFunction(()=>window.crop.bounds.every(b=>b[3]<=30));
 };
 const liveActivity=async working=>{
  // A menu-bar Live Activity is positioned by the OS and may be off-centre.
  for(const left of [636,733]){
   await page.evaluate(left=>TodaSurface.screen(30,206,0,left,left+65),left);
   await page.waitForFunction(left=>window.crop.bounds.at(-1)[0]===left+65,left);
   const {bounds,meterWidth}=await page.evaluate(()=>window.crop);
   assert.equal(bounds.length,working?2:1);
   if(working)assert.equal(bounds[0][2],left);
   assert.equal(Math.ceil(bounds.at(-1)[2]-bounds.at(-1)[0]),meterWidth);
   await move(left+32,15);
   assert(await panel.isHidden());
   await tokenBubble();
  }
  await open();
  assert(await page.evaluate(()=>window.crop.bounds.every(([x,y,r])=>y>=30||r<=733||x>=798)));
  await page.evaluate(()=>TodaSurface.hide(true));
  await panel.waitFor({state:'hidden'});
  await page.evaluate(()=>TodaSurface.screen(30,206,0));
  assert.equal(await $('#notch[data-activity],#notch[data-joined]').count(),0);
  assert.equal((await button.boundingBox()).width,206);
  await page.evaluate(([gap,bottom])=>TodaSurface.screen(30,gap,bottom),[cutout,bottom]);
  assert.equal(await $('#notch[data-joined]').count(),cutout?0:1);
 };
 const start=async (handle=grip)=>{
  const box=await handle.boundingBox();
  await move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();
  await move(574,324,6);
  await flight.waitFor();
  await page.waitForFunction(()=>window.crop.dragging);
 };
 async function drop(edge,active=false){
  const old=await state();
  await start();
  await move(...at[edge],6);
  await page.waitForFunction(edge=>document.getElementById('dockFlight')?.dataset.target===edge,edge);
  assert.deepEqual(await state(),old,'no persistence while dragging');
  if(active){
   assert.equal(await $('#dockFlight .dock-passenger').count(),6);
   assert.equal(await $('#dockFlight .captain-overflow').innerText(),'+6');
   assert.equal(await $('#dockFlight .captain-extra').first().innerText(),'3');
  }else assert.equal(await $('#dockFlight .digit').count(),8);
  if(reducedMotion!=='reduce'){
   await page.waitForTimeout(260);
   await shot((active?'active-':'idle-')+edge+'-carry');
  }
  await page.mouse.up();
  if(reducedMotion!=='reduce'){
   await page.waitForTimeout(172);
   await shot((active?'active-':'idle-')+edge+'-arrive');
  }
  await flight.waitFor({state:'detached'});
  await page.waitForFunction(()=>!window.crop.moving);
  await page.waitForTimeout(170);
  assert.deepEqual(await state(),Array(4).fill(edge));
  assert(await panel.isHidden(),'no bounce open on release at '+edge);
  await shot((active?'active-':'idle-')+edge+'-rest');
 }
 try{
  await page.goto(pathToFileURL(path.join(root,'notch-preview.html')).href+'?captains=many');
  await page.addStyleTag({path:path.join(__dirname,'macos/Surface.css')});
  await page.addScriptTag({path:path.join(__dirname,'macos/Surface.js')});
  await tasks(0);
  await page.evaluate(()=>renderUsage({total:87654321,input:86543210,output:1111111},9999999,false));
  await page.waitForFunction(()=>window.crop?.lip&&window.crop.bounds.length===1);
  assert.deepEqual(await button.boundingBox(),{x:1266,y:368,width:14,height:64});
  await direct(button,'top',true);
  await direct($('#meter'),'bottom');
  await direct($('#meter'),'left');
  await direct(button,'right');
  console.log('PASS',skin,'idle lip and token drags');
  await move(2,400);await page.waitForTimeout(190);assert(await panel.isHidden());
  await move(1278,400);await $('.contents.ready').waitFor();
  await start();await page.keyboard.press('Escape');await page.mouse.up();
  await flight.waitFor({state:'detached'});
  assert.deepEqual(await state(),Array(4).fill('right'));
  assert(await panel.isVisible());
  await start($('#menuSummary'));await move(...at.center);await page.mouse.up();
  await flight.waitFor({state:'detached'});
  assert.deepEqual(await state(),Array(4).fill('right'));
  assert(await panel.isVisible());
  for(const side of ['left','bottom','top','right']){
   await open();await drop(side);
   assert.equal(await $('#meterRegion').isVisible(),['top','bottom'].includes(side));
   if(side==='top'){await tokenBubble();await liveActivity(false)}
   if(side==='bottom'){
    const r=await $('#meterRegion').boundingBox();
    assert.equal(r.y+r.height,800-bottom);
    assert.equal(await $('#meter .digit').count(),8);
    await move(618,468);await move(r.x+32,r.y+10);
    await $('#usageBubble').waitFor();
    await page.waitForTimeout(220);
    assert(await panel.isHidden(),'idle bottom hover only shows usage');
    await $('#meter').click();
    await $('.contents.ready').waitFor();
   }
   if(side==='left'||side==='right'){
    assert.equal(await $('#pet img, #pet canvas').count(),0);
    assert.equal((await button.boundingBox()).width,14);
   }
  }
  if(!cutout){
   await page.evaluate(()=>TodaPreferences.dockTo('top'));
   await move(615,317);
   for(const n of [0,1,5,11,0]){
    await tasks(n);
    await page.waitForFunction(n=>window.crop.edge==='top'&&window.crop.bounds.length===(n?2:1),n);
    const layout=await page.evaluate(()=>{
     const pet=document.getElementById('pet'),strip=pet.parentElement.getBoundingClientRect();
     const rail=document.getElementById('captainRail').getBoundingClientRect();
     const digits=document.querySelectorAll('#meter .digit');
     const first=digits[0].getBoundingClientRect().left,last=digits[digits.length-1].getBoundingClientRect().right;
     return {heads:document.querySelectorAll('#captainRail img').length,placeholder:pet.children.length,
      separator:getComputedStyle(pet,'::before').content,preview:getComputedStyle(document.getElementById('orderIsland'),'::before').content,
      mid:((rail.width?rail.left:strip.left)+strip.right)/2,spacing:rail.width?first-rail.right:0,digitMid:(first+last)/2};
    });
    assert.equal(layout.placeholder,0);
    assert.equal(layout.heads,Math.min(5,n));
    assert.equal(layout.separator,'none');assert.equal(layout.preview,'none');
    assert(Math.abs(layout.mid-640)<1);
    if(n)assert(layout.spacing>=0&&layout.spacing<=9);
    else assert(Math.abs(layout.digitMid-640)<1);
   }
   await button.hover();await page.waitForTimeout(180);
   assert(await panel.isHidden(),'flat padding does not auto-open');
   await button.click();
   await $('.contents.ready').waitFor();
   await page.keyboard.press('Escape');
   await panel.waitFor({state:'hidden'});
   console.log('PASS flat top, idle/1/5/overflow/idle, no divider, hover');
  }
  await tasks(11);
  await $('#captainRail button').first().waitFor();
  const head=$('#captainRail button:not(.captain-more) img').first();
  await direct(head,'top',true);
  await direct(head,'center');
  await direct(head,'bottom');
  await direct(head,'left');
  await direct(head,'right');
  await open();
  const chatHead=$('#chatMembers .chat-person').first();
  await direct(chatHead,'left');
  assert(await $('#chatPanel').isHidden(),'dragging a sidebar avatar must not start a chat');
  await open();
  await direct($('.task-avatar img').first(),'right');
  console.log('PASS',skin,'direct captain drags, cancel, sidebar and task list');
  for(const side of ['bottom','right','top','left']){
   await open();await drop(side,true);
   if(side==='top'){await tokenBubble();await liveActivity(true)}
   const r=await $('#captainRail').boundingBox();
   assert.equal(r.height>r.width,side==='left'||side==='right');
   assert.equal(await $('#meterRegion').isVisible(),['top','bottom'].includes(side));
   assert.equal(await $('#captainRail img').count(),5);
   assert.equal(await $('#captainRail .captain-overflow').innerText(),'+6');
   assert.equal(await $('#captainRail .captain-extra').first().innerText(),'3');
  }
  await open();await $('#openSettings').click();await $('#orderTab').click();
  await $('#orderDesktop [data-edge=top]').first().click();
  assert.deepEqual(await state(),Array(4).fill('left'));
  await start();await tasks(0);
  await page.waitForFunction(()=>!document.querySelector('#dockFlight .dock-passenger'));
  await move(...at.right);await page.mouse.up();
  await flight.waitFor({state:'detached'});
  await page.waitForFunction(()=>window.crop.lip&&window.crop.bounds.length===1);
  assert.deepEqual(await state(),Array(4).fill('right'));
  await open();
  assert.equal(await $('#orderDock').getAttribute('data-edge'),'right');
  await $('#chatMembers button').first().click();
  const input=$('#chatInput');
  await input.fill('draft');
  const r=await input.boundingBox();
  await move(r.x+8,r.y+12);await page.mouse.down();await move(...at.left);await page.mouse.up();
  assert.equal(await flight.count(),0);
  assert.equal(await input.inputValue(),'draft');
  assert.deepEqual(await state(),Array(4).fill('right'));
  assert.deepEqual(errors,[]);
  console.log('PASS',skin,reducedMotion,'4 edges idle/working, native crop, cancellation, settings, mid-drag completion, draft');
 }catch(e){
  console.error(await page.evaluate(()=>[window.crop,window.TodaDocking?.busy,document.getElementById('desktopScene').dataset.moving,
   document.querySelector('#dropdown')?.getAttribute('aria-hidden'),document.querySelector('#notch')?.dataset.dock]));
  throw e;
 }finally{await page.close()}
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  await quickDrop(browser,'notch-preview.html');
  await quickDrop(browser,'output/Toda-Home.html');
  await run(browser,'furfur','no-preference',190,72);
  await run(browser,'classic','reduce',0,0);
  await run(browser,'christmas','reduce',210,0);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
