// Run after build_toda_desktop.cjs. Exercise both renderers in isolated Chromium.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),path=require('node:path');
const errors=[];
async function selectSkin(page,skin){
 const card=skin==='furfur'?'furfur':'classic',hat=page.locator('#christmasHat');
 await page.locator('[name=skin][value='+card+']').check();
 assert.equal(await hat.isVisible(),card==='classic');
 if(card==='classic')await hat.setChecked(skin==='christmas');
 assert.equal(await page.locator('#skinGallery').getAttribute('data-skin'),skin);
 assert.equal(await page.locator('#skinOptions input:checked + .skin-sample').getAttribute('data-skin'),skin);
}
async function open(browser,file,width=1512,motion=false){
 const page=await browser.newPage({viewport:{width,height:width===320?568:982},locale:'zh-CN',
  reducedMotion:motion?'no-preference':'reduce'});
 page.on('pageerror',err=>errors.push(err.message));
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('unexpected remote request')});
 page.setDefaultTimeout(5500);
 await page.goto(pathToFileURL(path.resolve(__dirname,'..',file)).href);
 if(file==='notch-preview.html'){
  await page.locator('#pet').click();await page.locator('#openSettings').click();
 }
 await page.locator('#skinPanel').waitFor();
 if(motion)await page.locator('.contents.ready').waitFor();
 return page;
}
async function checkHatPreference(browser,file){
 const page=await open(browser,file);
 const stored=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('toda.ui.v1')));
 const hat=page.getByRole('switch',{name:'圣诞版'});
 const portraits=page.getByRole('radio',{name:'Tough Guy'});
 const gallery=page.locator('#skinGallery');
 for(const legacy of ['classic','christmas']){
  await page.evaluate(skin=>localStorage.setItem('toda.ui.v1',JSON.stringify({
   skin,language:'zh-Hans',position:'left',quiet:false
  })),legacy);
  await page.reload();await gallery.waitFor();
  assert.equal(await page.locator('#skinOptions input').count(),2);
  assert(await portraits.isChecked());
  assert.equal(await hat.isChecked(),legacy==='christmas');
  assert.equal(await gallery.getAttribute('data-skin'),legacy);
 }
 await page.getByRole('radio',{name:'Furfur'}).check();
 assert(await hat.isHidden());
 assert.equal((await stored()).skin,'furfur');
 await page.reload();await portraits.check();
 assert(await hat.isChecked());
 await page.waitForFunction(()=>[...document.querySelectorAll('#skinGallery canvas')].every(c=>!c.pending));
 const faces=await gallery.locator('canvas').elementHandles();
 const first=faces[0],pixels=await first.evaluate(c=>c.toDataURL());
 await hat.focus();await page.keyboard.press('Space');
 assert.equal(await gallery.getAttribute('data-skin'),'classic');
 assert(await first.evaluate(c=>c.isConnected));
 assert.notEqual(await first.evaluate(c=>c.toDataURL()),pixels);
 await page.locator('#christmasOption span').click();
 assert.equal(await first.evaluate(c=>c.toDataURL()),pixels);
 const {skin,christmas,position,quiet}=await stored();
 assert.deepEqual({skin,christmas,position,quiet},{skin:'classic',christmas:true,position:'left',quiet:false});
 await page.reload();await gallery.waitFor();
 assert(await hat.isChecked());
 await hat.uncheck();await page.reload();await gallery.waitFor();
 assert(!await hat.isChecked());
 assert.equal(await gallery.getAttribute('data-skin'),'classic');
 await page.close();
 console.log('PASS one Tough Guy card, legacy skin migration, keyboard and label toggle, Furfur round trip and reload');
}
async function checkGallery(page){
 const stage=page.locator('#skinGallery');
 await page.locator('#skinTab').focus();
 await page.keyboard.press('ArrowRight');
 assert(await page.locator('#orderPanel').isVisible());
 await page.keyboard.press('End');
 assert(await page.locator('#generalPanel').isVisible());
 await page.keyboard.press('Home');
 assert(await stage.isVisible());
 let backdrop;
 for(const skin of ['furfur','classic','christmas']){
  await selectSkin(page,skin);
  const count=skin==='furfur'?13:30;
  await page.waitForFunction(n=>{
   const cells=[...document.querySelectorAll('#skinGallery canvas')];
   return cells.length===n&&cells.every(c=>!c.pending&&
    c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>180));
  },count);
  assert.equal(await stage.locator('[data-state]').count(),0);
  const tint=await stage.evaluate(el=>{
   const rect=el.getBoundingClientRect();
   const children=[...el.querySelectorAll('canvas')];
   if(new Set(children.map(c=>c.dataset.character)).size!==children.length)throw Error('duplicate captain');
   if(children.some(c=>!/^[a-zA-Z]{1,5}$/.test(c.getAttribute('aria-label'))))throw Error('missing name');
   const panel=el.parentElement.getBoundingClientRect();
   if(Math.abs(rect.height-panel.height/2)>1)throw Error('preview height');
   const cards=document.getElementById('skinOptions').getBoundingClientRect();
   if(cards.top<=rect.bottom||cards.top-rect.bottom>33||cards.height>105||cards.width>457||
     cards.bottom>panel.bottom)throw Error('compact skin cards below gallery');
   if(rect.left-panel.left>11||panel.right-rect.right>11||getComputedStyle(el).borderWidth!=='0px'||
      getComputedStyle(el,'::after').borderTopWidth!=='0px'||!getComputedStyle(el).backgroundImage.includes('gradient'))
    throw Error('expected a wide, borderless gallery with a shared tint');
   if(getComputedStyle(el).overflow!=='hidden')throw Error('crop the cast within the gallery');
   const byDepth=children.map(c=>c.getBoundingClientRect()).sort((a,b)=>a.y+a.height/2-b.y-b.height/2);
   if(byDepth.at(-1).width<1.9*byDepth[0].width||byDepth.some((b,i)=>i&&b.width<byDepth[i-1].width-.1))
    throw Error('captains should grow continuously toward the foreground');
   if(new Set(byDepth.map(b=>Math.round(b.y+b.height/2))).size<children.length*.65)
    throw Error('captains should be staggered');
   let clipped=0;
   // Canvas readback can switch rasterizers. Ignore isolated changes in
   // antialiasing and compare all channels, including white eyes on pink fur.
   const minPixels=el.dataset.skin==='furfur'?64:1;
   for(const c of children){
    const pixels=()=>c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    const base=pixels();
    // Edge characters can be cropped, but their faces should stay in view.
    const box=c.getBoundingClientRect();
    let painted=0,visible=0;
    for(let i=0;i<base.length;i+=4){
     if(base[i+3]<=180)continue;
     painted++;
     const x=box.left+box.width*(i/4%c.width)/c.width;
     const y=box.top+box.height*Math.floor(i/4/c.width)/c.height;
     if(x>=rect.left&&x<rect.right&&y>=rect.top&&y<rect.bottom)visible++;
    }
    if(visible<painted*.5)throw Error('captain mostly hidden: '+c.getAttribute('aria-label'));
    if(visible<painted*.98)clipped++;
    c.gazeChanged=()=>{
     const current=pixels();
     let changed=0;
     for(let i=0;i<current.length;i+=4){
      if(base[i+3]<=240||current[i+3]<=240)continue;
      const delta=Math.max(Math.abs(base[i]-current[i]),Math.abs(base[i+1]-current[i+1]),Math.abs(base[i+2]-current[i+2]));
      if(delta>40&&++changed>=minPixels)return true;
     }
     return false;
    };
   }
   if(!clipped||clipped>children.length/2)throw Error('expected a few silhouettes at the edges');
   return [getComputedStyle(el).backgroundImage,getComputedStyle(el,'::before').backgroundImage];
  });
  backdrop??=tint;
  assert.deepEqual(tint,backdrop,'switching skins preserves the glass tint and light');
  const rect=await stage.boundingBox();
  await page.mouse.move(rect.x+rect.width*.48,rect.y+rect.height*.49);
  await page.waitForTimeout(120);
  const changed=await stage.evaluate(el=>{
   const rect=el.getBoundingClientRect();
   return [...el.querySelectorAll('canvas')].map(c=>{
    const box=c.getBoundingClientRect(),moved=c.gazeChanged();
    const dx=box.left+box.width*.5-rect.left-rect.width*.48;
    const dy=box.top+box.height*.5-rect.top-rect.height*.49;
    if(moved&&Math.hypot(dx,dy)>box.width*1.45)throw Error('distant face moved: '+c.dataset.character);
    return moved;
   });
  });
  assert.equal(await stage.evaluate(el=>new DOMMatrix(getComputedStyle(el,'::before').transform).m41),0,'reduced motion');
  const total=changed.filter(Boolean).length;
  assert(total>=2&&total<Math.min(15,count),'only a local group follows the pointer');
  await page.locator('#skinTab').hover();
  await page.waitForTimeout(130);
  assert(await stage.evaluate(el=>[...el.querySelectorAll('canvas')].every(c=>!c.gazeChanged())),'resting gaze restored');
  console.log('PASS',page.viewportSize().width,skin,count,'captains, gaze changes',total);
 }
}
async function playback(page){
 const stage=page.locator('#skinGallery');
 for(const skin of ['furfur','classic','christmas']){
  await selectSkin(page,skin);
  if(skin==='classic'){
   await page.waitForFunction(()=>document.querySelector('#skinGallery canvas[data-state]')&&
    ![...document.querySelectorAll('#skinGallery canvas')].some(c=>c.pending));
   assert(await stage.evaluate(el=>{
    const actor=el.querySelector('[data-state]'),state=actor.dataset.state;
    const toggle=document.getElementById('christmasHat');
    toggle.click();toggle.click();
    return actor.isConnected&&actor.dataset.state===state;
   }),'keep the playing actor when switching hats');
  }
  const rect=await stage.boundingBox();
  const positions=()=>stage.evaluate(el=>[...el.querySelectorAll('canvas')].map(c=>{
   const {x,y}=c.getBoundingClientRect();return [x,y];
  }));
  const start=await positions();
  const shadow=()=>stage.locator('canvas').last().evaluate(c=>getComputedStyle(c).filter);
  const rest=await shadow();
  await page.mouse.move(rect.x+rect.width*.90,rect.y+rect.height*.35);
  await page.waitForFunction(()=>new DOMMatrix(getComputedStyle(document.querySelector('#skinGallery'),'::before').transform).m41>30);
  assert.notEqual(await shadow(),rest,'cast shadow responds to the light');
  assert.deepEqual(await positions(),start,'pointer motion keeps every captain anchored');
  await page.locator('#skinTab').hover();
  await stage.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(animation=>animation.finished)));
  assert.equal(await stage.evaluate(el=>new DOMMatrix(getComputedStyle(el,'::before').transform).m41),0);
  assert.equal(await shadow(),rest,'lighting returns to rest on exit');
  if(skin==='furfur'){
   await page.setViewportSize({width:880,height:490});
   await page.waitForFunction(()=>document.getElementById('skinGallery').getBoundingClientRect().bottom<
    document.getElementById('skinOptions').getBoundingClientRect().top);
   await page.setViewportSize({width:1512,height:982});
  }
  const play=await stage.evaluate(async el=>{
   const states=new Set(),seen=new Set();
   let max=0,changed=false,previous='',actor;
   const start=performance.now();
   while(performance.now()-start<32000){
    await new Promise(resolve=>setTimeout(resolve,120));
    const active=[...el.querySelectorAll('[data-state]')];
    max=Math.max(active.length,max);
    if(!active.length&&performance.now()-start>700)throw Error('no playback');
    for(const c of active){states.add(c.dataset.state);seen.add(c.dataset.character)}
    if(active.length&&!changed){
     const photo=active[0].toDataURL();
     if(actor===active[0]&&photo!==previous)changed=true;
     actor=active[0];previous=photo;
    }
    if(states.size===6&&max===2&&changed)break;
   }
   return {states:[...states].sort(),seen:seen.size,max,changed};
  });
  assert.deepEqual(play.states,['failure','running','sleeping','thinking','waiting','waking']);
  assert(play.max===2&&play.changed&&play.seen>=2);
  console.log('PASS',skin,'all six states, 1–2 active at once');
 }
 await page.locator('#generalTab').click();
 const frozen=await stage.evaluate(el=>[...el.querySelectorAll('canvas')].map(c=>c.toDataURL()));
 await page.waitForTimeout(400);
 assert(await stage.evaluate((el,images)=>[...el.querySelectorAll('canvas')].every((c,i)=>c.toDataURL()===images[i]),frozen));
}
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true});
 try{
  const file='output/Toda-Settings.html';
  await checkHatPreference(b,file);
  for(const [source,width] of [[file,1512],['notch-preview.html',1512],[file,320]]){
   const p=await open(b,source,width);await checkGallery(p);await p.close();
  }
  await playback(await open(b,file,1512,true));
  assert.deepEqual(errors,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
