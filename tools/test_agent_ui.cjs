// Test the local service, CLI session protocol, and explicit web/desktop transfer with no vendor traffic.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {createInterface}=require('node:readline');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const fixture=`
import sys
from pathlib import Path
sys.path.insert(0,'tools')
from notch_usage import Connections,PreviewServer,Preview
from notch_agent_session import handoff,AcpSession
from notch_chat_store import ChatStore
from test_agent_session import AGENT
class Quiet(Preview):
 def log_message(self,*args): pass
home=Path(sys.argv[1])
cfg=Connections(home,{},'linux')
cfg.save(dict(revision='',version=cfg.version,usage=[],progress=[],language="zh"))
cfg.env['TODA_RELEASE_REPOSITORY']=''
server=PreviewServer(('127.0.0.1',0),Quiet,connections=cfg)
if sys.argv[2]=='acp':
 store=server.chat_store=ChatStore(home/'test.db')
 agent=server.agent_chat=AcpSession('kimi-cli','chosen','01-curious',store,'Kimi CLI')
 agent.connect([sys.executable,'-c',AGENT,'load'],home)
else: handoff(server,sys.argv[2],'01-curious')
print(server.server_port,flush=True)
server.serve_forever()`;
const addon=fs.readFileSync(path.join(__dirname,'toda-browser/popup.js'),'utf8').split('async function run(')[0];
const errors=[];
async function test(browser,kind){
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'toda-check-'));
 const server=spawn('python3',['-B','-c',fixture,home,kind],{cwd:root,stdio:['ignore','pipe','inherit']});
 const page=await browser.newPage({locale:'zh-CN',reducedMotion:'reduce'});
 try{
  const [port]=await Promise.race([once(createInterface({input:server.stdout}),'line'),once(server,'exit').then(()=>{throw Error('no fixture')})]);
  const host='http://127.0.0.1:'+port;
  page.setDefaultTimeout(7500);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(!r.url().startsWith(host+'/')&&!r.url().startsWith('data:'))errors.push('Unexpected network')});
  const $=s=>page.locator(s);
  await page.goto(host+'/notch-preview.html');
  await $('#pet').click();await $('[data-thread="Captain-1"]').click();
  await $('#chatForm[data-route="'+(kind==='acp'?'agent':'handoff')+'"]').waitFor();
  assert.equal(await $('#messages .message').count(),0);
  if(kind==='acp'){
   await $('#chatInput').fill('continue my task');await $('#sendButton').click();
   await $('.choice-option').first().waitFor();
   assert.deepEqual(await $('.choice-option').allInnerTexts(),['allow_once','reject_once']);
   assert.equal(await $('.stage-list [aria-current=step] .stage-name').innerText(),'test');
   await $('.choice-option').last().click();
   await page.waitForFunction(()=>document.querySelector('.stage-list [aria-current=step] .stage-name')?.textContent==='已回复');
   assert(!/answer received|current reply/.test(await $('#messages').innerText()));
   assert.equal(await $('#messages .own p').innerText(),'continue my task');
   assert.doesNotMatch(await $('#messages').innerText(),/old conversation|wrong thread|hidden/);
   await $('[data-thread="Captain-3"]').click();
   await $('#chatInput').fill('not connected');
   assert(await $('#sendButton').isDisabled());
   console.log('PASS browser to ACP session, task plan, explicit choice return, no history or wrong-thread replies');
  }else{
   const draft='第一步\n第二步';
   await $('#handoffText').fill(draft);
   assert(await $('#sendButton').isHidden());
   const data=await page.evaluate(addon+';sourceForm(null,null)');
   assert.equal(data.site,kind);
   const from=arg=>page.evaluate(addon+';sourceForm('+JSON.stringify(data.binding)+','+JSON.stringify(arg)+')');
   assert.equal(await from(null),draft);
   assert.equal(await from('unwanted'),undefined);
   const dest=await browser.newPage();
   await dest.setContent('<textarea></textarea><button onclick="window.didSend=true">Send</button>');
   const fill=url=>dest.evaluate(addon+';transfer('+JSON.stringify(url)+','+JSON.stringify(draft)+')');
   assert.equal(await fill('about:wrong'),undefined);
   assert.equal(await fill('about:blank'),true);
   assert.equal(await dest.locator('textarea').inputValue(),draft);
   assert.equal(await dest.evaluate(()=>window.didSend),undefined);
   assert.equal(await fill('about:blank'),undefined);
   await dest.close();
   assert.equal(await $('#messages .message').count(),0);
   await $('#confirmHandoff').click();await $('.message.own').waitFor();
   assert.equal(await from('已处理'),true);
   await $('#recordHandoff').click();await $('.message:not(.own)').waitFor();
   assert.equal(await $('#messages .message').count(),2);
   assert.equal(await $('#handoffText').inputValue(),'');
   assert.equal(await $('#runningTasks .task-runtime').count(),0);
   console.log('PASS '+kind+' manual records and isolated transfer helpers, no auto-send or overwrite');
  }
 }finally{
  await page.close();
  if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done}
  fs.rmSync(home,{recursive:true,force:true});
 }
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  for(const kind of ['acp','qwen','kimi','deepseek','grok'])await test(browser,kind);
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
