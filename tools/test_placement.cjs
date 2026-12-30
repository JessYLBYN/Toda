// Run after build_toda_desktop.cjs, in an isolated browser without live agents.
const {chromium}=require('playwright-core');
const {pathToFileURL}=require('node:url');
const path=require('node:path'),assert=require('node:assert/strict');
const middle=async loc=>{
 const r=await loc.boundingBox();
 return {x:r.x+r.width/2,y:r.y+r.height/2};
};
async function hoverEdge(page){
 await page.locator('#pet').hover();
 await page.locator('.contents.ready').waitFor();
}
async function checkAutoApply(browser){
 const page=await browser.newPage({locale:'zh-CN',viewport:{width:1512,height:982},reducedMotion:'reduce'});
 page.setDefaultTimeout(4500);
 const $=s=>page.locator(s);
 // The chosen edge is covered by the draggable preview, including its centre.
 const pick=async side=>{
  const target=$('#orderDesktop button[data-edge='+side+']');
  await (await target.getAttribute('aria-pressed')==='true'?$('#orderDock'):target).click();
 };
 const state=()=>page.evaluate(()=>[TodaPreferences.state.position,
  document.getElementById('notch').dataset.dock||'top',
  JSON.parse(localStorage.getItem('toda.ui.v1'))?.position||'top']);
 await page.goto(pathToFileURL(path.resolve(__dirname,'../output/Toda-Layout-More.html')).href);
 let old='top';
 for(const [side,link,destination] of [
  ['left','#generalTab','#generalPanel'],['right','#skinTab','#skinPanel'],
  ['bottom','#openHome','#homePanel'],['top','#chatMembers button','#chatPanel']
 ]){
  await pick('right');await pick(side);
  assert.deepEqual(await state(),[old,old,old]);
  assert(await $('#orderHint').isVisible());
  await $(link).first().click();
  // Wait past the normal pointer-leave timer. Moving the panel must not close it.
  await page.waitForTimeout(350);
  assert(await $(destination).isVisible(),link+' stays open after relocation');
  assert.deepEqual(await state(),[side,side,side]);
  if(await $('#preferences').isHidden())await $('#openSettings').click();
  await $('#orderTab').click();
  assert.equal(await $('#orderDock').getAttribute('data-edge'),side);
  old=side;
 }
 await pick('left');await pick('top');await $('#openHome').click();
 assert.deepEqual(await state(),['top','top','top']);
 await page.close();
 console.log('PASS preview isolation, apply on tab/home/chat navigation, retain new page and undo before leaving');
}
async function checkSkinSync(browser){
 const context=await browser.newContext({locale:'zh-CN',viewport:{width:1512,height:982},reducedMotion:'reduce'});
 context.setDefaultTimeout(6000);
 const errors=[];
 context.on('page',page=>page.on('pageerror',e=>errors.push(e.message)));
 const url=file=>pathToFileURL(path.resolve(__dirname,'..',file)).href;
 try{
  const settings=await context.newPage(),preview=await context.newPage();
  await settings.goto(url('output/Toda-Settings.html'));
  await preview.goto(url('output/Toda-Layout-More.html'));
  await preview.locator('#orderCrew').waitFor();
  const checkPaint=async skin=>{
   await preview.waitForFunction(skin=>{
    const card=skin==='christmas'?'classic':skin;
    if(document.querySelector('[name=skin]:checked').value!==card||TodaPreferences.state.skin!==skin)return false;
    if(card==='classic'&&document.getElementById('christmasHat').checked!==(skin==='christmas'))return false;
    const rail=[...document.querySelectorAll('#captainRail canvas')];
    const crew=[...document.querySelectorAll('#orderCrew canvas')];
    // The preview and live strip can have different backing resolutions.
    const pixels=c=>{
     const sample=document.createElement('canvas');
     sample.width=sample.height=44;
     const ctx=sample.getContext('2d');
     ctx.drawImage(c,0,0,44,44);
     return ctx.getImageData(0,0,44,44).data;
    };
    return crew.length===5&&crew.every((c,i)=>{
     if(c.pending||rail[i].pending||rail[i].parentElement.dataset.skin!==skin)return false;
     const a=pixels(c),b=pixels(rail[i]);
     // Chrome can use different antialiasing for mounted and offscreen canvases.
     return a.some(v=>v)&&a.reduce((sum,v,j)=>sum+Math.abs(v-b[j]),0)/a.length<8;
    });
   },skin);
  };
  // Race a pending portrait load against another selection, without an animation tick to repair it.
  const oldFrames=await preview.evaluateHandle(()=>{
   const select=skin=>document.querySelector('[name=skin][value='+skin+']').click();
   select('classic');
   const frames=[...document.querySelectorAll('#captainRail canvas')];
   document.getElementById('christmasHat').click();select('furfur');
   return frames;
  });
  await preview.waitForFunction(frames=>frames.every(c=>!c.pending),oldFrames);
  await oldFrames.dispose();
  await checkPaint('furfur');
  await preview.locator('#orderDesktop button[data-edge=right]').click();
  const prints=new Set();
  for(const skin of ['classic','christmas','furfur']){
   if(skin==='christmas')await settings.locator('#christmasHat').check();
   else{
    await settings.locator('[name=skin][value='+skin+']').check();
    if(skin==='classic')await settings.locator('#christmasHat').uncheck();
   }
   await checkPaint(skin);
   prints.add(await preview.locator('#orderCrew canvas').first().evaluate(c=>c.toDataURL()));
  }
  assert.equal(prints.size,3);
  assert.equal(await preview.locator('#orderDock').getAttribute('data-edge'),'right');
  assert.equal(await preview.evaluate(()=>TodaPreferences.state.position),'top');
  await preview.keyboard.press('Escape');
  await preview.locator('#dropdown').waitFor({state:'hidden'});
  const live=await context.newPage();
  await live.goto(url('notch-preview.html')+'?captains=many');
  await hoverEdge(live);
  for(const id of ['openSettings','orderTab'])await live.locator('#'+id).click();
  await live.locator('#orderCrew').waitFor();
  assert.equal(await live.locator('#orderDock').getAttribute('data-edge'),'right');
  const batches=await live.evaluate(async()=>{
   const results=[],tasks=notchCaptains.demo();
   for(let start=0;start<notchCaptains.roster.length;start+=5){
    const rows=notchCaptains.roster.slice(start,start+5).map(({id},i)=>({...tasks[i],captainId:id}));
    window.dispatchEvent(new CustomEvent('notch:tasks',{detail:rows}));
    const rail=[...document.querySelectorAll('#captainRail img')];
    const crew=[...document.querySelectorAll('#orderCrew img')];
    await Promise.all([...rail,...crew].map(img=>img.decode()));
    results.push(crew.length===rows.length&&new Set(crew.map(img=>img.src)).size===rows.length&&
     crew.every((img,i)=>img.src===rail[i].src&&img.src.includes('/furfur-motion-01/')));
   }
   return results;
  });
  assert.deepEqual(batches,Array(6).fill(true));
  assert.deepEqual(errors,[]);
  console.log('PASS current skin in two windows, rapid changes, all 30 captain IDs and Furfur substitutes');
 }finally{await context.close()}
}
async function checkOverflow(browser,width,cutout){
 const page=await browser.newPage({locale:'zh-CN',viewport:{width,height:width===320?568:982},reducedMotion:'reduce'});
 page.setDefaultTimeout(5000);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const file=path.resolve(__dirname,'../output/Toda-Layout-More.html');
 await page.goto(pathToFileURL(file).href+'?cutout='+cutout);
 const $=selector=>page.locator(selector);
 await $('#orderDock').waitFor();
 const more=$('#captainRail .captain-more');
 assert.equal(await more.textContent(),'+3');
 assert.equal(await $('#captainRail canvas').count(),5);
 assert.equal(await $('#captainRail .captain-extra').textContent(),'3');
 for(const side of ['top','left','right','bottom']){
  if(side!=='top')await $('#orderDesktop button[data-edge='+side+']').click();
  assert.equal(await $('#orderCrew canvas').count(),5);
  assert.equal(await $('#orderCrew .captain-overflow').textContent(),'+3');
  assert.equal(await $('#orderCrew [data-files]').getAttribute('data-files'),'3');
  assert(await page.evaluate(side=>{
   const rect=s=>document.querySelector(s).getBoundingClientRect();
   const board=rect('#orderDesktop'),badge=rect('#orderCrew .captain-overflow');
   const meter=rect('#orderMeter'),outer=rect('#captainRail .captain-overflow');
   const heads=[...document.querySelectorAll('#orderCrew>div')].map(c=>c.getBoundingClientRect());
   const vertical=['left','right'].includes(side);
   const last=Math.max(...heads.map(b=>vertical?b.bottom:b.right));
   const strip=rect('#captainRail'),top=side==='top';
   const visible=!vertical?[...heads,badge,meter]:[...heads,badge];
   const tasks=[...document.querySelectorAll('#captainRail canvas')].map(c=>c.getBoundingClientRect());
   return outer.left>=Math.max(...tasks.map(b=>b.right))&&
    strip.left>=0&&strip.right<=innerWidth+1&&Math.abs(badge.width-badge.height)<.1&&
    (!vertical?meter.width>0&&badge.right<=meter.left&&rect('#meter').right<=innerWidth+1:
     !meter.width&&!rect('#orderIsland').width&&rect('#meterRegion').width>0&&strip.top===0)&&
    (vertical?badge.top:badge.left)>=last&&
    visible.every(b=>b.left>=board.left-.5&&b.right<=board.right+.5&&
     b.top>=board.top-.5&&b.bottom<=board.bottom+.5);
  },side),'overflow placement at '+side+' '+width+' cutout '+cutout);
 }
 await page.keyboard.press('Escape');
 await $('#dropdown').waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>TodaPreferences.state.position),'bottom');
 assert.equal(await $('#notch').getAttribute('data-dock'),'bottom');
 const overflow=await middle(more);
 await page.mouse.click(overflow.x,overflow.y);
 await $('.contents.ready').waitFor();
 assert(await $('#listPanel').isVisible());
 assert.equal(await $('.running-task').count(),8);
 await $('#openSettings').click();
 const visible=$('#captainRail button:not(.captain-more)');
 for(const n of [7,6,5,4]){
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('notch:tasks',{detail:desk.list.slice(1)})));
  assert.equal(await visible.count(),Math.min(n,5));
  assert.equal(await $('#orderCrew canvas').count(),Math.min(n,5));
  assert.equal(await $('#captainRail .captain-overflow, #orderCrew .captain-overflow').count(),n>5?2:0);
  if(n>5)assert.equal(await more.textContent(),'+'+(n-5));
 }
 assert.deepEqual(errors,[]);
 console.log('PASS overflow, file badges, promotion and full list',width,'cutout',cutout);
 await page.close();
}
async function check(browser,file,width,height,touch=false){
 const page=await browser.newPage({locale:'zh-CN',viewport:{width,height},hasTouch:touch,
  reducedMotion:touch?'reduce':'no-preference',colorScheme:touch?'dark':'light'});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
 page.setDefaultTimeout(5000);
 const $=s=>page.locator(s),edge=side=>$('#orderDesktop button[data-edge='+side+']');
 const board=$('#orderDesktop'),crew=$('#orderCrew'),dock=$('#orderDock'),source=file==='notch-preview.html';
 await page.goto(pathToFileURL(path.resolve(__dirname,'..',file)).href);
 if(source){await $('#pet').click();await $('#openSettings').click()}
 if(!file.endsWith('Layout.html'))await $('#orderTab').click();
 await board.waitFor();await $('.contents.ready').waitFor();
 const joined=source||file.includes('Flat');
 assert.equal(await $('#notch').evaluate(n=>n.hasAttribute('data-joined')),joined);
 const live=await page.evaluate(()=>['captainRail','pet','meter'].map(id=>{
  const r=document.getElementById(id).getBoundingClientRect();
  return [r.left,r.right,r.width];
 }));
 assert(Math.abs(live[0][1]-live[1][0])<.6);
 if(joined){
  assert(live[1][2]<=18 && Math.abs(live[2][0]-live[1][1])<.6);
  assert(Math.abs((live[0][0]+live[2][1])/2-width/2)<1);
 }else assert(live[1][2]>18 && Math.abs((live[1][0]+live[1][1])/2-width/2)<1);
 const checkSide=async side=>{
  assert.equal(await dock.getAttribute('data-edge'),side);
  assert.equal(await board.locator('button[data-occupied]').count(),1);
  assert.equal(await edge(side).getAttribute('aria-pressed'),'true');
  assert(await board.evaluate((el,side)=>{
   const area=el.getBoundingClientRect(),rail=el.querySelector('#orderCrew'),r=rail.getBoundingClientRect();
   const close=(a,b)=>Math.abs(a-b)<.6;
   const base=el.querySelector('button').getBoundingClientRect();
   if(!close(r[side],area[side])||!rail.children.length||!close(el.querySelector('.order-bar').offsetWidth,el.offsetWidth))return false;
   if(!getComputedStyle(el).backgroundImage.startsWith('url('))return false;
   for(const b of el.querySelectorAll('button')){
    const s=b.dataset.edge,box=b.getBoundingClientRect(),t=getComputedStyle(b);
    const vertical=s==='left'||s==='right';
    if(!close(area[s],box[s])||!close(box.width,vertical?base.height:base.width)||
       !close(box.height,vertical?base.width:base.height))return false;
    if(!b.textContent.trim()||(t.backgroundColor==='rgba(0, 0, 0, 0)')!==(s===side))return false;
   }
   const artwork=[...rail.querySelectorAll('canvas,img')];
   const icons=artwork.map(c=>c.getBoundingClientRect());
   // Changing the edge or task count must never stretch the artwork to fit a target.
   const vertical=side==='left'||side==='right';
   const length=vertical?r.height:r.width,thickness=vertical?r.width:r.height;
   if(!vertical&&(length>base.width*1.13||thickness>=base.height))return false;
   const bar=el.querySelector('.order-bar').getBoundingClientRect();
   const unit=Math.min(bar.height/32,.0033*Math.min(area.width,area.height));
   const sideUnit=Math.min(unit,(area.height-2*base.height)/352);
   if(!close(thickness,vertical?40*sideUnit:bar.height))return false;
   if(side==='top'&&!close(r.bottom,bar.bottom))return false;
   const head=vertical?64*sideUnit:side==='bottom'||el.closest('[data-joined]')?30*unit:
    Math.min(30*unit,(r.right-area.left-19*unit)/5);
   if(!close(icons[0].width,head))return false;
   const meter=el.querySelector('#orderMeter'),m=meter.getBoundingClientRect();
   const island=el.querySelector('#orderIsland').getBoundingClientRect();
   const actual=document.querySelector('#meter');
   const digits=node=>[...node.querySelectorAll('.digit')].map(d=>d.firstChild.dataset.value+d.className).join();
   if(!vertical){
    if(!m.width||digits(meter)!==digits(actual)||meter.scrollWidth>meter.clientWidth+1)return false;
    if(!close(island.left,r.right)||m.right>area.right+1)return false;
    if(!icons.every(icon=>icon.top>=r.top-.1&&icon.bottom<=r.bottom+.1))return false;
    if(side==='bottom'){
     const dock=el.querySelector('#orderDock');
     if(getComputedStyle(dock).backgroundColor==='rgba(0, 0, 0, 0)'||!close(m.left,r.right))return false;
     if(!close(dock.getBoundingClientRect().width,r.width+island.width))return false;
    }else if(!el.closest('[data-joined]')){
     if(m.left-r.right<10||!close((r.right+m.left)/2,area.left+area.width/2))return false;
    }else if(Math.abs(m.left-r.right)>2||!close((r.left+m.right)/2,area.left+area.width/2))return false;
   }else{
    const dock=el.querySelector('#orderDock').getBoundingClientRect();
    if(!close(dock.width,r.width+island.width)||!close(dock.height,r.height))return false;
    if(m.width||island.width)return false;
    const style=getComputedStyle(el.querySelector('#orderDock'));
    if(style.backgroundColor!=='rgba(0, 0, 0, 0)'||style.overflow!=='hidden')return false;
    if(!icons.every((i,index)=>{
     const portion=(side==='right'?r.right-i.left:i.right-r.left)/i.width;
     const m=new DOMMatrix(getComputedStyle(artwork[index]).transform);
     const direction=artwork[index].parentElement.dataset.faceSide===side?-1:1;
     return m.a===direction&&m.d===1&&m.b===0&&m.c===0&&Math.abs(portion-.5)<.01;
    }))return false;
   }
   if(r.left<area.left-1||r.right>area.right+1||r.bottom>area.bottom+1)return false;
   if(vertical&&(r.top<bar.bottom-1||r.bottom>area.bottom-base.height+1))return false;
   const bottom=el.querySelector('button[data-edge=bottom]').getBoundingClientRect();
   if(!close(bottom.left-area.left,32*unit)||(side==='bottom'&&!close(r.left,bottom.left)))return false;
   return icons.every((b,i)=>b.width>0&&close(b.width,b.height)&&close(b.width,icons[0].width)&&
    (!i||(vertical?b.top>icons[i-1].top:b.left<icons[i-1].left)));
  },side),side+' layout and crop');
 };
 await checkSide('top');
 const start=async(origin=crew)=>{
  const a=await middle(origin);
  await page.mouse.move(a.x,a.y);await page.mouse.down();
 };
 const move=async loc=>{
  const b=await middle(loc);await page.mouse.move(b.x,b.y,{steps:8});
 };
 if(!source){
  assert.deepEqual(await crew.locator('[data-files]').evaluateAll(nodes=>nodes.map(n=>n.dataset.files)),['3']);
 }
 const totals=await page.evaluate(()=>{
  const digits=id=>[...document.querySelectorAll(id+' .digit:not(.unused)')].map(d=>d.firstChild.dataset.value).join('');
  return [null,0,1234567890,Number.MAX_SAFE_INTEGER,900,901].map(total=>{
   renderUsage({total:37},total,true);
   const m=document.getElementById('orderMeter');
   return [digits('#meter'),digits('#orderMeter'),m.scrollWidth<=m.clientWidth+1];
  });
 });
 assert.deepEqual(totals,['','0','1234567890',String(Number.MAX_SAFE_INTEGER),'900','901'].map(v=>[v,v,true]));
 assert.equal(await $('#orderMeter .digit').evaluateAll(nodes=>nodes.filter(n=>n.children.length>2).length),touch?0:1);
 await start($('#orderMeter'));await move(edge('bottom'));await page.mouse.up();await checkSide('bottom');
 await edge('top').click();await checkSide('top');
 for(const side of ['left','right','bottom','top']){
  await start();await move(board);assert(await dock.evaluate(c=>c.classList.contains('moving')));
  await move(edge(side));assert.equal(await dock.getAttribute('data-edge'),side);
  await page.mouse.up();await checkSide(side);
 }
 await start();await move(board);await page.mouse.up();await checkSide('top');
 await start();await move(edge('right'));await page.keyboard.press('Escape');await page.mouse.up();await checkSide('top');
 await edge('left').click();await checkSide('left');
 await edge('left').press('ArrowRight');await checkSide('right');
 if(touch){
  const session=await page.context().newCDPSession(page);
  const dispatch=(type,at)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:at?[at]:[]});
  await dispatch('touchStart',await middle(crew));
  await dispatch('touchMove',await middle(board));
  await dispatch('touchMove',await middle(edge('bottom')));
  await dispatch('touchEnd');await checkSide('bottom');
  await edge('right').tap();await checkSide('right');
 }
 assert.equal(await $('#saveOrder,#cancelOrder').count(),0);
 assert.equal(await page.evaluate(()=>TodaPreferences.state.position),'top');
 await edge('top').click();await checkSide('top');
 await edge('right').click();await page.keyboard.press('Escape');
 await $('#dropdown').waitFor({state:'hidden'});
 await page.reload();if(source)await hoverEdge(page);
 await board.waitFor();await $('.contents.ready').waitFor();await checkSide('right');
 for(const skin of ['classic','christmas','furfur']){
  await $('#skinTab').click();
  if(skin==='christmas')await $('#christmasHat').check();
  else await $('input[value='+skin+']').check();
  await $('#orderTab').click();await checkSide('right');
  await edge('left').click();await checkSide('left');
  await edge('right').click();await checkSide('right');
 }
 const issues=await page.evaluate(()=>{
  const get=id=>document.getElementById(id),bad=[];
  for(const lang of TodaI18n.locales){
   get('language-'+lang).click();
   const screen=get('orderDesktop'),panel=get('orderPanel'),hint=get('orderHint');
   for(const b of screen.querySelectorAll('button')){
    if(!b.textContent.trim()||b.scrollWidth>b.clientWidth+1||b.scrollHeight>b.clientHeight+1)bad.push([lang,b.dataset.edge]);
   }
   if(!hint.textContent||hint.textContent!==TodaI18n.preferences[lang].orderHint||
      hint.offsetWidth>panel.clientWidth||panel.scrollHeight>panel.clientHeight+1||
      hint.getBoundingClientRect().top<screen.getBoundingClientRect().bottom||
      (screen.clientWidth>=500&&hint.clientHeight>parseFloat(getComputedStyle(hint).lineHeight)+1))
    bad.push([lang,'hint']);
   screen.querySelector('[data-edge=bottom]').click();
   if(!hint.offsetHeight||TodaPreferences.state.position!=='right')bad.push([lang,'preview']);
   screen.querySelector('[data-edge=right]').click();
  }
  get('language-ar').click();
  return bad;
 });
 assert.deepEqual(issues,[]);await edge('left').click();await checkSide('left');
 if(file.endsWith('Layout.html')){
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('notch:tasks',{detail:[]})));
  assert.equal(await crew.locator('canvas').count(),5);
  assert.equal(await $('#captainRail button').count(),0);
  await $('#generalTab').click();
  assert.equal(await $('#notch').getAttribute('data-dock'),'left');
  await page.reload();await board.waitFor();await $('.contents.ready').waitFor();
  await checkSide('left');
 }
 assert.deepEqual(errors,[]);
 console.log('PASS',file,width,'four edges, drag/cancel, restore, skins, 33 languages',touch?'and touch':'');
 await page.close();
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  await checkAutoApply(browser);
  await checkSkinSync(browser);
  for(const width of [1512,320])for(const cutout of [1,0])await checkOverflow(browser,width,cutout);
  await check(browser,'output/Toda-Layout.html',1512,982);
  await check(browser,'output/Toda-Settings.html',320,568,true);
  await check(browser,'output/Toda-Layout-Flat.html',1512,982);
  await check(browser,'notch-preview.html',1152,760);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
