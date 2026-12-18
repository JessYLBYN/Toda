const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const page=await browser.newPage({viewport:{width:1512,height:982},reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  for(const theme of ['light','dark']){
   await page.emulateMedia({colorScheme:theme});
   await page.goto(pathToFileURL(path.resolve(__dirname,'../notch-preview.html')).href+'?captains=many&cutout=1'+(theme==='dark'?'&captainStyle=classic':''));
   const roster=require('../assets/notch/captain-motion-01/manifest.json').characters;
   assert.deepEqual(await page.evaluate(()=>window.portraitNames),Object.fromEntries(roster.map(c=>[c.id,c.name])));
   assert(await page.evaluate(()=>Object.entries(portraitNames).every(([id,name])=>{
    const tag='Captain-'+Number(id.slice(0,2));
    return notchCaptains.displayName(tag)===name && notchCaptains.mentionTag(name.toUpperCase())===tag && notchCaptains.mentionTag(tag)===tag;
   })));
   const buttons=page.locator('#captainRail button:not(.captain-more)'),more=page.locator('.captain-more'),peek=page.locator('#captainPeek');
   const meter=await page.locator('#meter').boundingBox();
   assert.equal(await buttons.count(),5);assert.equal(await more.textContent(),'+6');
   assert((await more.getAttribute('aria-label')).endsWith('+6'));
   assert.equal(await buttons.first().locator('span').innerText(),'3');
   assert(!(await buttons.nth(1).locator('span').isVisible()));assert(!(await buttons.nth(2).locator('span').isVisible()));
   await page.locator('#captainRail img').evaluateAll(imgs=>Promise.all(imgs.map(i=>i.decode())));
   const before=await buttons.nth(1).boundingBox();await buttons.first().hover();await peek.waitFor();
   assert.equal(await peek.locator('#captainName').innerText(),'Milo');
   assert.equal(await peek.locator('strong').innerText(),'桌宠');assert.equal(await peek.locator('time').innerText(),'12m');
   assert.equal(await peek.locator('span').innerText(),'Thinking · gpt-6.2-sol');assert(!(await page.locator('#dropdown').isVisible()));
   assert.deepEqual(before,await buttons.nth(1).boundingBox());assert((await peek.locator('img').boundingBox()).width>(await buttons.first().locator('img').boundingBox()).width);
   await page.screenshot({path:'/tmp/notch-captains-'+theme+'.png',clip:{x:382,y:0,width:624,height:119}});
   await buttons.nth(1).hover();assert.equal(await peek.locator('strong').innerText(),'头像预览');
   await more.click();assert(await page.locator('#listPanel').isVisible());assert.equal(await page.locator('.running-task').count(),11);
   assert.equal(await page.locator('.captain-number').first().innerText(),'Milo');
   await page.keyboard.press('Escape');
   const send=tasks=>page.evaluate(tasks=>window.dispatchEvent(new CustomEvent('notch:tasks',{detail:tasks})),tasks);
   const items=await page.evaluate(()=>notchCaptains.demo());
   items[1].captainId=items[0].captainId; // Same agent and artwork, still two independent tasks.
   for(const n of [5,6,17,105,512,4,5]){
    await send(Array.from({length:n},(_,i)=>({...items[i%items.length],id:'task-'+i})).reverse());
    assert.equal(await buttons.count(),Math.min(5,n));
    assert.equal(await more.count(),Number(n>5));
    assert.equal(await page.locator('.running-task').count(),n);
    if(n>5){
     assert.equal(await more.textContent(),'+'+(n-5));
     assert(await more.locator('.captain-overflow').evaluate(circle=>
      circle.scrollWidth<=circle.clientWidth+1 && circle.offsetWidth===circle.offsetHeight));
    }
   }
   await send(items.slice(0,5).reverse());
   await buttons.first().focus();assert.equal(await peek.locator('strong').innerText(),'桌宠');
   items[0].modifiedFiles=['src/a.js','src/a.js','src/b.js'];await send(items);
   assert.equal(await buttons.first().locator('span').innerText(),'2');
   items[0].modifiedFiles=['src/a.js'];items[1].modifiedFileCount=12;await send(items);
   assert(!(await buttons.first().locator('span').isVisible()));assert.equal(await buttons.nth(1).locator('span').innerText(),'12');
   items[0].active=false;await send(items);
   assert.equal(await more.textContent(),'+5');
   assert.equal(await buttons.count(),5);
   assert(!(await peek.isVisible()));await buttons.first().focus();
   assert.equal(await peek.locator('strong').innerText(),'头像预览');assert.equal(await buttons.first().locator('span').innerText(),'12');
   delete items[1].modifiedFileCount;await send(items);assert(!(await buttons.first().locator('span').isVisible()));
   await send([]);assert.equal(await buttons.count(),0);assert(!(await peek.isVisible()));assert.deepEqual(meter,await page.locator('#meter').boundingBox());
  }
  assert.deepEqual(errors,[]);console.log('Verified both themes: 5 visible, overflow through +507, independent file counts, full list, hover, removal and stable meter.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
