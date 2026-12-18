// A temporary loopback server and a synthetic production feed. No external requests.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {createInterface}=require('node:readline');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(os.tmpdir(),'toda-update-'));
const macOS=process.argv.includes('--macos');
const windows=process.argv.includes('--windows');
const download='https://github.com/JessYLBYN/Toda/releases/download/v1.0.2/Toda-v1.0.2'+(windows?'-Windows-x64.msi':macOS?'-macOS.pkg':'.zip');
const fixture=`
from pathlib import Path
import sys
sys.path.insert(0,'tools')
from notch_usage import PreviewServer,Preview,Connections
import notch_updates
class Quiet(Preview):
 def log_message(self,*a): pass
home=Path(sys.argv[1])
cfg=Connections(home,{},'linux','test')
cfg.save(dict(revision="",version="test",usage=[],progress=[],language="zh"))
with PreviewServer(('127.0.0.1',0),Quiet,connections=cfg) as server:
 server.chat_db=cfg.home/'messages.db'
 server.updates.current='1.0.1'
 server.updates.macos=sys.argv[2]=='macos'
 server.updates.windows=sys.argv[2]=='windows'
 server.updates.preview=0
 notch_updates.latest=lambda macos,windows:dict(latest='1.0.2',url=notch_updates.download_url('1.0.2',macos,windows),notes='修复显示问题',sha256='a'*64)
 print(server.server_port,flush=True)
 server.serve_forever()`;
const server=spawn('python3',['-B','-c',fixture,home,windows?'windows':macOS?'macos':'portable'],{cwd:root,stdio:['ignore','pipe','inherit']});
(async()=>{
 let browser;
 try{
  const lines=createInterface({input:server.stdout});
  const [port]=await Promise.race([once(lines,'line'),once(server,'exit').then(()=>{throw Error('No server')})]);
  const host='http://127.0.0.1:'+port,errors=[];
  browser=await chromium.launch({channel:'chrome',headless:true});
  const context=await browser.newContext({viewport:{width:1512,height:982},locale:'zh-CN',deviceScaleFactor:2,reducedMotion:'reduce'});
  const page=await context.newPage();
  if(windows)await page.addInitScript(()=>{window.todaWindows=true;window.todaScreen=[30,0,0]});
  if(macOS)await page.addInitScript(()=>{window.todaScreen=[30,206,0]});
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(6500);
  let link='',mode='live',calls=[];
  await context.route('**/*',async route=>{
   const req=route.request();
   if(!req.url().startsWith(host+'/')){
    if(req.url()===download)link=req.url();
    else errors.push(req.url());
    return route.fulfill({status:200,body:'test'});
   }
   if(req.url()===host+'/updates.json'){
    calls.push(req.headers()['x-toda-update']);
    if(mode==='offline')return route.abort();
    if(mode==='unsafe')return route.fulfill({json:{status:'available',latest:'0.3.0',url:'https://example.org'}})
    if(mode!=='live')return route.fulfill({json:{current:'1.0.2',status:mode}});
   }
   await route.continue();
  });
  const $=id=>page.locator('#'+id),click=id=>$(id).click();
  const dots=page.locator('[data-update]');
  const hasDots=async n=>page.waitForFunction(n=>document.querySelectorAll('[data-update]').length===n,n);
  await page.goto(host+'/notch-preview.html?lang=zh-Hans');
  await hasDots(3);await click('pet');await click('openSettings');await click('generalTab');
  assert.deepEqual(await dots.evaluateAll(all=>all.map(el=>el.id)),['openSettings','generalTab','softwareUpdate']);
  assert.match(await $('softwareUpdate').innerText(),/更新至.*1\.0\.2/);
  assert.equal(await $('installedVersion').textContent(),'v1.0.1');
  assert.equal(await $('softwareUpdate').getAttribute('title'),'修复显示问题');
  assert.equal(await $('releaseArrow').isVisible(),true);
  const dir=path.join(root,'output/playwright/checks');fs.mkdirSync(dir,{recursive:true});
  await $('dropdown').screenshot({path:path.join(dir,windows?'software-update-windows.png':macOS?'software-update-mac.png':'software-update.png')});
  const popupPromise=context.waitForEvent('page');
  await click('softwareUpdate');
  const popup=await popupPromise;
  await popup.waitForLoadState();
  assert.equal(link,download);
  assert.equal(await popup.evaluate(()=>!!window.opener),false);
  await popup.close();
  await hasDots(3);
  await click('openHome');await click('openSettings');
  await page.setViewportSize({width:390,height:720});
  const languages=await page.evaluate(()=>TodaI18n.locales);
  assert.equal(languages.length,33);
  for(const lang of languages){
   await click('languagePicker');await click('language-'+lang);
   assert.equal(await dots.count(),3);
   assert(await page.evaluate(lang=>{
    const row=document.getElementById('softwareUpdate');
    const name=document.getElementById('updateLabel').textContent;
    return name.trim()&&((name==='Software Update')===(lang==='en'))&&row.scrollWidth<=row.clientWidth+1&&
     document.getElementById('updateStatus').textContent.includes('1.0.2');
   },lang),lang);
  }
  mode='current';await page.reload();await click('pet');
  await $('installedVersion').filter({hasText:'1.0.2'}).waitFor();
  await hasDots(0);
  await click('softwareUpdate');
  await $('updateStatus').filter({hasText:'已是最新版本'}).waitFor();
  assert.equal(calls.at(-1),'refresh');
  mode='offline';await click('softwareUpdate');
  await $('updateStatus').filter({hasText:'重试'}).waitFor();
  await hasDots(0);
  mode='unsafe';await click('softwareUpdate');
  await $('updateStatus').filter({hasText:'重试'}).waitFor();
  assert.equal(await dots.count(),0);
  mode='unconfigured';await click('softwareUpdate');
  await $('updateStatus').filter({hasText:'未配置更新源'}).waitFor();
  assert(await $('softwareUpdate').isDisabled());
  assert.deepEqual(errors,[]);
  console.log('PASS update path, release navigation, 33 locales, upgrade clears all dots, manual refresh, offline and unsafe link');
 }finally{
  await browser?.close();
  if(server.exitCode===null){const done=once(server,'exit');server.kill();await done}
  fs.rmSync(home,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e);process.exitCode=1});
