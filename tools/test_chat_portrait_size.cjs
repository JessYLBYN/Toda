// Compare visible artwork, not the transparent frame. Run after build_toda_desktop.cjs.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict'),path=require('node:path');

async function check(page,file,skin){
 const desktop=file.startsWith('output/');
 await page.goto('https://toda.test/'+file+'?captainStyle='+skin);
 if(!desktop){await page.locator('#pet').click();await page.locator('[data-thread="Captain-1"]').click()}
 await page.locator('#chatPanel').waitFor();
 const deltas=await page.evaluate(async skin=>{
  const rail=document.getElementById('chatMembers');
  const rows=notchCaptains.roster;
  const tasks=rows.map(({id},i)=>({id:'size-'+i,captainId:id,agentId:'test',startedAt:Date.now(),
   origin:performance.now(),title:'test',status:'running'}));
  function bounds(button){
   const face=button.firstElementChild,box=face.getBoundingClientRect(),slot=button.getBoundingClientRect();
   const c=document.createElement('canvas');
   c.width=c.height=face.naturalWidth||face.width;
   const ctx=c.getContext('2d');
   // WebP drawImage uses the default frame. Sample the same neutral pose offline.
   if(face.tagName==='CANVAS'&&face.dataset.task){
    if(face.width!==box.width*2)throw Error('resampled portrait');
    TodaPortraits.draw(face,skin,Number(button.dataset.thread.slice(8)),'running',0);
   }
   ctx.drawImage(face,0,0);
   const data=ctx.getImageData(0,0,c.width,c.height).data;
   let l=c.width,t=c.height,r=-1,b=-1;
   for(let i=0;i<data.length/4;i++){
    if(data[i*4+3]<32)continue;
    const x=i%c.width,y=Math.floor(i/c.width);
    l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);
   }
   if(r<0)throw Error('missing '+button.dataset.thread);
   const unit=box.width/c.width,dx=box.left-slot.left,dy=box.top-slot.top;
   return [dx+l*unit,dy+t*unit,dx+(r+1)*unit,dy+(b+1)*unit];
  }
  async function measure(list){
   window.dispatchEvent(new CustomEvent('notch:tasks',{detail:list}));
   await Promise.all([...rail.querySelectorAll('img')].map(img=>img.decode()));
   if(window.portraitSheets)await Promise.all(rows.map(({id})=>{
    const img=new Image();img.src=portraitSheets[parseInt(id)].src;return img.decode();
   }));
   await new Promise(requestAnimationFrame);
   return Object.fromEntries([...rail.children].map(b=>[b.dataset.thread,bounds(b)]));
  }
  const active=await measure(tasks),idle=await measure([]);
  return rows.map(({tag})=>Math.max(...active[tag].map((v,i)=>Math.abs(v-idle[tag][i]))));
 },skin);
 assert.equal(deltas.length,desktop?13:30);
 assert(Math.max(...deltas)<1,file+' '+skin+' edge offsets '+JSON.stringify(deltas));
 console.log('PASS',file,skin,deltas.length,'portraits, max edge offset',Math.max(...deltas).toFixed(2),'px');
}

(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1512,height:982},deviceScaleFactor:2});
  // Serve the local template and images from one isolated origin for canvas reads.
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!=='https://toda.test'||url.pathname==='/favicon.ico')return route.abort();
   return route.fulfill({path:path.join(__dirname,'..',url.pathname)});
  });
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  for(const file of ['notch-preview.html','output/Toda-Chat.html'])
   for(const skin of ['classic','christmas'])await check(page,file,skin);
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
