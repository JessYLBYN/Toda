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
   for(const height of [22,24,30,38,32]){
    assert(await page.evaluate(height=>{
     document.getElementById('desktopScene').style.setProperty('--bar-height',height+'px');
     const rail=document.getElementById('captainRail').getBoundingClientRect();
     return [...document.querySelectorAll('#captainRail img')].every(img=>{
      const r=img.getBoundingClientRect(),slot=img.parentElement.getBoundingClientRect();
      return r.width===height-2&&r.height===r.width&&r.top===rail.top+1&&r.bottom===rail.bottom-1&&
       r.left>=slot.left&&r.right<=slot.right;
     });
    },height),'top artwork at '+height+'px');
   }
   const before=await buttons.nth(1).boundingBox();await buttons.first().hover();await peek.waitFor();
   assert.equal(await peek.locator('#captainName').innerText(),'Milo');
   assert.equal(await peek.locator('strong').innerText(),'桌宠');assert.equal(await peek.locator('time').innerText(),'12m');
   assert.equal(await peek.locator('span').innerText(),'Thinking · gpt-6.2-sol');assert(!(await page.locator('#dropdown').isVisible()));
   assert.deepEqual(before,await buttons.nth(1).boundingBox());assert((await peek.locator('img').boundingBox()).width>(await buttons.first().locator('img').boundingBox()).width);
   await page.screenshot({path:'/tmp/notch-captains-'+theme+'.png',clip:{x:382,y:0,width:624,height:119}});
   await buttons.nth(1).hover();assert.equal(await peek.locator('strong').innerText(),'头像预览');
   await more.click();assert(await page.locator('#listPanel').isVisible());assert.equal(await page.locator('.running-task').count(),11);
   const face=page.locator('.task-avatar').first();
   assert.equal(await face.getAttribute('aria-label'),'Milo');
   for(const skin of ['christmas','furfur','classic']){
    await page.evaluate(skin=>{
     TodaPreferences.state.skin=skin;
     window.dispatchEvent(new CustomEvent('toda:preference',{detail:'skin'}));
    },skin);
    assert(await page.evaluate(async()=>{
     const tasks=notchCaptains.sorted(notchCaptains.demo()),rows=[...document.querySelectorAll('.running-task')];
     await Promise.all(rows.map(row=>row.querySelector('img').decode()));
     return rows.length===tasks.length&&rows.every((row,i)=>{
      const img=row.querySelector('.task-avatar img'),t=tasks[i];
      const rail=document.querySelectorAll('#captainRail img')[i];
      return img.getAttribute('src')===notchCaptains.image(t)&&(!rail||rail.src===img.src)&&
       img.width===40&&img.height===40&&img.getBoundingClientRect().right<row.querySelector('.task-description').getBoundingClientRect().left&&
       row.querySelector('.task-description strong').textContent===t.title&&row.querySelector('.task-description p').textContent===t.description&&
       row.querySelector('.task-runtime p').textContent===t.model&&row.querySelector('.task-runtime strong').textContent.startsWith(notchCaptains.age(t,true).slice(0,-2));
     });
    }),'working avatars and metadata for '+skin);
   }
   const clock=page.locator('.task-runtime strong').first();
   const firstTime=await clock.textContent(),sameImage=await face.locator('img').elementHandle();
   await page.waitForFunction(t=>document.querySelector('.task-runtime strong').textContent!==t,firstTime,{timeout:3200});
   assert(await sameImage.evaluate(img=>img.isConnected),'time updates without restarting the avatar');
   assert(await page.evaluate(()=>{
    const [task]=notchCaptains.demo();
    task.title='A very long task '.repeat(10);
    task.model='model-with-a-long-name-'.repeat(5);
    task.startedAt=new Date(Date.now()-3661000).toISOString();
    window.dispatchEvent(new CustomEvent('notch:tasks',{detail:[task]}));
    const row=document.querySelector('.running-task');
    return row.scrollWidth<=row.clientWidth+1&&row.querySelector('.task-runtime strong').textContent.startsWith('01:01:')&&
     row.querySelector('.task-runtime p').title===task.model&&row.querySelector('.task-description strong').title===task.title&&
     row.querySelector('.task-description strong').offsetWidth>80;
   }),'hours and long task/model fields');
   const send=tasks=>page.evaluate(tasks=>window.dispatchEvent(new CustomEvent('notch:tasks',{detail:tasks})),tasks);
   const items=await page.evaluate(()=>notchCaptains.demo());
   const toggle=page.locator('#completedToggle'),done=page.locator('#completedTasks');
   const closed=(i,status='Completed')=>({...items[i],active:false,status,endedAt:Date.now()-1000});
   assert(await toggle.isHidden());
   await send([items[0],closed(1),closed(2),closed(3,'Cancelled')]);
   assert.equal(await buttons.count(),1);
   assert.equal(await page.locator('#completedCount').textContent(),'2');
   assert.equal(await page.locator('#currentTasks .running-task').count(),1);
   assert(await page.locator('#otherTasks .task-heading span').isVisible());
   assert.equal(await toggle.getAttribute('aria-expanded'),'false');
   assert(await done.isHidden());
   await toggle.click();
   assert.equal(await done.locator('.running-task:visible').count(),2);
   assert.equal(await done.locator('.task-heading span').count(),0);
   assert(await page.evaluate(()=>{
    const y=id=>document.getElementById(id).getBoundingClientRect().top;
    return y('currentTasks')<y('completedToggle')&&y('completedToggle')<y('completedTasks');
   }));
   await send([items[0],closed(1),closed(2),closed(3)]);
   assert.equal(await done.locator('.running-task:visible').count(),3);
   await toggle.press('Space');
   assert(await done.isHidden());
   await send([closed(1),closed(2)]);
   assert(await done.isHidden());
   assert(await page.locator('.task-empty').isHidden());
   await toggle.press('Enter');
   assert(await done.isVisible());
   await page.locator('#usageTab').click();
   await page.locator('#listTab').click();
   assert(await done.isVisible());
   await toggle.click();
   await send([]);
   assert(await toggle.isHidden());
   assert(await page.locator('.task-empty').isVisible());
   await page.keyboard.press('Escape');
   items[1].captainId=items[0].captainId; // Two active tasks, one face on the edge.
   for(const n of [5,6,17,105,512,4,5]){
    const batch=Array.from({length:n},(_,i)=>({...items[i%items.length],id:'task-'+i})).reverse();
    await send(batch);
    const people=new Set(batch.map(t=>t.captainId)).size;
    assert.equal(await buttons.count(),Math.min(5,people));
    assert.equal(await more.count(),Number(people>5));
    assert.equal(await page.locator('.running-task').count(),n);
    if(people>5){
     assert.equal(await more.textContent(),'+'+(people-5));
     assert(await more.locator('.captain-overflow').evaluate(circle=>
      circle.scrollWidth<=circle.clientWidth+1 && circle.offsetWidth===circle.offsetHeight));
    }
   }
   await send(items.slice(0,5).reverse());
   await buttons.first().focus();assert.equal(await peek.locator('strong').innerText(),'桌宠');
   items[0].modifiedFiles=['src/a.js','src/a.js','src/b.js'];await send(items);
   assert.equal(await buttons.first().locator('span').innerText(),'3');
   items[0].modifiedFiles=['src/a.js'];items[1].modifiedFileCount=12;await send(items);
   assert.equal(await buttons.first().locator('span').innerText(),'13');
   assert.equal(await more.textContent(),'+5');
   items[0].active=false;await send(items);
   assert.equal(await more.textContent(),'+5');
   assert.equal(await buttons.count(),5);
   assert(!(await peek.isVisible()));await buttons.first().focus();
   assert.equal(await peek.locator('strong').innerText(),'头像预览');assert.equal(await buttons.first().locator('span').innerText(),'12');
   delete items[1].modifiedFileCount;await send(items);assert(!(await buttons.first().locator('span').isVisible()));
   await send([]);assert.equal(await buttons.count(),0);assert(!(await peek.isVisible()));assert.deepEqual(meter,await page.locator('#meter').boundingBox());
  }
  assert.deepEqual(errors,[]);console.log('Verified both themes, 512 tasks grouped by captain, summed files, full list, hover, removal and stable meter.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
