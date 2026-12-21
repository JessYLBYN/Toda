// Exercise real pointer paths on the standalone pages, without ?manual.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');

async function check(browser,file,width,skin){
 const page=await browser.newPage({viewport:{width,height:749},locale:'zh-CN'});
 page.setDefaultTimeout(4500);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const position=file==='Toda-Right.html'?'top':'right';
 await page.addInitScript(prefs=>localStorage.setItem('toda.ui.v1',JSON.stringify(prefs)),{position,skin});
 await page.goto(pathToFileURL(path.resolve(__dirname,'../output',file)).href);
 const panel=page.locator('#dropdown'),rail=page.locator('#captainRail');
 const move=(x,y)=>page.mouse.move(x,y);
 if(file==='Toda-Chat.html'){
  await page.locator('.contents.ready').waitFor();
  await page.keyboard.press('Escape');
 }
 await panel.waitFor({state:'hidden'});
 assert.equal(await page.locator('#notch').getAttribute('data-dock'),'right');
 assert.equal(await page.locator('#pointer').isHidden(),true,'no tour taking over the side launcher');
 const {x,y,width:w,height:h}=await rail.boundingBox();
 const right=x+w,step=h/5;
 assert.equal(step,64);
 assert.equal(w,40);
 assert.equal(await rail.locator('button').count(),5);
 assert.equal(right,width);
 // Count transient opens and closes, not just the state at the end.
 await page.evaluate(()=>{
  const trigger=document.getElementById('pet');
  window.changes=[];
  new MutationObserver(()=>changes.push(trigger.getAttribute('aria-expanded')))
   .observe(trigger,{attributeFilter:['aria-expanded']});
 });
 const changes=()=>page.evaluate(()=>window.changes.splice(0));
 await move(right-36,y+step/2);
 await page.waitForTimeout(185);
 await move(right-5,y+step/2);
 await move(5,35);
 await page.waitForTimeout(185);
 assert.deepEqual(await changes(),[],'blank margin and a quick pass must stay closed');
 for(let i=0;i<5;i++){
  const mid=y+step*(i+.5);
  for(let n=0;n<8;n++){
   // Cross the seam between heads, then the inner boundary of a single face.
   const offset=n%2?1:-1;
   if(i===0)await move(right-7,y+step+offset);
   else if(i===1)await move(right-(n%2?33:30),mid);
   else await move(right-1,mid+offset);
   await page.waitForTimeout(32);
  }
  await move(right-5,mid);
  await page.waitForTimeout(180);
  const tip=page.locator('#captainPeek');
  assert.deepEqual(await changes(),[],file+' head '+i+' must not open a panel');
  assert(await tip.isVisible());
  assert.equal(await tip.locator('#peekTitle').innerText(),await page.evaluate(i=>desk.list[i].title,i));
  const art=await tip.locator('canvas').boundingBox();
  assert.equal(art.width,3*(await rail.locator('canvas').nth(i).boundingBox()).width);
  await move(art.x+art.width/2,art.y+art.height/2);
  await page.waitForTimeout(180);
  assert(await tip.isVisible(),'keep the tip while moving to its enlarged face');
  if(i%2===0)await page.locator('#pet').hover();
  else await page.mouse.click(right-5,mid);
  await page.locator('.contents.ready').waitFor();
  assert.deepEqual(await changes(),['true'],file+' head click or lip hover opens exactly once');
  assert(await tip.isHidden());
  const box=await panel.boundingBox();
  await move(box.x+32,box.y+30);
  await move(right-1,mid);
  await page.waitForTimeout(570);
  assert.deepEqual(await changes(),[],'moving across the opening panel cannot dismiss it');
  await move(5,35);
  await panel.waitFor({state:'hidden'});
  assert.deepEqual(await changes(),['false'],'one close when leaving the panel');
 }
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('toda.ui.v1')).position),position);
 assert.deepEqual(errors,[]);
 console.log('PASS',file,width,skin,'5 heads, seams, jitter, edge, no false closes, unchanged position');
 await page.close();
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  await check(browser,'Toda-Chat.html',612,'furfur');
  await check(browser,'Toda-Desktop.html',1280,'classic');
  await check(browser,'Toda-Right.html',960,'christmas');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
