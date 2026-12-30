// Isolated file previews. Settings must not contact a service or prompt the OS.
const {chromium}=require('playwright-core');
const {pathToFileURL}=require('node:url');
const path=require('node:path'),assert=require('node:assert/strict');
async function checkFurfurThreads(browser,errors){
 const page=await browser.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  // Inject only the chat transport. All traffic stays in this page.
  window.sent=[];
  window.notchChat={
   subscribe(receive){window.inbox=receive;delete window.notchChat;return ()=>{}},
   async post(route,body){if(route==='choice')sent.push(body)}
  };
 });
 await page.goto(pathToFileURL(path.resolve(__dirname,'../notch-preview.html')).href+'?captainStyle=furfur');
 const state=await page.evaluate(async()=>{
  const $=q=>document.querySelector(q),row=n=>$('[data-thread="Captain-'+n+'"]');
  const skin=s=>$('[name=skin][value='+s+']').click();
  const shape=img=>img.src.split('/').at(-2);
  async function check(count){
   const faces=[...document.querySelectorAll('#chatMembers img')];
   await Promise.all(faces.map(img=>img.decode()));
   if(faces.length!==count||new Set(faces.map(shape)).size!==13||
    !faces.every(i=>i.src.includes('/furfur-motion-01/')))throw Error('mixed or missing Furfur cast');
  }
  const tasks=notchCaptains.roster.map(({id},i)=>({...notchCaptains.demo()[0],
   id:'task'+i,title:'Task '+i,captainId:id,startedAt:1000+i}));
  const batch={messages:[],localSenders:['Captain-22'],pendingChoices:{pick:false}};
  inbox({...batch,tasks:[],taskRevision:1},true);
  await check(13);
  row(22).click();
  if($('#chatForm').dataset.route!=='mailbox')throw Error('connected captain missing');
  const q={question:'OK?',options:[{label:'OK'}]};
  inbox({...batch,tasks:[tasks[3],tasks[29]],taskRevision:2,messages:[{
   id:1,author:'Captain-30',text:'Choose',requiresConfirmation:true,choice:{key:'pick',questions:[q,q]}
  }]});
  await check(13);
  if(row(30).querySelector('.unread-count').textContent!=='1')throw Error('missing confirmation');
  row(30).click();
  $('#chatInput').value='draft';
  $('.choice-option').click();
  const verify=()=>{
   const face=row(30).querySelector('img');
   const art=[...TodaPreferences.fur.values()].find(c=>(c.id==='12-bubbles'?'nova':c.id)===shape(face));
   if(!art||face.src!==document.querySelectorAll('#captainRail img')[1].src||
    ['.stage-marker img','.choice-face'].some(sel=>shape($(sel))!==shape(face))||
    $('#messages').dataset.choiceSkin!=='furfur'||
    $('#messages').style.getPropertyValue('--choice-start')!==art.colors[0]||
    $('#taskProgress').style.getPropertyValue('--stage-start')!==art.colors[0])throw Error('inconsistent skin');
  };
  verify();
  skin('classic');row(28).click();$('#chatInput').value='other';
  row(4).click();$('#christmasHat').click();
  if(document.querySelectorAll('#chatMembers img[src*="captain-motion-christmas"]').length!==30)
   throw Error('missing human portraits');
  skin('furfur');await check(13);
  row(28).click();
  if($('#chatInput').value!=='other')throw Error('lost draft');
  row(30).click();verify();
  const name=$('#chatName').textContent,draft=$('#chatInput').value;
  document.querySelectorAll('.choice-option')[1].click();
  inbox({...batch,tasks:[],taskRevision:3});await check(13);
  if(!row(30).classList.contains('unassigned'))throw Error('stale task');
  inbox({...batch,tasks,taskRevision:4});await check(13);
  if($('#taskTabs').children.length<2||$('#threadTask').textContent!==tasks[29].title||
     $('#chatInput').value!==draft)throw Error('shared Furfur lost selected thread');
  const titles=[];
  for(const button of document.querySelectorAll('#chatMembers button')){
   button.click();
   for(const item of [...$('#taskTabs').children]){
    $('#taskSwitcher').click();
    if($('#taskTabs').hidden)throw Error('missing task menu');
    item.click();titles.push($('#taskSwitcher').firstElementChild.textContent);
   }
  }
  if(titles.length!==30||tasks.some(t=>!titles.includes(t.title)))throw Error('missing active tasks');
  if(new Set([...document.querySelectorAll('#captainRail img')].map(shape)).size!==5)throw Error('duplicate strip');
  const rotations=tasks.map((task,i)=>{
   inbox({...batch,tasks:[task],taskRevision:5+i});
   const face=shape($('#captainRail img'));
   if(face!==shape(row(i+1).querySelector('img')))throw Error('rotated captain differs from chat');
   return face;
  });
  for(const start of [0,13]){
   if(new Set(rotations.slice(start,start+13)).size!==13)throw Error('reused Furfur face before full cast');
  }
  inbox({...batch,tasks:[tasks[3]],taskRevision:35});
  const ongoing=shape($('#captainRail img'));
  inbox({...batch,tasks:[tasks[3],tasks[13]],taskRevision:36});
  if(shape($('#captainRail img'))!==ongoing||shape(row(14).querySelector('img'))===ongoing)
   throw Error('new task displaced or copied a working face');
  const second=shape(row(14).querySelector('img'));
  inbox({...batch,tasks:[tasks[13]],taskRevision:37});await check(13);
  if(shape($('#captainRail img'))!==second)throw Error('finishing a peer changed a working face');
  return {name,draft,sent};
 });
 assert.deepEqual(state,{name:'Quinn',draft:'draft',sent:[{key:'pick',threadId:'Captain-30',selected:[0,0]}]});
 await page.close();
 console.log('PASS Furfur chat, active and idle cast, history, choices, draft isolation and 30 tasks');
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true}),errors=[];
 try{
  await checkFurfurThreads(browser,errors);
  for(const desktop of [false,true]){
   const file=desktop?'output/Toda-Chat.html':'notch-preview.html';
   const page=await browser.newPage({locale:'zh-CN',colorScheme:desktop?'dark':'light',
    reducedMotion:'reduce',viewport:desktop?{width:390,height:720}:{width:1512,height:982}});
   page.setDefaultTimeout(5000);
   page.on('pageerror',e=>errors.push(e.message));
   page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('unexpected network request')});
   const $=id=>page.locator('#'+id),click=id=>$(id).click();
   await page.goto(pathToFileURL(path.resolve(__dirname,'..',file)).href);
   if(!desktop){await click('pet');await page.locator('#chatMembers button').first().click()}
   await page.locator('.contents.ready').waitFor();
   const name=await $('chatName').textContent();
   const thread=await page.locator('#chatMembers [aria-pressed=true]').getAttribute('data-thread');
   const openChat=()=>page.locator('[data-thread="'+thread+'"]').click();
   await $('chatInput').fill('保留这条草稿');
   await click('openSettings');
   assert(await $('preferences').isVisible());
   assert.equal(await $('settingsBack').count(),0);
   assert(await $('skinPanel').isVisible());
   assert.deepEqual(await page.locator('#settingsTabs button').allTextContents(),['皮肤','排列','通用']);
   await click('generalTab');
   const menu=$('languageMenu'),picker=$('languagePicker');
   const choose=async lang=>{
    await picker.click();
    await $('language-'+lang).click();
    assert(await menu.isHidden());
    assert.equal(await picker.getAttribute('aria-expanded'),'false');
   };
   assert.equal(await menu.locator('[role=option]').count(),34);
   await picker.click();
   assert(await menu.evaluate(node=>{
    const style=getComputedStyle(node),box=node.getBoundingClientRect();
    return style.backdropFilter.includes('blur(')&&box.bottom<=innerHeight&&box.right<=innerWidth&&
     node.scrollHeight>node.clientHeight&&node.querySelector('[aria-selected=true]').id==='language-system';
   }));
   await page.keyboard.press('End');
   assert.equal(await picker.getAttribute('aria-activedescendant'),'language-hu');
   assert(await menu.evaluate(node=>node.scrollTop>0));
   await page.keyboard.press('Escape');
   assert(await menu.isHidden()&&await $('preferences').isVisible());
   assert.equal(await picker.getAttribute('value'),'system');
   await picker.click();await click('generalTab');
   assert(await menu.isHidden());
   await picker.focus();await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
   assert.equal(await $('generalTab').innerText(),'General');
   assert(await $('notifyPermission').isHidden());
   const locales=await page.evaluate(()=>TodaI18n.locales);
   for(const lang of locales){
    await choose(lang);
    assert(await page.evaluate(lang=>{
     const el=id=>document.getElementById(id),words=TodaI18n.preferences[lang];
     return TodaI18n.locale===lang&&Object.values(words).every(Boolean)&&
      ['completed','cancelled','ended','inactive','noTasks','rollingOutput','todayInput','todayTotal'].every(k=>!!words[k])&&
      el('summaryPeriod').textContent===words.rollingOutput&&el('meterPeriod').textContent===words.rollingOutput&&
      el('inputLabel').textContent===words.todayInput&&el('totalLabel').textContent===words.todayTotal&&
      !/24|٢٤|۲۴|২৪/.test([words.noTasks,el('listTab').title,el('runningTasks').getAttribute('aria-label'),
        getComputedStyle(el('listTab'),'::after').content].join(' '))&&
      (lang!=='zh-Hans'||words.taskList==='任务列表')&&(lang!=='zh-Hant'||words.taskList==='任務列表')&&
      [...el('settingsTabs').children].every(t=>t.textContent===words[t.id]&&t.scrollWidth<=t.clientWidth+1)&&
      [...el('skinOptions').children].map(t=>t.textContent).join('|')==='Furfur|Tough Guy'&&
      el('christmasOption').textContent.trim()===words.christmas&&
      el('openSettings').title===words.settings&&el('sendButton').title===TodaI18n.strings.send&&
      el('usageTab').textContent.trim()===words.usageDetails&&el('listTab').textContent.trim()===words.taskList&&el('openHome').title===words.home&&el('preferences').scrollWidth<=el('preferences').clientWidth;
    },lang),lang);
   }
   await choose('ja');
   await click('confirmAlerts');await click('quietAlerts');
   await click('skinTab');
   await page.locator('[name=skin][value=classic]').check();
   await page.keyboard.press('Escape');
   await $('dropdown').waitFor({state:'hidden'});
   await click('pet');await $('preferences').waitFor();
   await openChat();
   assert(await $('chatPanel').isVisible());assert.equal(await $('chatName').textContent(),name);
   assert.equal(await $('chatInput').inputValue(),'保留这条草稿');
   assert.equal(await $('openHome').getAttribute('aria-label'),'ホーム');
   assert.equal(await page.locator('#chatMembers span:visible').count(),0);
   await click('openSettings');await click('generalTab');await click('openAgents');
   await $('connections').waitFor();
   assert.equal(await $('connectionTitle').innerText(),'エージェント接続');
   await page.locator('#connections [name=agent][value=codex]').uncheck();
   await click('saveSetup');await $('connections').waitFor({state:'hidden'});
   await openChat();
   if(desktop){
    assert(await $('taskProgress').isHidden());
    await click('openHome');await click('usageTab');
    assert.equal(await page.locator('#agentUsage [data-source]').count(),4);
   }
   await page.reload();
   if(!desktop)await click('pet');
   await $(desktop?'usagePanel':'chatPanel').waitFor();
   await click('openSettings');
   assert.equal(await picker.getAttribute('value'),'ja');
   assert(await page.locator('[name=skin][value=classic]').isChecked());
   assert(!await $('quietAlerts').isChecked()&&!await $('confirmAlerts').isChecked());
   await choose('system');
   assert.equal(await $('generalTab').innerText(),'通用');
   await click('confirmAlerts');await click('quietAlerts');
   await click('skinTab');
   await page.locator('[name=skin][value=furfur]').check();await click('openHome');
   if(desktop){
    assert.equal(await page.locator('#chatMembers .unread-count:visible').innerText(),'2');
    assert.equal(await page.locator('#agentUsage [data-source]').count(),4);
    assert(await $('usagePanel').isVisible());
    await page.locator('#chatMembers button').first().click();
   }else{
    assert.equal(await page.locator('#chatMembers img[src*="furfur-motion"]').count(),13);
    assert.equal(await page.locator('#chatMembers img').count(),13);
    assert.equal(await page.locator('#chatMembers img').evaluateAll(images=>new Set(images.map(i=>i.src)).size),13);
    await page.locator('#chatMembers img').evaluateAll(images=>Promise.all(images.map(i=>i.decode())));
   }
   const center=async locator=>{
    const box=await locator.boundingBox();return box.x+box.width/2;
   };
   const avatarCenter=await center(page.locator('#chatMembers .chat-person > :first-child').first());
   for(const id of ['chat','usage','list']){
    if(id==='chat')await page.locator('#chatMembers button').first().click();
    else {await click('openHome');await click(id+'Tab')}
    assert(Math.abs(await center($('openSettings').locator('svg'))-avatarCenter)<.1,id+' gear aligned to avatar column');
    const gear=await $('openSettings').boundingBox();
    assert(gear.x+gear.width<=(await $(id+'Panel').boundingBox()).x,id+' gear beside content');
    assert(Math.abs(await center($('openHome').locator('svg'))-avatarCenter)<.1);
    const fixed=await $('sideRail').boundingBox();
    await click('openSettings');assert.deepEqual(await $('sideRail').boundingBox(),fixed);
    assert(await $('openHome').isVisible()&&await $('chatMembers').isVisible()&&await $('openSettings').isVisible());
    if(id==='chat')await openChat();
    else await click('openHome');
    assert(await $(id+'Panel').isVisible());
    await page.keyboard.press('Escape');
    await $('dropdown').waitFor({state:'hidden'});
    await $('meter').hover();await $('usageBubble').waitFor();
    await click('pet');await $(id+'Panel').waitFor();
    if(id==='chat')assert.equal(await page.locator('#chatMembers [aria-pressed=true]').count(),1);
    else assert.equal(await $(id+'Tab').getAttribute('aria-selected'),'true');
   }
   await click('usageTab');await click('openSettings');await click('generalTab');
   await page.mouse.move(6,desktop?680:900);
   await $('dropdown').waitFor({state:'hidden'});
   await click('pet');await $('preferences').waitFor();
   await click('languagePicker');
   const strip=await $('captainRail').boundingBox();
   await page.mouse.move(strip.x+strip.width/2,strip.y+strip.height/2);
   assert(await $('dropdown').isVisible()&&await $('captainPeek').isHidden());
   await page.mouse.click(6,desktop?680:900);
   await $('dropdown').waitFor({state:'hidden'});
   await click('pet');await $('preferences').waitFor();
   assert(await menu.isHidden());
   await page.reload();
   if(!desktop)await click('pet');
   await $('preferences').waitFor();
   assert(await $('generalPanel').isVisible());
   await click('openHome');
   assert(await $('usagePanel').isVisible());
   await click('openSettings');
   await page.locator('[data-thread="Captain-3"]').click();
   assert(await $('chatPanel').isVisible());
   await page.reload();
   if(!desktop)await click('pet');
   await page.locator('[data-thread="Captain-3"][aria-pressed=true]').waitFor();
   await click('openSettings');await click('openHome');
   assert(await $('usagePanel').isVisible());
   assert.equal(await page.locator('#chatMembers [aria-pressed=true]').count(),0);
   console.log('PASS',file,'settings, 33 languages, skins, drafts, alerts, preview permissions, persistence and tab return');
   await page.close();
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
