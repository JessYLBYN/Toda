const {chromium}=require('playwright');
const sharp=require('sharp');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const dir=path.join(__dirname,'../assets/notch/cat-captains/drafts/notch-readability-v1');
async function main(){
 const svg=await fs.readFile(path.join(dir,'07-aloof.svg'),'utf8');
 const raster=size=>sharp(Buffer.from(svg.replace(/(width|height)="352"/g,'$1="'+size+'"'))).png().toBuffer();
 const sources=[['22px PNG',await raster(22),'image/png'],['44px PNG · @2x',await raster(44),'image/png'],['SVG',Buffer.from(svg),'image/svg+xml']];
 const cols=sources.map(([label,data,mime])=>`<section><b>${label}</b><div class="bar"><img alt="黑白猫" src="data:${mime};base64,${data.toString('base64')}"></div><canvas width="132" height="132"></canvas></section>`).join('');
 const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>黑白猫 · Retina 对照</title><style>
 *{box-sizing:border-box}body{margin:0;background:#f2f0ec;color:#29282b;font:14px -apple-system,BlinkMacSystemFont,sans-serif}main{width:480px;max-width:100%;padding:16px;margin:auto}h1{font-size:18px;margin:0 0 6px}p{font-size:12px;margin:0 0 14px;color:#555}article{display:grid;grid-template-columns:repeat(3,1fr);gap:2px}section{text-align:center;min-width:0}b{display:block;font-size:12px;margin-bottom:7px}.bar,canvas{background:#19191c}.bar{height:38px;display:grid;place-items:center}.bar img{width:22px;height:22px}canvas{margin-top:2px;width:100%;height:110px;object-fit:contain;image-rendering:pixelated;display:block}footer{font-size:11px;color:#555;margin-top:7px}
 </style><main><h1>同一只猫 · 三种渲染</h1><p>上排：同为 22 × 22 CSS 像素　 /　 下排：屏幕像素放大</p><article>${cols}</article><footer>下排取自 2× 屏幕渲染截图，不是重新绘制的大图。</footer></main></html>`;
 const htmlPath=path.join(dir,'retina-proof.html');
 const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:480,height:300},deviceScaleFactor:2});
  await page.setContent(html);
  await page.evaluate(()=>Promise.all(Array.from(document.images,i=>i.decode())));
  const imgs=page.locator('.bar img'),crops=[];
  for(let i=0;i<3;i++){
   const crop=await imgs.nth(i).screenshot();
   const meta=await sharp(crop).metadata();
   if(meta.width!==44||meta.height!==44)throw Error('Unexpected Retina crop');
   crops.push('data:image/png;base64,'+crop.toString('base64'));
  }
  const finished=html.replace(/<canvas width="132" height="132"><\/canvas>/g,()=>`<div class="zoom"><img alt="2× 截图放大" src="${crops.shift()}"></div>`).replace('</style>','.zoom{background:#19191c;margin-top:2px;height:110px;display:grid;place-items:center}.zoom img{width:88px;height:88px;image-rendering:pixelated}</style>');
  await fs.writeFile(htmlPath,finished);
  await page.goto(pathToFileURL(htmlPath).href);
  await page.evaluate(()=>Promise.all(Array.from(document.images,i=>i.decode())));
  await page.locator('main').screenshot({path:path.join(dir,'retina-proof.png')});
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
