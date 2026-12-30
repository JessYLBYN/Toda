// Run after build_toda_desktop.cjs. Use the offline sample and actual wheel input.
const {chromium}=require('playwright-core');
const {pathToFileURL}=require('node:url');
const path=require('node:path'),assert=require('node:assert/strict');
const file=pathToFileURL(path.resolve(__dirname,'../output/Toda-Chat.html')).href;

(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const p=await browser.newPage({viewport:{width:1512,height:982},locale:'zh-CN'});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(5000);
  await p.goto(file);
  await p.locator('.contents.ready').waitFor();
  const list=p.locator('.stage-list'),active=list.locator('[aria-current=step]');
  const tip=p.locator('#stageTip'),messages=p.locator('#messages');
  const offset=()=>list.evaluate(el=>el.scrollTop);
  async function centered(){
   const a=await active.boundingBox(),b=await messages.boundingBox();
   assert(Math.abs((a.y+a.height/2)-(b.y+b.height/2))<1,'current step at centre of message viewport');
   assert.equal(await active.count(),1);
  }
  await centered();
  assert(await list.evaluate(el=>{
   const {stages,step}=desk.list[0].progress;
   const current=el.querySelector('[aria-current=step]').getBoundingClientRect();
   return !el.reversed&&el.children.length===stages.length&&[...el.children].every((item,i)=>{
    const box=item.getBoundingClientRect();
    if(item.getAttribute('aria-label')!==stages[i].label)return false;
    if(i+1<step)return item.dataset.phase==='done'&&box.bottom<=current.top;
    if(i+1>step)return item.dataset.phase==='next'&&box.top>=current.bottom;
    return item.dataset.phase==='current'&&item.matches('[aria-current=step]');
   });
  }),'completed steps above the active step, upcoming steps below');
  assert(await list.evaluate(el=>el.matches('[data-scroll][data-above][data-below]') &&
    getComputedStyle(el).maskImage.includes('gradient')));
  assert.equal(await active.evaluate(el=>getComputedStyle(el).cursor),'default');
  await active.hover();
  assert.match(await tip.innerText(),/40 毫秒/);
  const long='逐列检查首页右侧统计卡片中的输入与输出数字是否会在缩小窗口后换行';
  const setLabel=label=>p.evaluate(label=>{
   const {step,stages}=desk.list[0].progress;
   stages[step-1].label=label;
   dispatchEvent(new CustomEvent('notch:tasks',{detail:desk.list}));
  },label);
  await setLabel(long);
  assert(await active.locator('.stage-name').evaluate(n=>n.clientHeight===30&&n.scrollHeight>n.clientHeight));
  assert.equal(await tip.locator('strong').textContent(),long);
  await setLabel('逐列核对 首页数字排版');
  assert.equal(await tip.locator('strong').count(),0);
  assert(await active.locator('.stage-name').evaluate(n=>n.scrollHeight===30));
  await centered();
  await setLabel('缩短首页卡片 入场间隔');
  await messages.evaluate(el=>{
   const items=[...el.children];
   for(let i=0;i<16;i++)el.append(items[i%items.length].cloneNode(true));
   el.scrollTop=120;
  });
  const start=await offset();
  await p.mouse.wheel(0,-110);
  await p.waitForFunction(top=>document.querySelector('.stage-list').scrollTop<top,start);
  await p.waitForTimeout(1100);
  await p.mouse.wheel(0,-130);
  await p.waitForFunction(top=>document.querySelector('.stage-list').scrollTop<top-200,start);
  const parked=await offset(),then=Date.now();
  await p.evaluate(()=>{
   desk.list[0].progress.stages[0].label='更新摘要';
   window.dispatchEvent(new CustomEvent('notch:tasks',{detail:desk.list}));
  });
  assert.equal(await list.locator('.stage-name').first().textContent(),'更新摘要');
  assert.equal(await offset(),parked,'delayed model labels do not reset scroll');
  await p.waitForTimeout(2500);
  assert.equal(await offset(),parked,'resume delay counts from the last wheel movement');
  await p.waitForFunction(top=>Math.abs(document.querySelector('.stage-list').scrollTop-top)<1,start);
  await centered();
  assert.equal(await messages.evaluate(el=>el.scrollTop),120);
  console.log('PASS auto-return, including animation',Date.now()-then,'ms, independent of messages');

  await p.emulateMedia({reducedMotion:'reduce'});
  const change=step=>p.evaluate(step=>{
   const task=desk.list[0];
   task.progress.step=step;
   window.dispatchEvent(new CustomEvent('notch:tasks',{detail:desk.list}));
  },step);
  await change(1);await centered();
  assert(await list.evaluate(el=>el.matches('[data-below]:not([data-above])')));
  await active.focus();await p.keyboard.press('ArrowDown');
  assert.equal(await list.locator('li:focus').getAttribute('data-phase'),'next');
  await change(13);await centered();
  assert(await list.evaluate(el=>el.matches('[data-above]:not([data-below])')));
  await active.focus();await p.keyboard.press('ArrowUp');
  assert.equal(await list.locator('li:focus').getAttribute('data-phase'),'done');
  await tip.waitFor();
  assert.match(await tip.innerText(),/录屏/);
  await p.locator('[data-thread="Captain-3"]').click();
  await centered();
  assert.equal(await list.getAttribute('data-scroll'),null);
  assert(await tip.isHidden());
  await p.locator('[data-thread="Captain-8"]').click();
  await centered();
  await change(0);
  assert(await p.locator('#taskProgress').isHidden());
  assert.deepEqual(errors,[]);
  console.log('PASS endpoints, keyboard, short plans, switching conversations and invalid steps');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
