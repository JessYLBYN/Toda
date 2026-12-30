// Run node tools/build_toda_desktop.cjs --task-tabs first. Both fixtures stay offline.
const {chromium}=require('playwright-core');
const {pathToFileURL}=require('node:url'),path=require('node:path'),assert=require('node:assert/strict');
const file=name=>pathToFileURL(path.resolve(__dirname,'..',name)).href;
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const errors=[];
 try{
  async function setup(){
   const p=await browser.newPage({locale:'zh-CN',reducedMotion:'reduce',viewport:{width:1150,height:820}});
   p.on('pageerror',e=>errors.push(e.message));
   p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('external request')});
   p.setDefaultTimeout(4500);
   return p;
  }
  const p=await setup(),$=s=>p.locator(s);
  await p.goto(file('output/多任务聊天预览.html'));
  await $('.contents.ready').waitFor();
  const title=$('#taskSwitcher'),menu=$('#taskTabs'),tasks=menu.locator('button');
  const selected=menu.locator('[aria-checked=true]');
  async function pick(item){
   await title.click();await item.click();
   assert(await menu.isHidden());
  }
  const text=$('#messages'),input=$('#chatInput'),header=$('#compactStage');
  assert.equal(await $('#chatMembers button').count(),13);
  assert.equal(await $('#currentTasks .running-task').count(),27);
  assert.equal(await tasks.count(),3);
  const grip=await $('#dockGrip').boundingBox();
  assert((await title.boundingBox()).y>=grip.y+grip.height,'title must clear the panel drag area');
  assert(await menu.isHidden());
  assert.equal(await title.innerText(),'桌面工时助手');
  assert.equal(await header.innerText(),'开发桌面端 计时与补记');
  const alerts=$('#unreadTasks button');
  assert.deepEqual(await alerts.locator('b').allTextContents(),['用量统计','安装包测试']);
  assert.equal(await alerts.first().locator('.unread-count').innerText(),'1');
  assert(await alerts.last().locator('.quiet-dot').isVisible());
  assert.match(await $('[data-thread="Captain-1"]').getAttribute('title'),/用量统计.*安装包测试/);
  assert.equal(await $('#captainRail .captain-overflow').textContent(),'+8');
  assert.equal(await $('#captainRail button').first().locator('.captain-extra').textContent(),'5');
  const before=await text.boundingBox();
  await title.click();
  assert.equal(await selected.innerText(),'桌面工时助手');
  assert.deepEqual(await text.boundingBox(),before);
  const stage=await header.boundingBox();
  assert((await menu.boundingBox()).y>=stage.y+stage.height);
  assert.equal(await tasks.nth(1).locator('.unread-count').innerText(),'1');
  assert(await tasks.last().locator('.quiet-dot').isVisible());
  await p.keyboard.press('Escape');
  assert(await menu.isHidden()&&await title.isVisible());
  await title.click();await input.click();
  assert(await menu.isHidden());
  await input.fill('工时草稿');
  await $('#chatFiles').setInputFiles({name:'a.txt',mimeType:'text/plain',buffer:Buffer.from('a')});
  await alerts.first().click();
  assert.deepEqual(await alerts.locator('b').allTextContents(),['安装包测试']);
  assert.equal(await input.inputValue(),'');
  assert.equal(await $('.file-chip').count(),0);
  assert.equal(await header.innerText(),'确定跨日 统计规则');
  assert.equal(await $('#messages .choice-card').count(),1);
  assert(!/手动补记/.test(await text.innerText()));
  assert(await $('#chatMembers [aria-pressed=true] .quiet-dot').isVisible());
  await input.fill('用量草稿');
  await title.press('ArrowRight');
  assert.equal(await header.innerText(),'在新设备 验证首次启动');
  assert.equal(await $('#taskProgress [aria-current]').textContent(),'在新设备 验证首次启动');
  assert.equal(await input.inputValue(),'');
  await input.fill('仅安装包');await input.press('Enter');
  assert((await text.innerText()).includes('仅安装包'));
  assert(await $('#taskAlerts').isHidden());
  await $('#chatMembers button').nth(1).click();assert.equal(await tasks.count(),2);
  await $('[data-thread="Captain-1"]').click();
  assert.equal(await title.innerText(),'安装包测试');
  await pick(tasks.first());
  assert.equal(await input.inputValue(),'工时草稿');
  assert.equal(await $('.file-chip').count(),1);
  assert(!(await text.innerText()).includes('仅安装包'));
  await pick(tasks.nth(1));assert.equal(await input.inputValue(),'用量草稿');
  await p.setViewportSize({width:320,height:568});
  await title.press('ArrowDown');await p.keyboard.press('ArrowDown');
  assert.equal(await input.inputValue(),'用量草稿');
  await p.keyboard.press('Enter');
  assert.equal(await title.innerText(),'安装包测试');
  for(const locale of ['ar','zh-Hans']){
   await p.evaluate(l=>{TodaI18n.use(l);window.dispatchEvent(new CustomEvent('toda:preference',{detail:'language'}))},locale);
   for(const key of ['Home','End']){
    await title.click();await p.keyboard.press(key);
    await p.waitForTimeout(90);
    const t=await menu.locator(':focus').boundingBox(),v=await menu.boundingBox();
    assert(t.x>=v.x-1&&t.x+t.width<=v.x+v.width+1&&v.x>=0&&v.x+v.width<=320,locale+' '+key+' menu clipped');
    await p.keyboard.press('Enter');
   }
  }
  await p.evaluate(()=>desk.finish(desk.list.find(t=>t.id==='multi-26')));
  assert.equal(await tasks.count(),2);
  assert.equal(await $('#captainRail button').first().locator('.captain-extra').textContent(),'2');
  assert.equal(await input.inputValue(),'工时草稿');
  await p.evaluate(()=>desk.finish(desk.list.find(t=>t.id==='multi-0')));
  assert.equal(await $('.depart').count(),0,'a busy captain must stay on the edge');
  assert(await $('#taskSwitcher').isHidden());
  assert.equal(await input.inputValue(),'用量草稿');
  assert.equal(await $('#threadTask').textContent(),'用量统计');
  assert.equal(await header.innerText(),'确定跨日 统计规则');
  await p.evaluate(()=>{
   const first=desk.list.find(t=>t.id==='multi-13');
   const many=Array.from({length:17},(_,i)=>({...first,id:'extra'+i,startedAt:first.startedAt+i+1,
    title:'长任务名称 · '+('多端安装验证'.repeat(8))+i}));
   window.dispatchEvent(new CustomEvent('notch:tasks',{detail:[first,...many]}));
  });
  assert.equal(await alerts.count(),2);
  assert.equal(await $('#moreUnreadTasks').innerText(),'+15');
  await $('#moreUnreadTasks').click();
  await p.keyboard.press('End');
  assert(await menu.evaluate(m=>m.scrollTop>0&&m.scrollWidth<=m.clientWidth&&
   m.lastElementChild.getBoundingClientRect().bottom<=m.getBoundingClientRect().bottom));
  await p.keyboard.press('Escape');
  assert.equal(await input.inputValue(),'用量草稿');
  await title.click();
  await $('#openHome').click();
  assert.equal(await title.getAttribute('aria-expanded'),'false');
  await p.close();
  console.log('PASS 27 tasks, confirmation and quiet badges, isolated text and files, switch back, RTL, 320px, completion');
  const q=await setup();
  await q.addInitScript(()=>{
   window.sent=[];
   window.notchChat={subscribe(fn){window.inbox=fn;delete window.notchChat;return ()=>{}},
    async post(){},async send(m){sent.push(m)}};
  });
  await q.goto(file('notch-preview.html')+'?captainStyle=furfur');
  await q.evaluate(()=>{
   const tasks=notchCaptains.roster.slice(0,15).map(({id},i)=>({...notchCaptains.demo()[0],
    id:'t'+i,title:'任务'+i,startedAt:i+5,captainId:id}));
   window.share=(tasks,revision,messages=[])=>inbox({tasks,taskRevision:revision,messages,
    agentRoutes:Object.fromEntries(tasks.map(t=>['Captain-'+parseInt(t.captainId),{mode:'live',binding:'b'+t.id,scope:t.id}]))});
   window.tasks=tasks;
   share(tasks,1,[{id:1,author:'Captain-1',text:'甲'},{id:2,author:'Captain-14',text:'乙'}]);
  });
  const root=q.locator('[data-thread="Captain-1"]'),task=q.locator('#taskTabs button');
  await q.locator('#pet').click();await root.click();
  assert.deepEqual(await task.locator('b').allTextContents(),['任务0','任务13']);
  await q.locator('#taskSwitcher').click();await task.last().click();
  assert.equal(await q.locator('#messages p').innerText(),'乙');
  await q.locator('#chatInput').fill('对应乙');await q.locator('#sendButton').click();
  assert.deepEqual(await q.evaluate(()=>sent.map(m=>[m.threadId,m.binding])),[['Captain-14','bt13']]);
  await q.evaluate(()=>share(tasks.filter(t=>t.id!=='t4'),2));
  assert.equal(await q.locator('#threadTask').textContent(),'任务13');
  assert.deepEqual(await task.locator('b').allTextContents(),['任务0','任务13']);
  await q.evaluate(()=>document.querySelector('[name=skin][value=classic]').click());
  assert(await q.locator('#taskSwitcher').isHidden());
  assert.equal(await q.locator('#threadTask').textContent(),'任务13');
  await q.evaluate(()=>document.querySelector('[name=skin][value=furfur]').click());
  assert.equal(await q.locator('#taskSwitcher').innerText(),'任务13');
  await q.evaluate(()=>{
   const first=tasks[0],second={...tasks[1],captainId:first.captainId};
   inbox({tasks:[first,second],taskRevision:3,messages:[{id:3,author:'Captain-1',taskId:'t1',text:'新任务'}],
    agentRoutes:{},localSenders:['Captain-1']});
  });
  await root.click();await q.locator('#taskSwitcher').click();await task.last().click();
  assert.equal(await q.locator('#messages p').innerText(),'新任务');
  await q.locator('#chatInput').fill('草稿');
  assert(await q.locator('#sendButton').isDisabled());
  await q.close();
  const r=await setup();
  await r.goto(file('notch-preview.html')+'?captainStyle=furfur');
  const publish=rows=>r.evaluate(detail=>window.dispatchEvent(new CustomEvent('notch:tasks',{detail})),rows);
  const rows=await r.evaluate(()=>notchCaptains.roster.slice(0,14).map(({id},i)=>({
   ...notchCaptains.demo()[0],id:'badge-'+i,startedAt:i+1,captainId:id,modifiedFileCount:0
  })));
  const badge=r.locator('#captainRail button').first().locator('.captain-extra');
  const overflow=r.locator('#captainRail .captain-overflow');
  const working=r.locator('#chatMembers .chat-person:not(.unassigned)');
  const face=n=>r.locator('[data-thread="Captain-'+n+'"] img').getAttribute('src');
  rows[0].modifiedFiles=['shared.js','shared.js','a.js'];
  rows[0].modifiedFileCount=100; // Lists take priority over supplied counts.
  rows[13].modifiedFiles=['shared.js','b.js','c.js'];
  await publish(rows.slice(0,13));
  assert.equal(await working.count(),13);
  const spare=await face(2);
  await publish(rows);
  assert.equal(await overflow.textContent(),'+8');
  assert.equal(await r.locator('#currentTasks .running-task').count(),14);
  for(const edge of ['top','left','right','bottom']){
   await r.evaluate(edge=>TodaPreferences.dockTo(edge),edge);
   assert.equal(await badge.innerText(),'5',edge+' includes both tasks, even with a file in common');
   assert(await badge.evaluate(el=>{
    const box=el.getBoundingClientRect();
    return box.width>0&&box.left>=0&&box.top>=0&&box.right<=innerWidth&&box.bottom<=innerHeight;
   }),edge+' badge clipped');
  }
  // A fresh task can reuse the previous overflow task's address in the
  // very snapshot that frees a different captain. Do not reuse the busy face.
  const next={...rows[13],id:'new-turn',startedAt:15};
  const stillRunning=[rows[0],...rows.slice(2,13)];
  await publish([...stillRunning,next]);
  assert.equal(await working.count(),13,'use the free Furfur even on a reused address');
  assert.equal(await face(14),spare);
  assert.equal(await badge.innerText(),'2');
  await publish([...stillRunning,next,rows[1]]);
  assert.equal(await working.count(),13);
  assert.equal(await face(14),spare,'a new arrival cannot move an ongoing task');
  assert.equal(await badge.innerText(),'2');
  await r.evaluate(()=>document.querySelector('[name=skin][value=classic]').click());
  assert.equal(await badge.innerText(),'2');
  assert.equal(await overflow.textContent(),'+9');
  const second={...rows[13],captainId:rows[0].captainId,modifiedFiles:undefined,modifiedFileCount:3};
  await publish([rows[0],second]);
  assert.equal(await r.locator('#captainRail button').count(),1);
  assert.equal(await badge.innerText(),'5');
  await publish([{...rows[0],modifiedFiles:['a.js']},{...second,modifiedFileCount:1}]);
  assert.equal(await badge.innerText(),'2');
  await publish([rows[0],{...second,status:'Completed'}]);
  assert.equal(await badge.innerText(),'2');
  await publish([{...rows[0],modifiedFiles:['a.js']}]);
  assert(await badge.isHidden());
  console.log('PASS four edges, per-task file deduplication, overflow, skin change, counts after completion');
  assert.deepEqual(errors,[]);
  console.log('PASS real template, 14th task wraps to first Furfur, distinct routes, live skin change, ambiguous route disabled');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
