// Isolated file previews. Settings must not contact a service or prompt the OS.
const {chromium}=require('playwright-core');
const {pathToFileURL}=require('node:url');
const path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true}),errors=[];
 try{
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
      [...el('settingsTabs').children].every(t=>t.textContent===words[t.id]&&t.scrollWidth<=t.clientWidth+1)&&
      [...el('skinOptions').children].map(t=>t.textContent).join('|')==='Furfur|Tough Guy|Tough Guy Xmas'&&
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
   await page.locator('#connections [name=usage][value=codex]').uncheck();
   await page.locator('#connections [name=progress][value=codex]').uncheck();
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
    assert.equal(await page.locator('#chatMembers img[src*="captain-motion-01"]').count(),17);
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
    await $('pet').hover();await $(id+'Panel').waitFor();
    if(id==='chat')assert.equal(await page.locator('#chatMembers [aria-pressed=true]').count(),1);
    else assert.equal(await $(id+'Tab').getAttribute('aria-selected'),'true');
   }
   await click('usageTab');await click('openSettings');await click('generalTab');
   await page.mouse.move(6,desktop?680:900);
   await $('dropdown').waitFor({state:'hidden'});
   await $('pet').hover();await $('preferences').waitFor();
   await click('languagePicker');
   const strip=await $('captainRail').boundingBox();
   await page.mouse.move(strip.x+strip.width/2,strip.y+strip.height/2);
   assert(await $('dropdown').isVisible()&&await $('captainPeek').isHidden());
   await page.mouse.click(6,desktop?680:900);
   await $('dropdown').waitFor({state:'hidden'});
   await $('pet').hover();await $('preferences').waitFor();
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
