// Run after tools/build_toda_desktop.cjs. Always use an isolated browser.
const {chromium}=require('playwright-core');
const {pathToFileURL}=require('node:url');
const path=require('node:path'),assert=require('node:assert/strict');
const file=pathToFileURL(path.resolve(__dirname,'../output/Toda-Desktop.html')).href;
async function check(){
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const errors=[];
 try{
  for(const [width,height,dark,touch] of [[1680,945,false,false],[1024,650,true,false],[390,844,true,true],[320,568,false,true]]){
   const page=await browser.newPage({viewport:{width,height},locale:'zh-CN',colorScheme:dark?'dark':'light',hasTouch:touch});
   page.setDefaultTimeout(3500);
   page.on('pageerror',e=>errors.push(e.message));
   page.on('request',r=>{if(r.url().startsWith('http'))errors.push('Unexpected network request')});
   const $=selector=>page.locator(selector);
   const inside=async selector=>{
    const rect=await $(selector).boundingBox();
    assert(rect&&rect.x>=-1&&rect.y>=-1&&rect.x+rect.width<=width+1&&rect.y+rect.height<=height+1,selector+JSON.stringify(rect));
   };
   const enter=async target=>touch?target.tap():target.hover();
   await page.goto(file+'?manual');
   const slots=$('#captainRail button');
   assert.equal(await slots.count(),5);
   const notch=await $('#notch').boundingBox(),rail=await $('#captainRail').boundingBox(),meter=await $('#meter').boundingBox();
   assert.equal(notch.x+notch.width/2,width/2);
   assert.equal(rail.x+rail.width,notch.x);assert.equal(meter.x,notch.x+notch.width+8);
   for(const i of [0,2,4]){
    const b=slots.nth(i),canvas=b.locator('canvas');
    const head=await canvas.boundingBox();
    assert.equal(head.width,Math.min(rail.height-2,(await b.boundingBox()).width));
    assert.equal(head.height,head.width);
    assert(head.y>=rail.y+1 && head.y+head.height<=rail.y+rail.height-1);
    await enter(b);await page.waitForTimeout(395);
    assert(Math.abs((await canvas.boundingBox()).width-head.width*3)<.1,'3x hover');
    assert((await canvas.boundingBox()).y>=32);
    await inside('#captainPeek');await inside('#captainRail button[data-peek] canvas');
    assert.equal(await $('#captainRail [data-peek]').count(),1);
    assert(await page.evaluate(i=>{
      const tip=document.getElementById('captainPeek'),t=desk.list[i];
      return tip.innerText.includes(t.title)&&tip.innerText.includes(t.model)&&tip.innerText.includes(desk.stateName(t))&&/\d+:\d+/.test(tip.innerText);
    },i));
   }
   await enter($('#captainPeek'));await $('#complete').click();
   assert(await $('#captainPeek').isHidden());assert.equal(await $('.depart').count(),1);
   await $('.depart').waitFor({state:'detached'});assert.equal(await slots.count(),4);
   await enter($('#meter'));await page.waitForTimeout(350);await inside('#usageBubble');
   await enter($('#pet'));await $('.contents.ready').waitFor();await inside('#dropdown');
   assert(await page.evaluate(()=>{
    const panel=document.getElementById('dropdown').getBoundingClientRect();
    const shape=document.getElementById('outline').getBoundingClientRect();
    return Math.abs(shape.top)<1&&Math.abs(shape.left-panel.left)<1&&Math.abs(shape.right-panel.right)<1&&
     Array.from(document.querySelectorAll('.mac-left>*,.mac-right>*')).every(item=>{
      const r=item.getBoundingClientRect();
      return !r.width||getComputedStyle(item).visibility==='hidden'||r.right<=panel.left||r.left>=panel.right;
     });
   }),'full-width top edge with no clipped menu items');
   assert.equal(await $('#runningTasks .running-task:not([data-history]) canvas').count(),4);
   assert.equal(await $('#runningTasks [data-history] canvas').count(),1);
   const toggle=$('#completedToggle'),completed=$('#completedTasks');
   assert.equal(await $('#completedLabel').textContent(),'已完成');
   assert.equal(await $('#completedCount').textContent(),'1');
   assert(await completed.isHidden());
   assert.equal(await completed.locator('.task-heading span').count(),0);
   await toggle.scrollIntoViewIfNeeded();
   if(touch)await toggle.tap();else await toggle.click();
   assert.equal(await toggle.getAttribute('aria-expanded'),'true');
   assert(await completed.isVisible());
   if(touch)await toggle.tap();else await toggle.click();
   assert(await completed.isHidden());
   assert.equal(await $('#chatMembers canvas').count(),13);
   assert.equal(await $('#chatMembers .unassigned canvas').count(),9);
   assert.equal(await $('#chatMembers [data-thread="Captain-1"] .unread-count').textContent(),'2');
   const layout=()=>Promise.all(['#dropdown','#sideRail','#openHome','#chatMembers','#openSettings'].map(s=>$(s).boundingBox()));
   const frame=await layout();
   assert.equal(frame[0].height,Math.min(535,height-44));
   for(const key of ['chat','usage','list']){
    if(key==='chat')await $('[data-thread="Captain-8"]').click();
    else {await $('#openHome').click();await $('#'+key+'Tab').click()}
    await inside('#'+key+'Panel');await inside('#sideRail');
    assert.deepEqual(await layout(),frame,key+' keeps the frame and navigation in place');
    assert.equal(await $('#menuStatus').count(),0);
    if(key==='chat'){
     assert(await $('#threadState').isHidden());
     assert.equal(await $('#threadState').textContent(),'');
     assert.match(await $('#chatMembers [aria-pressed=true]').getAttribute('aria-label'),/执行中/);
     const red=await $('#chatMembers .unread-count:visible').first().evaluate(el=>getComputedStyle(el).backgroundColor);
     assert.equal(red,dark?'rgb(220, 51, 78)':'rgb(230, 49, 70)');
     assert(await $('#chatMembers .quiet-dot:visible').evaluateAll((dots,color)=>dots.length>0 &&
      dots.every(dot=>dot.textContent===''&&getComputedStyle(dot).backgroundColor===color),red));
     assert.equal(await $('#chatForm').evaluate(form=>getComputedStyle(form).borderTopWidth),'0px');
     assert(await page.evaluate(()=>{
      const box=document.getElementById('dropdown').getBoundingClientRect();
      const panel=document.getElementById('chatPanel');
      const chat=panel.getBoundingClientRect(),rail=document.getElementById('sideRail').getBoundingClientRect();
      return chat.left===rail.right && rail.left===box.left && chat.right===box.right && chat.top===box.top &&
       chat.bottom===box.bottom && getComputedStyle(panel).borderTopWidth==='0px' &&
       getComputedStyle(document.getElementById('chatMembers')).borderRightWidth==='0px' &&
       getComputedStyle(panel.querySelector('.thread-header')).borderBottomWidth==='0px';
     }));
     assert(await $('#chatMembers span:not([hidden])').evaluateAll(badges=>badges.length>1 &&
      badges.every(b=>getComputedStyle(b).boxShadow==='none' && getComputedStyle(b).borderWidth==='0px')));
     assert(await $('#chatInput').evaluate(input=>{
      const field=input.getBoundingClientRect(),add=document.getElementById('attachButton').getBoundingClientRect();
      const send=document.getElementById('sendButton').getBoundingClientRect();
      return add.left>=field.left && add.right<=field.left+parseFloat(getComputedStyle(input).paddingLeft) &&
       add.top>=field.top && add.bottom<=field.bottom &&
       send.left>=field.right-parseFloat(getComputedStyle(input).paddingRight) && send.right<=field.right &&
       send.top>=field.top && send.bottom<=field.bottom;
     }));
     const current=$('#taskProgress [aria-current=step]');
     await inside('#taskProgress');
     assert.equal(await current.locator('.stage-name').textContent(),'缩短首页卡片 入场间隔');
     assert.equal(await $('#taskProgress [data-phase=done]').count(),7);
     assert.equal(await $('#compactStage').isVisible(),width<=530);
     assert(await $('#taskProgress').evaluate(el=>el.getBoundingClientRect().left>=
      document.getElementById('messages').getBoundingClientRect().right));
     await enter(current);
     await inside('#taskProgress .stage-tip:visible');
     assert.equal(await current.getAttribute('aria-describedby'),'stageTip');
     assert((await $('#stageTip').innerText()).includes('40 毫秒'));
     for(const n of [12,1,9,8]){
      await $('[data-thread="Captain-'+n+'"]').click();
      await page.waitForFunction(()=>[...document.querySelectorAll('#chatMembers .chat-person')].every(b=>
       new DOMMatrixReadOnly(getComputedStyle(b,'::before').transform).a===Number(b.matches('[aria-pressed=true]'))));
      assert(await $('#chatMembers .chat-person').evaluateAll((buttons,n)=>{
       const marked=buttons.filter(b=>b.matches('[aria-pressed=true]'));
       if(marked.length!==1||marked[0].dataset.thread!=='Captain-'+n)return false;
       const bar=getComputedStyle(marked[0],'::before'),box=marked[0].getBoundingClientRect();
       const edge=document.getElementById('sideRail').getBoundingClientRect().left;
       const face=getComputedStyle(marked[0]);
       return face.backgroundColor==='rgba(0, 0, 0, 0)' && face.boxShadow==='none' &&
        bar.backgroundColor==='rgb(0, 122, 255)' && bar.clipPath.startsWith('path(') &&
        bar.width==='4px' && bar.transformOrigin.startsWith('0px ') && box.left+parseFloat(bar.left)===edge &&
        parseFloat(bar.top)+parseFloat(bar.height)/2===box.height/2;
      },n),'the selected captain has only a curved blue bar centered on the panel edge');
      if(n===1){
       assert.equal(await $('#threadState').textContent(),'等待中');
       const cards=$('#messages .choice-card');
       assert.equal(await cards.count(),2);
       assert(await cards.evaluateAll(cards=>cards.every(c=>c.scrollWidth<=c.clientWidth &&
        c.querySelector('.choice-face') && ['start','middle','end'].every((key,i)=>
         getComputedStyle(c).getPropertyValue('--choice-'+key).trim()===desk.art(1).colors[i]))));
       const short=cards.first().locator('.choice-option');
       assert(await short.evaluateAll(([a,b])=>a.offsetTop===b.offsetTop),'short answers fit side by side');
       const option=cards.last().locator('.choice-option').filter({hasText:'Continue'});
       await option.click();
       assert.equal(await option.getAttribute('aria-pressed'),'true');
       assert(await option.isDisabled());
       assert.equal(await cards.last().locator('.choice-face').count(),0);
       assert(await short.first().isEnabled());
       if(width===1680){
        const themes=new Set();
        for(const skin of ['classic','christmas','furfur']){
         await $('#openSettings').click();
         if(skin==='christmas')await $('#christmasHat').check();
         else await $('[name=skin][value='+skin+']').check();
         await $('[data-thread="Captain-1"]').click();
         assert.equal(await $('#messages').getAttribute('data-choice-skin'),skin);
         assert.equal(await cards.locator('.choice-face').count(),1);
         assert.equal(await option.getAttribute('aria-pressed'),'true');
         themes.add(await option.evaluate(el=>getComputedStyle(el).backgroundColor));
        }
        assert.equal(themes.size,3,'changing skins retints an answered question without resubmitting');
       }
      }
      if(n===9){assert(await $('#taskProgress').isHidden());continue}
      assert(await $('#taskProgress').evaluate((el,n)=>['start','middle','end'].every((key,i)=>
       el.style.getPropertyValue('--stage-'+key)===desk.art(n).colors[i]),n));
     }
     assert(await $('#sendButton').isDisabled());
     await $('#chatInput').fill('纸飞机');await $('#sendButton').click();
     assert.equal(await $('.message.own p').last().textContent(),'纸飞机');
     assert(await $('#sendButton').isDisabled());
     assert.equal(await $('#chatMembers .unassigned canvas').first().evaluate(c=>getComputedStyle(c).filter),'contrast(0.6)');
     await $('#chatInput').fill('在此页试发一条消息');await $('#chatInput').press('Enter');
     assert.equal(await $('.message.own p').last().textContent(),'在此页试发一条消息');
    }
    if(key==='usage'){
     assert.equal(await $('#inputLabel').textContent(),'今日输入');
     assert.equal(await $('#totalLabel').textContent(),'今日总量');
     assert.equal(await $('#usageDate').count(),0);
     assert.equal(await $('#usageState').isVisible(),false);
     assert.equal(await $('#usageDays button').count(),7);
     assert.equal(await $('.hour').count(),24);
     assert.equal(await $('.hour>span:visible').count(),width<=480?12:24);
     assert(await $('#usagePanel').evaluate(panel=>panel.scrollWidth<=panel.clientWidth+1));
     const counters=await $('#menuSummary .summary-count,#menuSummary strong').allTextContents();
     await $('#usageDays button').first().click();
     assert(await $('#dayTotals').isVisible());
     assert.deepEqual(await $('#menuSummary .summary-count,#menuSummary strong').allTextContents(),counters);
     assert.equal(await $('#usageState').textContent(),'');
     assert(await page.evaluate(()=>{
      const read=id=>Number(document.getElementById(id).textContent.replaceAll(',',''));
      const todayOutput=read('totalValue')-read('inputValue');
      return read('summaryCount')===read('outputCount') &&
       todayOutput>0 && read('summaryCount')>=todayOutput;
     }));
    }
   }
   await page.keyboard.press('Escape');await page.waitForTimeout(480);await $('#pick').click();
   await inside('#finder');
   assert.equal(await $('#portraits button').count(),13);
   await $('#cycle').click();await $('#closeFolder').click();
   await enter(slots.first());
   assert.equal(await page.evaluate(()=>desk.active.captainId),'09-bean');
   await page.keyboard.press('Escape');await $('#pick').click();
   await $('#search').fill('彩虹');assert.equal(await $('#portraits button:visible').count(),1);
   await $('#portraits button:visible').click();
   assert.equal(await page.evaluate(()=>desk.active.captainId),'08-rainbow');
   await page.keyboard.press('Escape');
   await $('#playTour').click();await page.waitForTimeout(1700);
   assert(await $('#pointer').isVisible());assert(await $('#captainPeek').isVisible());
   await page.keyboard.press('Escape');assert(await $('#pointer').isHidden());
   console.log('OK',width,height,dark?'dark':'light',touch?'tap':'mouse');
   await page.close();
  }
  const quiet=await browser.newPage({reducedMotion:'reduce'});
  await quiet.goto(file);await quiet.waitForTimeout(150);
  assert(await quiet.locator('#pointer').isHidden());
  await quiet.locator('#captainRail button').first().hover();
  const sample=()=>quiet.locator('#captainRail canvas').first().evaluate(c=>c.toDataURL());
  const a=await sample();await quiet.waitForTimeout(300);assert.equal(await sample(),a);
  // Compare the raw canvas before CSS compositing, including newly unassigned captains.
  const stills=await quiet.evaluate(()=>{
   window.dispatchEvent(new CustomEvent('notch:tasks',{detail:[]}));
   return [...document.querySelectorAll('#chatMembers .unassigned canvas')].map(c=>{
    const id=desk.art(Number(c.parentElement.dataset.thread.slice(8))).id;
    const full=desk.canvas(42);
    FurfurMotion.render(full.getContext('2d'),id,'running',0);
    return {id,fullDetail:c.toDataURL()===full.toDataURL(),filter:getComputedStyle(c).filter};
   });
  });
  assert.equal(stills.length,13);
  for(const still of stills){
   assert(still.fullDetail,still.id+' lost texture before the overlay');
   assert.equal(still.filter,'contrast(0.6)',still.id);
  }
  console.log('OK 13 full-detail chat portraits under the gray overlay');
  assert.deepEqual(errors,[]);console.log('OK reduced motion, no external requests or exceptions');
 }finally{await browser.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1});
