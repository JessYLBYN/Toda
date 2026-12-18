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
  async function open(theme,locale,width,height) {
   const p=await browser.newPage({locale,colorScheme:theme,viewport:{width,height},reducedMotion:'reduce'});
   p.on('pageerror',err=>errors.push(err.message));
   p.setDefaultTimeout(9000);
   await p.goto(base+'/notch-preview.html');
   return p;
  }
  const p=await open('light','zh-CN',1512,982);
  const loc=s=>p.locator(s);
  const click=id=>loc('#'+id).click();
  const choice=(source,kind)=>loc('input[name="'+kind+'"][value="'+source+'"]');
  const modal=loc('#connections');
  await modal.waitFor();
  assert.equal(await loc('.connect-row:visible').count(),7);
  assert.equal(await loc('[data-provider]').count(),5);
  assert.equal(await loc('[name=chat]:checked').count(),0);
  assert.equal(await loc('[name=usage]:checked').count(),2);
  assert.equal(await loc('[name=progress]:checked').count(),0);
  assert(await choice('codex','codexTasks').isChecked());
  assert.equal((await settings()).codexTasks,null);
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
  await p.reload();
  await click('pet');await click('openSettings');await click('generalTab');await click('openAgents');
  await modal.waitFor();
  assert.equal(await loc('[name=usage]:checked').count(),0);
  append('.codex/sessions/rollout-live.jsonl',{timestamp:new Date().toISOString(),ordinal:1,
   type:'event_msg',payload:{type:'task_started',turn_id:'active'}});
  await choice('codex','codexTasks').check();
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
  await choice('codex','codexTasks').uncheck();
  await click('saveSetup');
  await loc('#captainRail button').waitFor({state:'detached'});
  await reopenAgents();
  await choice('codex','codexTasks').check();
  await click('saveSetup');
  await loc('#captainRail button').waitFor({state:'attached'});
  append('.codex/sessions/rollout-live.jsonl',{timestamp:new Date().toISOString(),ordinal:2,
   type:'event_msg',payload:{type:'task_complete',turn_id:'active'}});
  await loc('#captainRail button').waitFor({state:'detached'});
  await reopenAgents();
  await choice('codex','codexTasks').uncheck();
  console.log('PASS Codex status-only consent, running before launch, revocation, new grant and completion');
  await choice('codex','usage').check();
  await choice('codex','progress').check();
  cli('agy');
  await click('rescan');
  await loc('[data-agent=antigravity][data-detection=cli]').waitFor();
  assert(await choice('codex','progress').isChecked());
  assert(!await choice('antigravity','usage').isChecked());
  await click('saveSetup');
  await modal.waitFor({state:'hidden'});
  await p.waitForFunction(()=>document.getElementById('outputCount').textContent==='25');
  assert.deepEqual((await activity()).sources.map(a=>a.id),['codex']);
  await click('openHome');
  assistant('我正在检查登录功能 private-transcript');
  await click('pet');await loc('[data-thread="Captain-1"]').click();
  await loc('.message p').filter({hasText:'登录 · 正在检查'}).waitFor();
  assert.equal(await loc('.message').count(),1);
  assert(!((await loc('#messages').innerText()).includes('private')));
  console.log('PASS detection, opt-out, stale tab, rescan, per-agent usage and safe chat delivery');
  await p.close();await stop();
  await start('two');
  assert.deepEqual((await activity()).sources,[]);
  const upgraded=await open('dark','zh-CN',800,600);
  await upgraded.getByText('Toda 已更新',{exact:true}).waitFor();
  assert(await upgraded.locator('[name=usage][value=codex]').isChecked());
  await upgraded.locator('#dismissSetup').click();
  assert.equal((await settings()).mode,'update');
  assert.deepEqual((await activity()).sources,[]);
  await upgraded.reload();
  await upgraded.locator('#saveSetup').click();
  await upgraded.waitForFunction(()=>document.getElementById('outputCount').textContent==='25');
  await upgraded.locator('#pet').click();
  await upgraded.locator('#usageTab').click();
  await upgraded.locator('#openSettings').click();
  await upgraded.locator('#generalTab').click();
  await upgraded.locator('#openAgents').click();
  for (const kind of ['progress','usage']) await upgraded.locator('[name='+kind+'][value=codex]').uncheck();
  await upgraded.locator('#saveSetup').click();
  await upgraded.waitForFunction(()=>document.getElementById('outputCount').textContent==='—');
  assert.equal(await status('/usage/accounts',''),403);
  assert.equal((await settings()).mode,'settings');
  assert.deepEqual((await activity()).sources,[]);
  await upgraded.reload();
  await upgraded.locator('#pet').click();
  assert(!await upgraded.locator('#connections').isVisible());
  assert.deepEqual(errors,[]);
  console.log('PASS version gate, pause, reconfirm, settings revoke and restart');
 } finally {
  await browser?.close();await stop();fs.rmSync(home,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e);process.exitCode=1});
