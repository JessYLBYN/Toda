// Compare the actual tab and visible recipient against Toda's 33-language catalog.
const {chromium}=require('playwright-core');
const {pathToFileURL}=require('node:url');
const path=require('node:path'),assert=require('node:assert/strict');
const chat={
 en:'Chat','zh-Hans':'聊天','zh-Hant':'聊天',ja:'チャット',ko:'채팅',fr:'Discussion',
 de:'Chat',es:'Chat','pt-BR':'Chat',it:'Chat',nl:'Chat',ru:'Чат',uk:'Чат',pl:'Czat',tr:'Sohbet',
 ar:'الدردشة',he:'צ׳אט',fa:'گفت‌وگو',hi:'चैट',bn:'চ্যাট',id:'Obrolan',vi:'Trò chuyện',
 th:'แชท',ms:'Sembang',fil:'Chat',sv:'Chatt',da:'Chat',nb:'Chat',fi:'Keskustelu',cs:'Chat',
 el:'Συνομιλία',ro:'Chat',hu:'Csevegés'
};
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const errors=[];
 try{
  assert.equal(Object.keys(chat).length,33);
  for(const [source,expected,recipient] of [['notch-preview.html',30,'Milo'],['output/Toda-Chat.html',13,'Finn']]){
   const file=pathToFileURL(path.resolve(__dirname,'..',source)).href;
   const page=await browser.newPage({locale:'zh-HK',reducedMotion:'reduce',
    viewport:expected===13?{width:320,height:568}:{width:1512,height:982}});
   page.on('pageerror',e=>errors.push(e.message));
   page.setDefaultTimeout(5000);
   for(const [locale,title] of Object.entries(chat)){
    await page.goto(file+'?lang='+locale);
    if(expected===30){
     await page.locator('#pet').click();await page.locator('[data-thread="Captain-1"]').click();
    }
    const data=await page.evaluate(()=>{
     const get=id=>document.getElementById(id);
     const people=[...get('chatMembers').children];
     return {
      translated:TodaI18n.strings.chat,
      home:get('openHome').title,list:get('listTab').textContent.trim(),usage:get('usageTab').textContent.trim(),
      locale:TodaI18n.locale,apiNote:TodaApiNote(),route:TodaRouteCopy(),summary:TodaPlanNotice(),handoff:TodaHandoffLabels(),
      picker:!!get('summaryProvider')||!!get('summarySettings'),
      english:people.every(b=>!b.translate&&/^[A-Za-z]{1,5}$/.test(b.title.split(' · ')[0])),
      name:get('chatName').textContent,
      input:get('chatInput').placeholder,
      send:get('sendButton').getAttribute('aria-label')===TodaI18n.strings.send &&
       get('sendButton').title===TodaI18n.strings.send && !!get('sendButton').querySelector('svg'),
      count:people.length,
      marked:get('chatName').translate,
      overflow:get('chatPanel').scrollWidth>get('chatPanel').clientWidth,
     };
    });
    assert.deepEqual([data.locale,data.translated,data.english,data.name,data.count,data.marked,data.overflow],
     [locale,title,true,recipient,expected,false,false],locale+' '+source);
    assert(data.home&&data.list&&data.usage&&data.list!==data.usage,locale+' home navigation');
    assert(data.handoff.length===3&&data.handoff.every(Boolean)&&(data.handoff[0]==='Copy draft')===(locale==='en'));
    assert(data.apiNote.includes('Toda')&&data.route.every(Boolean)&&(data.route[0]==='No agent session connected')===(locale==='en'),locale+' API consent');
    assert(!data.picker&&data.summary.trim()&&
     data.summary.startsWith('Opening a chat')===(locale==='en'),locale+' progress disclosure');
    assert(data.input.endsWith(recipient));
    assert(data.send,locale+' send icon');
    await page.locator('#openHome').click();
    assert(await page.evaluate(()=>{
     const tabs=document.getElementById('homeTabs');
     return tabs.clientHeight>0 && tabs.dir===(['ar','fa','he'].includes(TodaI18n.locale)?'rtl':'ltr') &&
      [...tabs.children].every(b=>b.clientWidth>0 && b.scrollWidth<=b.clientWidth+1);
    }),locale+' Home tab labels fit');
    await page.locator(expected===13?'[data-thread="Captain-8"]':'[data-thread="Captain-1"]').click();
   }
   await page.goto(file);
   assert.equal(await page.evaluate(()=>TodaI18n.locale),'zh-Hant');
   if(expected===13){
    await page.locator('[data-thread="Captain-9"]').click();
    assert.equal(await page.locator('#chatName').innerText(),'Peek');
    await page.locator('[data-thread="Captain-12"]').click();
    assert.equal(await page.locator('#chatName').innerText(),'Nova');
   }
   console.log('PASS 33 tab and send labels, stable English names, regional fallback:',source);
   await page.close();
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
