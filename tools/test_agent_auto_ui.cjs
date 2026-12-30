// Run against sources or the macOS app bundle. No real agent profiles or model requests.
const {chromium}=require('playwright-core'), assert=require('node:assert/strict');
const {spawn,execFileSync}=require('node:child_process'), {once}=require('node:events');
const {createInterface}=require('node:readline');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const fixture=String.raw`
import json,sys
from pathlib import Path
sys.path.insert(0,'tools')
from test_agent_routes import Lab
from notch_connections import Connections
lab=Lab(Path(sys.argv[1]))
lab.cfg=Connections(lab.home,{},sys.platform,summary_provider='')
sources=['claude','antigravity','cursor','grok-cli']
lab.grant(sources)
for source in sources:
    sid=lab.begin(source)
    (lab.home/source).write_text(sid)
    (lab.home/(source+'-path')).write_text(str(lab.locations[source,sid]))
`;
(async()=>{
 const app=process.argv[2], home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'toda-clis-')));
 const get=name=>fs.readFileSync(path.join(home,name),'utf8');
 const python=execFileSync('which',['python3'],{encoding:'utf8'}).trim();
 execFileSync(python,['-B','-c',fixture,home],{cwd:root});
 const env={HOME:home,TMPDIR:home,LANG:'en_US.UTF-8',PATH:'/usr/bin:/bin:/usr/sbin:/sbin',TODA_RELEASE_REPOSITORY:''};
 const contents=app&&path.join(app,'Contents'),res=app&&path.join(contents,'Resources');
 if(app)Object.assign(env,{PYTHONHOME:path.join(res,'Python'),PYTHONPATH:path.join(contents,'Frameworks')});
 const service=spawn(app?path.join(contents,'Helpers/TodaService'):python,
  app?['-P','-s','-S','-B','-u',path.join(res,'service.py')]:['-Bu','tools/notch_usage.py'],
  {env,cwd:app?path.join(res,'Toda'):root,stdio:['ignore','pipe','ignore']});
 let browser;
 try{
  const [url]=await Promise.race([once(createInterface({input:service.stdout}),'line'),once(service,'exit').then(()=>{throw Error('startup failed')})]);
  const base=new URL(url).origin;
  const inbox=()=>fetch(base+'/chat/inbox',{headers:{'X-Notch-Chat':'1','X-Toda-Routes':'1'}}).then(r=>r.json());
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage({locale:'zh-CN',reducedMotion:'reduce',viewport:{width:1512,height:982}});
  page.setDefaultTimeout(12000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url);
  const $=s=>page.locator(s);
  const received=source=>{
    const file=path.join(home,'work',get(source),'received');
    return fs.existsSync(file)?fs.readFileSync(file,'utf8').trim().split('\n').map(t=>JSON.parse(t)):[];
  };
  const route=async mode=>$('#chatForm[data-route="'+mode+'"]').waitFor({state:'attached'});
  const first=await inbox();
  assert.equal(first.tasks.length,4);
  assert.equal(Object.keys(first.agentRoutes).length,4);
  if(await $('#dropdown').getAttribute('aria-hidden')==='true')await $('#pet').click();
  for(const task of first.tasks){
   const source=task.agentId,tag='Captain-'+Number(task.captainId.slice(0,2));
   const name=first.agentRoutes[tag].name;
   assert(!JSON.stringify(first).includes(get(source)));
   await $('#chatMembers [data-thread="'+tag+'"]').click();
   await route('busy');
   assert((await $('#chatConnection').innerText()).includes(name));
   await $('#chatInput').fill('choose');
   await $('#sendButton').click();
   await $('#chatStatus').filter({hasText:'尚未发送'}).waitFor();
   assert.equal(await $('#chatInput').inputValue(),'choose');
   assert.equal(await $('#messages .message.own').count(),0);
   assert.deepEqual(received(source),[]);
   const rows=source==='claude'?[{type:'assistant',sessionId:get(source),timestamp:Date.now(),message:{content:'external result',stop_reason:'end_turn'}}]:
    source==='antigravity'?[{type:'PLANNER_RESPONSE',source:'MODEL',created_at:Date.now(),content:'external result',status:'DONE'}]:
    [{type:'turn_ended',status:'success'}];
   for(const row of rows)fs.appendFileSync(get(source+'-path'),JSON.stringify(row)+'\n');
   await route('resume');
   assert.equal(await $('#threadTask').textContent(),task.title);
   assert(await $('#chatMembers [data-thread="'+tag+'"]').evaluate(el=>el.classList.contains('unassigned')));
   assert.deepEqual(received(source),[]);
   assert.equal(await $('#chatInput').inputValue(),'choose');
   await $('#sendButton').click();
   await $('#messages .choice-option:visible').first().waitFor();
   assert.equal(await $('#messages .message-delivery').count(),0);
   assert.deepEqual(received(source),['choose']);
   const custom=['cursor','grok-cli'].includes(source);
   if(custom){
    const answer=$('#messages .choice-custom input:visible');
    await answer.fill('Mint');
    for(const ime of [{isComposing:true},{keyCode:229}]){
     const handled=await answer.evaluate((input,ime)=>{
      const event=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true,...ime});
      return !input.dispatchEvent(event);
     },ime);
     assert.equal(handled,false,'IME Enter must be left to the input method');
    }
    assert.deepEqual(received(source),['choose']);
    await answer.press('Enter');
   }else await $('#messages .choice-option:visible').last().click();
   await $('#messages .choice-card[data-choice-state=answered]:visible').last().waitFor();
   await route('resume');
   assert.deepEqual(received(source),['choose',custom?'Mint':'Green']);
   assert.doesNotMatch(await $('#messages').innerText(),/old replay|private reply|external result|private prompt/);
   console.log('PASS',name,'automatic assignment, busy draft, direct delivery to same session, reply, choice, quiet progress');
  }
  assert.deepEqual(errors,[]);
 }finally{
  if(browser)await browser.close();
  if(service.exitCode===null&&service.signalCode===null){const done=once(service,'exit');service.kill();await done}
  fs.rmSync(home,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e);process.exitCode=1});
