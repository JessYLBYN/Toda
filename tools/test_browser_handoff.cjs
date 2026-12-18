// Simulated MV3 APIs. All URLs and tab changes are in memory, never opened.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const page=await browser.newPage();
  page.setDefaultTimeout(4000);
  const file=path.join(__dirname,'toda-browser','popup.html');
  const manifest=JSON.parse(fs.readFileSync(path.join(path.dirname(file),'manifest.json')));
  assert.deepEqual(manifest.permissions,['activeTab','scripting','storage']);
  assert.equal(manifest.host_permissions,undefined);
  assert.equal(manifest.background,undefined);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(!r.url().startsWith('file:'))errors.push('unexpected network')});
  await page.addInitScript(()=>{
   let saved={};
   window.events=[];
   window.active={id:11,url:'http://127.0.0.1:23457/notch-preview.html'};
   Object.assign(window.chrome,{
    tabs:{query:async()=>[active]},
    storage:{session:{set:async part=>Object.assign(saved,part),get:async()=>saved,remove:async key=>delete saved[key]}},
    scripting:{executeScript:async({target,func,args})=>{
     const id=target.tabId;
     if(func.name==='sourceForm'){
      if(id!==11)throw Error('wrong Toda tab');
      if(!args[0])return [{result:{site:'deepseek',binding:'example'}}];
      if(args[0]!=='example')throw Error('wrong session');
      if(args[1]===null)return [{result:'draft'}];
      events.push('return '+args[1]);return [{result:true}];
     }
     if(func.name!=='transfer'||id!==12||args[0]!==active.url)throw Error('wrong vendor tab');
     if(args[1]===null)return [{result:'selected reply'}];
     events.push('fill '+args[1]);return [{result:true}];
    }}
   });
  });
  await page.goto(pathToFileURL(file).href);
  const click=text=>page.getByRole('button',{name:text}).click();
  const note=text=>page.locator('#feedback').filter({hasText:text}).waitFor();
  const change=async(id,url)=>page.evaluate(async args=>{window.active=args;await main()},{id,url});
  await click('绑定此小队长');await note('已绑定');
  const url='https://chat.deepseek.com/a/chat/s/test';
  await change(12,'https://grok.com/c/test');
  await note('官方对话页面');
  await change(12,url);
  await click('绑定当前会话');
  await click('将 Toda 草稿填入当前页面');
  await note('尚未发送');
  await click('将选中的回复带回 Toda');await note('已带回草稿');
  for(const [id,dest] of [[13,url],[12,url+'2'],[12,url+'?switched=yes']]){
   await change(id,dest);await note('已变更');
   assert.equal(await page.locator('#actions button').count(),0);
  }
  await click('解除绑定');await note('已解除');
  await change(12,url);await note('先在 Toda');
  assert.deepEqual(await page.evaluate(()=>events),['fill draft','return selected reply']);
  assert.deepEqual(errors,[]);
  console.log('PASS simulated browser permissions, pair, manual copy, selection return, origin, tab, address and disconnect');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
