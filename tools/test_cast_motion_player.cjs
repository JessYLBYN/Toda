const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const page=await browser.newPage({viewport:{width:1000,height:780},locale:process.argv.includes('--christmas')?'en-US':'zh-CN'}),errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  const pack=process.argv.includes('--christmas')?'captain-motion-christmas':'captain-motion-01';
  await page.goto(pathToFileURL(path.resolve(__dirname,'../assets/notch',pack,'index.html')).href);
  assert.equal(await page.locator('#cast button').count(),30);
  const roster=require('../assets/notch/'+pack+'/manifest.json').characters;
  assert.deepEqual(await page.locator('#cast span').allTextContents(),roster.map(c=>c.name));
  assert.equal(new Set(roster.map(c=>c.name.toLowerCase().slice(0,2))).size,30);
  assert(roster.every(c=>/^[A-Z][a-z]{0,4}$/.test(c.name) && c.trait && c.name!==c.trait));
  assert.equal(await page.locator('#cast span[translate="no"]').count(),30);
  for(let i=0;i<6;i++){
   await page.locator('#states button').nth(i).click();
   await page.locator('#cast img').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
   assert(await page.locator('#cast img').evaluateAll(imgs=>imgs.every(im=>im.naturalWidth===160&&im.naturalHeight===160)));
  }
  await page.getByRole('button',{name:'Gus',exact:true}).click();
  assert.equal(await page.locator('#title').innerText(),'Gus · 唤醒');
  assert.equal(await page.locator('#save').getAttribute('href'),'15-loyal/waking.gif');
  assert.equal(await page.locator('#save').getAttribute('download'),'Gus-waking.gif');
  const mini=await page.locator('#mini').boundingBox();assert.equal(mini.width,22);assert.equal(mini.height,22);
  await page.getByLabel('动态',{exact:true}).uncheck();
  await page.locator('#hero').evaluate(img=>img.decode());
  assert((await page.locator('#hero').getAttribute('src')).endsWith('/portrait.png'));
  await page.setViewportSize({width:375,height:700});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);console.log('Verified all 180 previews, source portrait toggle, download target, square 22px view and mobile layout');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
