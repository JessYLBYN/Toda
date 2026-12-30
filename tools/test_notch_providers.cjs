// Chat stays in the agent. API switches control counters and plan summaries only.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {createInterface}=require('node:readline');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(os.tmpdir(),'toda-models-'));
const script=`
import sys
sys.path.insert(0, 'tools')
from pathlib import Path
from uuid import uuid4
import notch_providers as models
from notch_usage import Preview, PreviewServer, Connections
from test_notch_providers import fixture_env
class Quiet(Preview):
 def log_message(self,*args): pass
def simulate(*a,**kw):
 raise AssertionError("No model calls allowed")
models.invoke=simulate
cfg=Connections(Path(sys.argv[1]),fixture_env(),'linux')
cfg.path.parent.mkdir(parents=True,exist_ok=True)
for k,p in models.PROVIDERS.items():
 models.record_usage(cfg,k,models.model_for(k,cfg.env),uuid4().hex,{},dict(input=10,output=5))
cfg.env['TODA_RELEASE_REPOSITORY']=''
server=PreviewServer(('127.0.0.1',0),Quiet,connections=cfg)
server.chat_db=cfg.home/'messages.db'
print(server.server_port, flush=True)
server.serve_forever()`;
const server=spawn('python3',['-B','-c',script,home],{cwd:root,stdio:['ignore','pipe','inherit']});
(async()=>{
 let browser;
 try{
  const lines=createInterface({input:server.stdout});
  const [port]=await Promise.race([once(lines,'line'),once(server,'exit').then(()=>{throw Error('No server')})]);
  const host='http://127.0.0.1:'+port,url=host+'/notch-preview.html';
  const artifact=path.join(root,'output/playwright/checks');
  fs.mkdirSync(artifact,{recursive:true});
  const shot=name=>path.join(artifact,'api-'+name+'.png');
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage({viewport:{width:1080,height:750},locale:'zh-CN',colorScheme:'dark',reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('request',r=>{if(!r.url().startsWith(host+'/')&&!r.url().startsWith('data:'))errors.push('Unexpected external browser request')});
  page.setDefaultTimeout(7500);
  const $=s=>page.locator(s),click=id=>$('#'+id).click();
  const choice=(key,type)=>$('input[name="'+type+'"][value="'+key+'"]');
  const captain=n=>$('[data-thread="Captain-'+n+'"]').click();
  const waitTotal=value=>page.waitForFunction(v=>document.querySelector('#totalValue').textContent===v,String(value));
  const keys=['qwen','kimi','deepseek','grok','kaon'];
  for(const origin of [null, 'https://example.org']){
   const headers={'X-Notch-Chat':'1','Content-Type':'application/json'};
   if(origin)headers.Origin=origin;
   assert.equal((await fetch(host+'/chat/provider',{method:'POST',headers,body:'{}'})).status,403);
  }
  await page.goto(url);
  await $('#connections').waitFor();
  await click('apiAgents');
  assert.equal(await $('.connect-row:visible').count(),5);
  assert.equal(await $('[name=chat]:checked').count(),0);
  assert.equal(await $('[name=chat]').count(),0);
  assert.match(await $('#permissionInfo').textContent(),/不会接管聊天/);
  assert.match(await $('#planSharingInfo').textContent(),/可能产生费用/);
  assert.equal(await $('#summaryProvider,#connections select,[data-provider] small').count(),0);
  assert.equal(await $('[data-provider] input[name=usage]').count(),5);
  for(const key of keys){
   await choice(key,'usage').check();
  }
  await $('#connections').screenshot({path:shot('settings')});
  await click('localAgents');
  await choice('codex','agent').check();
  await click('saveSetup');
  await $('#connections').waitFor({state:'hidden'});
  await click('pet');await captain(1);
  assert.equal(await $('#chatProvider').count(),0);
  await $('#chatInput').fill('草稿');
  assert(await $('#sendButton').isDisabled());
  await $('#chatConnection').filter({hasText:'未接管'}).waitFor();
  const headers={'X-Notch-Chat':'1','Content-Type':'application/json',Origin:host};
  const send=(url,data)=>fetch(host+url,{method:'POST',headers,body:JSON.stringify(data)});
  for(const path of ['/chat/provider','/chat/inbox']){
   assert.equal((await send(path,{provider:'qwen',text:'draft'})).status,410);
  }
  assert.equal((await send('/chat/inbox',{binding:'stale',author:'You',threadId:'Captain-1',text:'stale'})).status,409);
  await click('openHome');await click('usageTab');
  await waitTotal(75);
  assert.equal(await $('#summaryCount').textContent(),'25');
  assert.equal(await $('#inputValue').textContent(),'50');
  for(const k of keys)assert.equal(await $('[data-source="'+k+'"] strong').innerText(),'15');
  await $('#dropdown').screenshot({path:shot('usage')});
  await page.keyboard.press('Escape');
  await $('#dropdown').waitFor({state:'hidden'});
  const daily=await (await fetch(host+'/usage.json')).json();
  assert.equal(daily.days.at(-1).input,50);assert.equal(daily.days.at(-1).output,25);
  assert.deepEqual(errors,[]);
  console.log('PASS counters without model chat, retired endpoints and no unbound delivery');
  const usage=spawn(process.execPath,['tools/test_notch_usage.cjs',url],{cwd:root,stdio:'inherit'});
  assert.equal((await once(usage,'exit'))[0],0);
  await click('pet');await click('openSettings');await click('generalTab');await click('openAgents');await click('apiAgents');
  await choice('qwen','usage').uncheck();
  await click('saveSetup');await $('#connections').waitFor({state:'hidden'});
  await waitTotal(60);
  await captain(1);
  assert.equal(await $('#chatInput').inputValue(),'草稿');
  assert.deepEqual(errors,[]);
  console.log('PASS usage opt-out, unsent draft and no third-party traffic');
 }finally{
  if(browser)await browser.close();
  if(server.exitCode===null){const done=once(server,'exit');server.kill();await done}
  fs.rmSync(home,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e);process.exitCode=1});
