// Headless first-run, settings, progress delivery and update tests. No real grant files.
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {createInterface} = require('node:readline');
const fs = require('node:fs'), path=require('node:path'), os=require('node:os');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'toda-confirm-'));
const code=`
import sys
from pathlib import Path
sys.path.insert(0,'tools')
from notch_usage import PreviewServer, Preview, Connections
class Quiet(Preview):
 def log_message(self,*a): pass
cfg=Connections(Path(sys.argv[1]),{},'linux',sys.argv[2])
cfg.env['TODA_RELEASE_REPOSITORY']=''
server=PreviewServer(('127.0.0.1',0),Quiet,connections=cfg)
server.chat_db=cfg.home/'inbox.sqlite3'
print(server.server_port,flush=True)
server.serve_forever()`;
let child,base;
async function start(version) {
 child = spawn('python3',['-B','-c',code,home,version],{cwd:path.resolve(__dirname,'..'),stdio:['ignore','pipe','inherit']});
 const lines=createInterface({input:child.stdout});
 const [port]=await Promise.race([once(lines,'line'),once(child,'exit').then(()=>{throw Error('Preview exited')})]);
 base='http://127.0.0.1:'+port;
}
async function stop(){
 if(child && child.exitCode===null && child.signalCode===null) {
  const done=once(child,'exit'); child.kill(); await done;
 }
}
const file=(name)=>path.join(home,name);
const append=(name,obj)=>{
 fs.mkdirSync(path.dirname(file(name)),{recursive:true});
 fs.appendFileSync(file(name),JSON.stringify(obj)+'\n');
};
const cli=name=>{
 fs.mkdirSync(file('.local/bin'),{recursive:true});
 fs.writeFileSync(file('.local/bin/'+name),'',{mode:0o700});
};
const activity = () => fetch(base+'/usage.json').then(r=>r.json());
const headers={'X-Toda-Usage':'1','Content-Type':'application/json'};
const settings = () => fetch(base+'/connections',{headers}).then(r=>r.json());
const status = (endpoint,body,extra={})=> fetch(base+endpoint,{method:'POST',headers:{...headers,Origin:base,...extra},body}).then(r=>r.status);
const assistant = (text,stamp=Date.now()) => append('.codex/sessions/a.jsonl',{type:'response_item',timestamp:stamp,
 payload:{type:'message',role:'assistant',content:[{type:'output_text',text}]}});
(async()=>{
 let browser;
 try {
  cli('codex');cli('claude');
  assistant('已更新界面 private-old',Date.now()-4000);
  append('.codex/sessions/a.jsonl',{type:'token_usage_record',timestamp:Date.now(),payload:{model:'local-test',
    response_id:'response',usage:{input_tokens:10,output_tokens:15}}});
  await start('one');
  assert.equal((await activity()).days.at(-1).total,null);
  assert.equal(await status('/usage/accounts',''),403);
  assert.equal(await status('/connections','{}',{Origin:'https://example.org'}),403);
  assert.equal(await status('/connections','{}'),400);
  assert.equal(await status('/connections',JSON.stringify({version:'one',revision:'',language:'zh',usage:['doubao'],progress:[]})),400);
  browser=await chromium.launch({channel:'chrome',headless:true});
  const errors=[];
  async function open(theme,locale,width,height,host) {
   const p=await browser.newPage({locale,colorScheme:theme,viewport:{width,height},reducedMotion:'reduce'});
   p.on('pageerror',err=>errors.push(err.message));
   p.setDefaultTimeout(9000);
   if(host)await p.addInitScript(host=>{
    window.todaScreen=[30,0,0];window.todaWindows=host==='win';
    localStorage.setItem('toda.panel.v1',JSON.stringify({view:'chat',settings:true,settingsTab:'generalTab'}));
    window.startups=0;
    window.webkit={messageHandlers:{toda:{postMessage:m=>{
     if(m.bounds)window.layout=m;
     if(m.launchHome){
      if(!window.layout)throw Error('native host not ready');
      window.startups++;
      window.TodaSurface.openHome();
     }
    }}}};
   },host);
   await p.goto(base+'/notch-preview.html');
   if(host){
    await p.addStyleTag({path:path.join(__dirname,'macos/Surface.css')});
    await p.addScriptTag({path:path.join(__dirname,'macos/Surface.js')});
   }
   return p;
  }
  const p=await open('light','zh-CN',1512,982);
  const loc=s=>p.locator(s);
  const click=id=>loc('#'+id).click();
  const choice=(source,kind='agent')=>loc('input[name="'+kind+'"][value="'+source+'"]');
  const modal=loc('#connections');
  await modal.waitFor();
  assert.equal(await loc('.connect-row:visible').count(),7);
  assert.equal(await loc('[data-provider]').count(),5);
  assert.equal(await loc('.connect-row:not([data-provider]) input[name=agent]').count(),7);
  assert(await loc('.connect-row').evaluateAll(rows=>rows.every(row=>row.querySelectorAll('input').length===1)));
  assert.equal(await loc('#agentChoices input:checked').count(),0);
  assert.equal((await settings()).codexTasks,null);
  assert.equal((await settings()).codexChat,false);
  assert.match(await loc('[data-agent=codex] .agent-scope').innerText(),/用量统计.*任务列表.*聊天进度.*双向对话/);
  await choice('codex').check();
  assert.equal(await loc('#connectionCount').textContent(),'已选 1 个智能体');
  assert.equal((await settings()).codexChat,false);
  const second=await open('dark','en-US',390,680);
  await second.locator('#connections').waitFor();
  assert(await second.locator('#connections').evaluate(e=>e.scrollWidth<=e.clientWidth && e.scrollHeight<=e.clientHeight));
  assert.equal(await second.locator('#connectionTitle').textContent(),'Welcome to Toda');
  await second.locator('#apiAgents').click();
  assert.equal(await second.locator('.connect-row:visible').count(),5);
  assert.equal(await second.locator('.configured').count(),0);
  assert.equal(await second.locator('#connections select,[data-provider] small').count(),0);
  assert(await second.locator('#planSharingInfo').isHidden());
  assert.doesNotMatch(await second.locator('#connections').innerText(),/--kaon|_API_KEY/);
  assert(await second.locator('#connections').evaluate(e=>e.scrollWidth<=e.clientWidth && e.scrollHeight<=e.clientHeight));
  await second.locator('#localAgents').click();
  await click('dismissSetup');
  await modal.waitFor({state:'hidden'});
  assert.deepEqual((await settings()).usage,[]);
  assert.equal((await settings()).codexTasks,false);
  await second.locator('#saveSetup').click();
  await second.locator('#connectionError').waitFor();
  assert.deepEqual((await settings()).usage,[]);
  await second.close();
  // Simulate an existing installation that previously granted only task status.
  const empty=await settings();
  assert.equal(await status('/connections',JSON.stringify({version:empty.version,revision:empty.revision,
   language:'zh',usage:[],progress:[],codexTasks:true,codexChat:false})),200);
  await p.reload();
  assert.equal(await p.evaluate(()=>window.todaConnectionsReady),true);
  assert(!await modal.isVisible());
  await click('pet');await click('openSettings');await click('generalTab');await click('openAgents');
  await modal.waitFor();
  assert(await choice('codex').evaluate(el=>el.indeterminate));
  assert(await loc('.partial-access').isVisible());
  await choice('claude').check();
  cli('qwen');
  await click('rescan');
  await loc('[data-agent=qwen-code]').waitFor();
  assert(await choice('codex').evaluate(el=>el.indeterminate));
  assert(await choice('claude').isChecked());
  assert(!await choice('qwen-code').isChecked());
  await choice('qwen-code').check();
  await click('saveSetup');
  await modal.waitFor({state:'hidden'});
  const partial=await settings();
  assert.equal(partial.codexTasks,true);
  assert.equal(partial.codexChat,false);
  assert.deepEqual(partial.usage,['claude']);
  assert.deepEqual(partial.progress.sort(),['claude','qwen-code']);
  await reopenAgents();
  await choice('codex').click();
  assert(await choice('codex').isChecked());
  assert.equal(await loc('.partial-access').count(),0);
  await click('dismissSetup');
  assert.equal((await settings()).codexChat,false);
  await reopenAgents();
  assert(await choice('codex').evaluate(el=>el.indeterminate));
  await choice('claude').uncheck();
  await choice('qwen-code').uncheck();
  console.log('PASS partial grants preserved across rescan, another agent, CLI-only grants and cancel');
  append('.codex/sessions/rollout-live.jsonl',{timestamp:new Date().toISOString(),ordinal:1,
   type:'event_msg',payload:{type:'task_started',turn_id:'active'}});
  await click('saveSetup');
  await loc('#captainRail button').waitFor({state:'attached'});
  assert.deepEqual((await settings()).progress,[]);
  assert.deepEqual((await activity()).sources,[]);
  assert.equal(await loc('.message').count(),0);
  async function reopenAgents(){
   await modal.waitFor({state:'hidden'});
   if(await loc('#dropdown').getAttribute('aria-hidden')==='true')await click('pet');
   if(!await loc('#generalTab').isVisible())await click('openSettings');
   if(!await loc('#openAgents').isVisible())await click('generalTab');
   await click('openAgents');
   await modal.waitFor();
  }
  await reopenAgents();
  await choice('codex').click();
  assert(await choice('codex').isChecked());
  await choice('codex').uncheck();
  await click('saveSetup');
  await loc('#captainRail button').waitFor({state:'detached'});
  const off=await settings();
  assert(!off.codexTasks&&!off.codexChat&&!off.usage.length&&!off.progress.length);
  await reopenAgents();
  await choice('codex').check();
  await click('saveSetup');
  await loc('#captainRail button').waitFor({state:'attached'});
  const full=await settings();
  assert(full.codexTasks&&full.codexChat);
  assert.deepEqual(full.progress,['codex']);
  assert.deepEqual(full.usage,['codex']);
  append('.codex/sessions/rollout-live.jsonl',{timestamp:new Date().toISOString(),ordinal:2,
   type:'event_msg',payload:{type:'task_complete',turn_id:'active'}});
  await loc('#captainRail button').waitFor({state:'detached'});
  const completed=loc('#runningTasks [data-history]');
  await completed.waitFor({state:'attached'});
  assert.equal(await loc('#completedLabel').textContent(),'已完成');
  assert.equal(await loc('#completedCount').textContent(),'1');
  assert.equal(await loc('#completedToggle').getAttribute('aria-expanded'),'false');
  assert.equal(await completed.locator('.task-heading span').count(),0);
  assert.match(await completed.locator('.task-avatar img').getAttribute('src'),/portrait\.png$/);
  const elapsed=await completed.locator('.task-runtime strong').textContent();
  await p.waitForTimeout(1500);
  assert.equal(await completed.locator('.task-runtime strong').textContent(),elapsed);
  assert.equal(await loc('.message').count(),0);
  await reopenAgents();
  await choice('codex').uncheck();
  console.log('PASS Codex status-only consent, running before launch, revocation, new grant and completion');
  cli('agy');
  await click('rescan');
  await loc('[data-agent=antigravity][data-detection=cli]').waitFor();
  assert(!await choice('codex').isChecked());
  assert(!await choice('antigravity').isChecked());
  await click('saveSetup');
  await modal.waitFor({state:'hidden'});
  await completed.waitFor({state:'detached'});
  assert(await loc('#completedToggle').evaluate(el=>el.hidden));
  assert.equal(await loc('#runningTasks .task-empty').textContent(),'暂无任务');
  console.log('PASS 24-hour Home history with a stopped clock and immediate removal on revocation');
  await reopenAgents();
  await choice('codex').check();
  await click('saveSetup');
  await modal.waitFor({state:'hidden'});
  await p.waitForFunction(()=>document.getElementById('outputCount').textContent==='25');
  assert.deepEqual((await activity()).sources.map(a=>a.id),['codex']);
  if(await loc('#dropdown').getAttribute('aria-hidden')==='true')await click('pet');
  await click('openHome');
  assistant('我正在检查登录功能 private-transcript');
  await click('pet');await loc('[data-thread="Captain-1"]').click();
  const activeStage=loc('.stage-list [aria-current=step]');
  await activeStage.filter({hasText:'检查'}).waitFor();
  await activeStage.hover();
  await loc('#stageTip').filter({hasText:'登录 · 正在检查'}).waitFor();
  assert.equal(await loc('.message').count(),0);
  assert(!((await loc('#messages').innerText()).includes('private')));
  console.log('PASS detection, opt-out, stale tab, rescan, per-agent usage and safe chat delivery');
  const prior=await settings();
  await p.close();await stop();
  await start('two');
  assert.equal((await activity()).confirmed,true);
  const saved=await settings();
  assert.equal(saved.mode,'settings');
  for(const field of ['revision','usage','progress','codexTasks','codexChat'])assert.deepEqual(saved[field],prior[field]);
  for(const host of ['mac','win']){
   const page=await open('dark','zh-CN',1080,760,host);
   await page.locator('#homePanel').waitFor();
   await page.waitForFunction(()=>window.layout.wide&&!window.layout.prompt&&window.startups===1);
   assert(!await page.locator('#connections').isVisible());
   await page.locator('#openSettings').click();
   await page.evaluate(()=>TodaSurface.hide(true));
   await page.locator('#dropdown').waitFor({state:'hidden'});
   await page.evaluate(()=>TodaSurface.show());
   await page.locator('#preferences').waitFor();
   await page.evaluate(()=>TodaSurface.openHome());
   await page.locator('#homePanel').waitFor();
   assert.equal(await page.evaluate(()=>window.startups),1);
   await page.close();
  }
  const upgraded=await open('dark','zh-CN',800,600);
  assert.equal(await upgraded.evaluate(()=>window.todaConnectionsReady),true);
  assert(!await upgraded.locator('#connections').isVisible());
  await upgraded.waitForFunction(()=>document.getElementById('outputCount').textContent==='25');
  await upgraded.locator('#pet').click();
  await upgraded.locator('#usageTab').click();
  await upgraded.locator('#openSettings').click();
  await upgraded.locator('#generalTab').click();
  await upgraded.locator('#openAgents').click();
  assert(await upgraded.locator('[name=agent][value=codex]').isChecked());
  await upgraded.locator('[name=agent][value=codex]').uncheck();
  await upgraded.locator('#saveSetup').click();
  await upgraded.waitForFunction(()=>document.getElementById('outputCount').textContent==='—');
  assert.equal(await status('/usage/accounts',''),403);
  assert.equal((await settings()).mode,'settings');
  assert.deepEqual((await activity()).sources,[]);
  await upgraded.reload();
  await upgraded.locator('#pet').click();
  assert(!await upgraded.locator('#connections').isVisible());
  assert.deepEqual(errors,[]);
  console.log('PASS upgrade without prompts, native home entry, in-session panel memory, settings revoke and restart');
 } finally {
  await browser?.close();await stop();fs.rmSync(home,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e);process.exitCode=1});
