// Full loopback UI test. Codex notifications and the provider are isolated fixtures.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {createInterface}=require('node:readline');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(os.tmpdir(),'toda-stages-'));
const source=process.argv[2]==='qwen'?'qwen':'kaon';
const fallback=process.argv.includes('--fallback'),attempts=fallback?2:1;
const fixture=`
from pathlib import Path
import sys, json, time, threading
from uuid import uuid4
sys.path.insert(0, 'tools')
from notch_usage import Connections,PreviewServer,Preview
from notch_codex import CodexChat
from notch_chat_store import ChatStore, ChatError
import notch_providers as models
from test_notch_providers import response,fixture_env
class Quiet(Preview):
 def log_message(self,*args): pass
def simulate(provider, secret, payload, **opts):
 assert opts["timeout"]==(6 if source=="kaon" else 12) and provider==models.PROVIDERS[source]
 attempt=(home/"calls").stat().st_size if (home/"calls").exists() else 0
 assert payload["model"]==models.summary_models(source,cfg.env)[attempt]
 assert "zh-Hans" in payload["messages"][0]["content"]
 assert "private" not in str(payload)
 with (home/"calls").open("a") as stream: stream.write("1")
 if sys.argv[3]=="fallback" and attempt==0: raise ChatError(502,"model_limit")
 time.sleep(.25)
 return response(source,1,json.dumps([dict(id=0,label="复核任务列表 卡片对齐方式",detail="检查列表的对齐方式。"),
  dict(id=1,label="将卡片间距 缩至12像素",detail="将卡片间距从 16 像素改为 12 像素。"),
  dict(id=2,label="在小屏回测 列表显示效果",detail="确认窄屏上的列表能否完整显示。")]))
models.invoke=simulate
home=Path(sys.argv[1])
source=sys.argv[2]
env=fixture_env()
env.pop("TODA_KAON_MODEL",None)
cfg=Connections(home,env,"linux","test",**({} if source=="kaon" else {"summary_provider":source}))
cfg.env['TODA_RELEASE_REPOSITORY']=''
server=PreviewServer(("127.0.0.1",0),Quiet,connections=cfg)
server.chat_store=ChatStore(home/"db")
bridge=server.codex_chat=CodexChat("private-thread","01-curious",server.chat_store)
bridge.online=True
bridge.turn="live"
def enqueue(method,params):
 assert method=="thread/queue/add" and params["threadId"]=="private-thread"
 assert params["input"]==[dict(type="text",text="保持原有配色")]
 with (home/"queued").open("a") as stream: stream.write("1")
 return dict(queuedSubmission=dict(id="receipt",clientUserMessageId=params["clientUserMessageId"]))
bridge.call=enqueue
def update(index):
 with bridge.lock:
  labels=["复核任务列表布局，检查卡片是否对齐","调整列表卡片间距从16到12像素","小屏幕回归检查列表显示效果"]
  steps=[dict(step=s,status="completed" if i<index else "inProgress" if i==index else "pending") for i,s in enumerate(labels)]
  bridge.event(dict(method="turn/plan/updated",params=dict(turnId="live",plan=steps,explanation="private")))
update(1)
def advance():
 for line in sys.stdin:
  update(int(line))
threading.Thread(target=advance,daemon=True).start()
print(server.server_port,flush=True)
server.serve_forever()`;
const server=spawn('python3',['-B','-c',fixture,home,source,fallback?'fallback':'primary'],{cwd:root,stdio:['pipe','pipe','inherit']});
(async()=>{
 let browser;
 try{
  const lines=createInterface({input:server.stdout});
  const [port]=await Promise.race([once(lines,'line'),once(server,'exit').then(()=>{throw Error('server exited')})]);
  const host='http://127.0.0.1:'+port,errors=[];
  const calls=()=>fs.existsSync(path.join(home,'calls'))?fs.statSync(path.join(home,'calls')).size:0;
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage({viewport:{width:1260,height:840},locale:'zh-CN',reducedMotion:'reduce'});
  page.setDefaultTimeout(6800);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(!r.url().startsWith(host+'/')&&!r.url().startsWith('data:'))errors.push('unexpected network')});
  const $=s=>page.locator(s),click=id=>$('#'+id).click();
  await page.goto(host+'/notch-preview.html');
  await $('#connections').waitFor();
  const settings=await (await fetch(host+'/connections',{headers:{'X-Toda-Usage':'1'}})).json();
  assert.equal(settings.remotePlans,true);
  assert.equal('summaryProvider' in settings,false);
  assert(settings.providers.every(p=>Object.keys(p).sort().join(',')==='id,name'));
  const attempt=await fetch(host+'/connections',{method:'POST',
   headers:{'X-Toda-Usage':'1','Content-Type':'application/json',Origin:host},
   body:JSON.stringify({version:settings.version,revision:settings.revision,language:'zh',
    usage:[],progress:['codex'],summaryProvider:'grok'})});
  assert.equal(attempt.status,400,'browser may not change the summary service');
  assert.match(await $('#planSharingInfo').textContent(),/计划步骤.*可能产生费用/);
  await $('[name=agent][value=codex]').check();
  await click('apiAgents');
  assert.equal(await $('#connections select,#summarySettings,#summaryProvider').count(),0);
  assert.doesNotMatch(await $('#connections').innerText(),/gemini|--kaon|_API_KEY|qwen-plus/i);
  assert.equal(await $('[name=chat]:checked').count(),0);
  assert.equal(await $('[data-provider] input:checked').count(),0);
  await click('saveSetup');
  await $('#connections').waitFor({state:'hidden'});
  await click('pet');
  await page.waitForTimeout(1400);
  assert.equal(calls(),0,'no inference while viewing Home');
  const demo=await browser.newPage({locale:'zh-CN',reducedMotion:'reduce'});
  try{
   demo.setDefaultTimeout(6000);
   await demo.goto(host+'/notch-preview.html?captains=many');
   await demo.locator('#pet').click();
   await demo.locator('[data-thread="Captain-1"]').click();
   const poll=await demo.waitForRequest(r=>r.url().startsWith(host+'/chat/inbox?'));
   assert.equal(poll.headers()['x-toda-progress'],undefined,'demo must never request a summary');
   assert.equal(calls(),0);
  }finally{await demo.close()}
  await $('[data-thread="Captain-1"]').click();
  const current=$('.stage-list [aria-current=step] .stage-name');
  assert.match(await current.textContent(),/卡片间距/);
  const waitTitle=text=>page.waitForFunction(text=>
   document.querySelector('.stage-list [aria-current=step] .stage-name')?.textContent===text,text);
  await waitTitle('将卡片间距 缩至12像素');
  assert.deepEqual(await $('.stage-list li').evaluateAll(rows=>rows.map(r=>r.dataset.phase)),['done','current']);
  // Each title and its tooltip arrive together. Moving across the rail is local.
  const pairs=[
   ['复核任务列表 卡片对齐方式','检查列表的对齐方式。'],
   ['将卡片间距 缩至12像素','将卡片间距从 16 像素改为 12 像素。'],
   ['在小屏回测 列表显示效果','确认窄屏上的列表能否完整显示。']
  ];
  for(const i of [1,0,1]){
   const title=$('.stage-list .stage-name').nth(i);
   assert.equal(await title.textContent(),pairs[i][0]);
   await title.hover();
   await $('#stageTip').waitFor();
   assert.equal(await $('#stageTip span').textContent(),pairs[i][1]);
   assert.equal(await current.textContent(),'将卡片间距 缩至12像素');
  }
  assert.equal(calls(),attempts,'repeated hovers must reuse the matching explanation');
  assert.equal(await $('#messages .message').count(),0);
  assert.equal(await $('#chatProvider').count(),0);
  await $('#chatInput').fill('保持原有配色');
  await click('sendButton');
  await $('#messages .message.own').waitFor();
  assert.equal(fs.statSync(path.join(home,'queued')).size,1);
  assert.equal(await $('#messages .message-delivery').count(),0);
  assert.equal(calls(),attempts,'chat text must go to the same Codex queue, never the summary model');
  server.stdin.write('2\n');
  await waitTitle('在小屏回测 列表显示效果');
  assert.equal(await $('.stage-list li').count(),3);
  assert.equal(calls(),attempts,'step change must not cause another call');
  await click('openSettings');await click('generalTab');await click('openAgents');
  await $('[name=agent][value=codex]').uncheck();
  await click('saveSetup');
  await $('[data-thread="Captain-1"]').click();
  await waitTitle('小屏幕回归检查列表显示效果');
  server.stdin.write('3\n');
  await $('#taskProgress').waitFor({state:'hidden'});
  assert.equal(calls(),attempts);
  assert.deepEqual(errors,[]);
  console.log('PASS',fallback?'fallback':source,'server-selected summaries, no model picker, hover detail, original chat, reuse and revoke');
 } finally {
  await browser?.close();
  if(server.exitCode===null&&server.signalCode===null){const exit=once(server,'exit');server.kill();await exit}
  fs.rmSync(home,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e);process.exitCode=1});
