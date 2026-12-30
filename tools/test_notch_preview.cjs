// Run with playwright-core available on NODE_PATH; screenshots go to a temporary directory.
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const {mkdtempSync} = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

(async () => {
 const out = mkdtempSync(path.join(os.tmpdir(), 'notch-layout-'));
 console.log('Screenshots:', out);
 const browser = await chromium.launch({channel:'chrome', headless:true});
 let failures = 0;
 try {
  for (const theme of ['light','dark']) for (const [width,height] of [[1512,982],[800,600]]) {
   const page = await browser.newPage({colorScheme:theme,viewport:{width,height}});
   const id = theme + '-' + width, errors = [];
   page.on('pageerror', e=>errors.push(e.message));
   const $ = s=>page.locator(s);
   const check = (label, pass) => {
    console.log(pass ? 'PASS' : 'FAIL', id, label);
    if (!pass) failures++;
   };
   const shows = s=>$(s).isVisible();
   const inside = (s,parent)=>page.evaluate(([s,p])=>{
    const a=document.querySelector(s).getBoundingClientRect(), b=document.querySelector(p).getBoundingClientRect();
    return a.width>0 && a.height>0 && a.left>=b.left-1 && a.right<=b.right+1 && a.top>=b.top-1 && a.bottom<=b.bottom+1 && a.right<=innerWidth+1 && a.bottom<=innerHeight+1;
   },[s,parent]);
   const shot = name=>$('#dropdown').screenshot({path:path.join(out,id+'-'+name+'.png')});
   await page.goto(pathToFileURL(path.resolve(__dirname,'../notch-preview.html')).href+'?cutout='+(width>1000?1:0));
   check('collapsed strip only', !(await shows('#dropdown')) && !(await shows('#usageBubble')) && await shows('#meter'));
   await $('#meter').hover();
   await $('#usageBubble').waitFor();
   check('fixed token tooltip from first hover',await $('#usageBubble').evaluate(b=>{
    const style=getComputedStyle(b);
    return style.opacity==='1'&&style.transform==='none'&&!frame;
   }));
   check('bubble only; same count', !(await shows('#dropdown')) && (await $('#meter').getAttribute('aria-label')).endsWith(await $('#outputCount').innerText()));
   const gaps=await $('#meter .digit-gap').allTextContents();
   check('blank digit separators', gaps.length===2 && gaps.every(t=>!t.trim()));
   check('leading and grouping spaces match',await $('#meter').evaluate(m=>{
    const r=[...m.querySelectorAll('.digit')].map(d=>d.getBoundingClientRect());
    // On flat screens the live menu trigger occupies the leading space.
    const start=m.closest('[data-joined]')?m.closest('.island'):m;
    return Math.abs(r[0].left-start.getBoundingClientRect().left-(r[2].left-r[1].right))<.2;
   }));
   check('plus is 3px smaller', await page.evaluate(()=>parseFloat(getComputedStyle(document.querySelector('#meter .digit')).fontSize)-parseFloat(getComputedStyle(document.querySelector('#meter .meter-plus')).fontSize)===3));
   check('flips only changed digits',await page.evaluate(()=>{
    renderUsage({total:1200},900,false);
    renderUsage({total:1200},900,true);
    const changed=()=>Array.from(document.querySelectorAll('#meter .digit'),(d,i)=>d.children.length>2?i:null).filter(i=>i!==null);
    if(changed().length)return false;
    renderUsage({total:1200},901,true);
    return String(changed())==='7';
   }));
   await page.waitForFunction(()=>document.querySelectorAll('#meter .digit .half').length===16);
   await page.mouse.move(5,height-5);
   check('bubble dismissed', !(await shows('#usageBubble')));
   const topBar=()=>page.evaluate(()=>['#captainRail','.island','#meterRegion'].map(selector=>{
    const r=document.querySelector(selector).getBoundingClientRect();
    return [r.left,r.top,r.width,r.height].map(Math.round);
   }));
   const strip=await topBar();
   const aligned=()=>page.evaluate(()=>{
    const shape=document.querySelector('#outline'),panel=document.querySelector('#dropdown');
    const black=shape.getBoundingClientRect(),body=panel.getBoundingClientRect();
    const y=-panel.offsetTop/2;
    return Math.abs(black.left-body.left)<1 && Math.abs(black.right-body.right)<1 &&
     Math.abs(black.top-document.querySelector('#notch').getBoundingClientRect().top)<1 &&
     [1,panel.clientWidth-1].every(x=>shape.isPointInFill(new DOMPoint(x,y))) &&
     getComputedStyle(document.querySelector('#pet'),'::before').content==='none';
   });
   check('top captain visible before opening',await shows('#captainRail img'));
   await $('#pet').hover();
   await page.mouse.move(5,height-5);
   await page.waitForTimeout(180);
   check('passing across the top launcher does not flash the panel',!(await shows('#dropdown')));
   if(width>1000)await $('#pet').hover();else await $('#pet').click();
   await $('.contents.ready').waitFor();
   check('top bar spans both panel edges up to the screen top',await aligned());
   check('only top contents hide',!(await shows('#meter')) && !(await shows('#captainRail img')) &&
    await shows('#summaryCount') && await $('#chatMembers img').first().isVisible());
   for(const [x,y,w,h] of [strip[0],strip[2]])await page.mouse.move(x+w/2,y+h/2);
   check('no hover tips over hidden controls',!(await shows('#captainPeek')) && !(await shows('#usageBubble')) && await shows('#dropdown'));
   await page.mouse.move(5,height-5);
   await $('#pet').hover();
   await page.waitForTimeout(310);
   check('returning to the top edge cancels dismissal',await $('#pet').getAttribute('aria-expanded')==='true');
   const layout=()=>Promise.all(['#dropdown','#sideRail','#openHome','#chatMembers','#openSettings'].map(s=>$(s).boundingBox()));
   const frame=await layout();
   check('home tabs leave breathing room',await $('#homeTabs').evaluate(tabs=>
    tabs.offsetWidth<=320&&tabs.offsetWidth<tabs.parentElement.clientWidth));
   for (const name of ['list','usage','chat']) {
    if(name==='chat')await $('[data-thread="Captain-1"]').click();else await $('#'+name+'Tab').click();
    assert.deepEqual(await layout(),frame,name+' keeps the frame and navigation in place');
    check(name+' panel and rail fit',await inside('#'+name+'Panel','#dropdown') && await inside('#sideRail','#dropdown'));
    check(name+' active panel only',await $('.menu-page:visible').count()===1 && await $('.tab-panel:visible').count()===Number(name!=='chat'));
    await shot(name);
   }
   check('hour chart has all 24 columns',await $('.hour').count()===24);
   check('chat hides summary; avatar loaded',!(await shows('#menuSummary')) && await $('#chatMembers img').first().evaluate(img=>img.naturalWidth>0));
   check('no divider above the composer',await $('#chatForm').evaluate(form=>getComputedStyle(form).borderTopWidth==='0px'));
   check('solid island surface with narrower glass tabs',await $('#dropdown').evaluate(panel=>{
    const tabs=panel.querySelector('#homeTabs'),glass=getComputedStyle(tabs);
    const solid=matchMedia('(prefers-reduced-transparency:reduce), (prefers-contrast:more)').matches;
    return getComputedStyle(panel.querySelector('#outline')).fill===getComputedStyle(document.querySelector('.island')).backgroundColor&&
     (solid ? glass.backdropFilter==='none' : glass.backdropFilter.includes('blur('));
   }));
   check('full roster with an avatar-only column',await $('#chatMembers button').count()===30 && await inside('#chatMembers','#sideRail'));
   await $('.message-actions button').first().click();
   check('reply preview fits',await inside('#replyContext','#chatPanel'));
   await $('#clearReply').click();
   check('chat shows the English recipient',await $('#chatName').textContent()==='Milo' && !await $('#mentionButton').count());
   const transfer=await page.evaluateHandle(()=>{
    const data=new DataTransfer(); data.items.add(new File(['test'],'layout-test.txt',{type:'text/plain'}));return data;
   });
   await $('#messages').dispatchEvent('dragover',{dataTransfer:transfer});
   check('drop hint fits',await inside('.drop-hint','#chatPanel'));
   await $('#messages').dispatchEvent('drop',{dataTransfer:transfer});
   check('attachment draft fits',await inside('.file-chip','#chatPanel') && !(await shows('.drop-hint')));
   check('attachment control inside the text field',await inside('#attachButton','#chatInput'));
   check('send icon inside the text field',await inside('#sendButton','#chatInput')&&await shows('#sendButton svg'));
   check('portrait task stages',await inside('#taskProgress','#chatPanel') &&
    await $('#taskProgress [aria-current=step] img').evaluate(img=>img.naturalWidth>0) &&
    await $('#taskProgress').evaluate(list=>list.style.getPropertyValue('--stage-middle')===window.portraitColors['01-curious']));
   const [picker]=await Promise.all([page.waitForEvent('filechooser'),$('#attachButton').click()]);
   await picker.setFiles(path.resolve(__dirname,'../assets/notch/idle_portrait_v2_256.png'));
   await $('#chatForm button[type=submit]').click();
   await $('.sent-file img').evaluate(img=>img.decode());
   check('file and image sent',await $('.message.own .sent-file').count()===2 && await $('.file-chip').count()===0);
   await $('#openHome').click(); await $('#usageTab').focus(); await page.keyboard.press('ArrowLeft');
   check('keyboard task selection',await shows('#listPanel'));await page.keyboard.press('ArrowRight');
   check('keyboard tab selection',await shows('#usagePanel'));
   await $('#listTab').click();
   for(const count of [0,16]){
    await page.evaluate(count=>{
     const [sample]=notchCaptains.demo();
     const detail=Array.from({length:count},(_,i)=>({...sample,id:'check-'+i,captainId:notchCaptains.roster[i].id}));
     window.dispatchEvent(new CustomEvent('notch:tasks',{detail}));
    },count);
    assert.deepEqual(await layout(),frame,'task count must not resize the menu');
    check('top bar stays aligned after task changes',await aligned());
    if(!count)check('empty task list',await shows('.task-empty'));
    else{
     await $('.running-task').last().scrollIntoViewIfNeeded();
     check('last task reachable inside list',await inside('.running-task:last-child','#runningTasks'));
    }
   }
   await page.evaluate(()=>renderUsage({total:42},1234567890));
   check('top bar stays aligned with a longer token counter',await aligned());
   await page.keyboard.press('Escape');
   check('contents stay hidden during collapse',!(await shows('#meter')) && !(await shows('.captain-more')));
   await $('#dropdown').waitFor({state:'hidden'});
   check('restores updated tasks and token count',await shows('#meter') && await shows('.captain-more') &&
    await $('.captain-more').textContent()==='+11' && await $('#meter .digit').count()===10);
   if(width>1000)await $('#pet').hover();else await $('#pet').click();
   await $('.contents.ready').waitFor();
   await page.mouse.move(5,height-5);
   await $('#dropdown').waitFor({state:'hidden'});
   check('pointer leave restores both halves of the bar',await shows('#meter') && await shows('.captain-more'));
   if(width>1000)await $('#pet').hover();else await $('#pet').click();
   await $('.contents.ready').waitFor();
   // Interrupt the close with a usage tooltip that disappears before the next frame.
   await page.evaluate(()=>{
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    const region=document.getElementById('meterRegion');
    for(const type of ['pointerenter','pointerleave'])
     region.dispatchEvent(new PointerEvent(type,{pointerType:'mouse'}));
   });
   check('interrupted collapse restores the strip immediately',!(await shows('#dropdown')) &&
    !(await shows('#usageBubble')) && await shows('#meter') && await shows('.captain-more'));
   check('no uncaught errors',!errors.length);
   await page.close();
  }
 } finally {await browser.close()}
 assert.equal(failures,0,failures+' layout checks failed');
})().catch(e=>{console.error(e);process.exitCode=1});
