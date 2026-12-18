// Furfur · one material test for Toda 01, using the geometric cast's 124-unit artboard.
// Build the coat once. The face is an independent, unchanged vector group.
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const drafts = path.resolve(__dirname,'../assets/notch/gummy-captains/drafts');
const out = path.join(drafts,'furfur-01-bear');
const sheenStudy = process.argv.includes('--sheen');
const { longPile, reflections, surface, coat } = require('./furfur_material.cjs');
const read = size => fs.readFile(path.join(drafts,'cast-09-geometry','01-bear'+size+'.svg'),'utf8');

async function build(){
 const src=await read(''), mini=await read('-small');
 const d=src.match(/id="shape" d="([^"]+)"/)[1];
 const face=s=>s.slice(s.indexOf('<g id="face"'),s.indexOf('</svg>'));
 const body=src.slice(0,src.indexOf('<g id="face"')).replace('</defs>','<clipPath id="inside"><use xlink:href="#shape"/></clipPath></defs>');
 const wrap=(content,size)=>'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="'+size+'" height="'+size+'" viewBox="0 0 124 124">'+content+'</svg>';
 const studies=sheenStudy ? [['fluff-sheen',longPile]] : [['matte',0],['furfur',3.75],['fluff',longPile]];
 for(const [name,len] of studies){
  const folder=path.join(out,name);await fs.mkdir(folder,{recursive:true});
  const makeLayer=async small=>{
   const reflection=sheenStudy ? reflections() : null;
   const nap=surface(!len,len,reflection);
   const textile=body+nap+(len?coat(d,len,small,reflection):'')+'</svg>';
   const size=small?264:768;
   const render=sharp(Buffer.from(textile),{density:144}).resize(size);
   if(reflection) {
    // Source-atop preserves the original pile's transparent silhouette.
    render.composite([{input:Buffer.from(wrap(reflection.draw(),size)),blend:'atop'}]);
   }
   const layer=await render.png().toBuffer();
   const img='<image width="124" height="124" xlink:href="data:image/png;base64,'+layer.toString('base64')+'"/>';
   return wrap('<g id="body">'+img+'</g>'+face(small?mini:src),512);
  };
  const source=await makeLayer(false), small=await makeLayer(true);
  await fs.writeFile(path.join(folder,'01-bear.svg'),source);
  await fs.writeFile(path.join(folder,'01-bear-small.svg'),small);
  for(const [suffix,size] of [['',512],['@2x',44],['@1x',22]]){
   const svg=size===512?source:small;
   const file=path.join(folder,'01-bear'+suffix+'.png');
   await sharp(Buffer.from(svg)).resize(size,size).png().toFile(file);
   const {data,info}=await sharp(file).extractChannel('alpha').raw().toBuffer({resolveWithObject:true});
   assert.equal(info.width,size);assert.equal(info.height,size);
   assert([0,size-1,size*(size-1),size*size-1].every(i=>data[i]===0));
   const maxEdge=Math.max(...data.filter((_,i)=>i<size||i>=size*(size-1)||i%size===0||i%size===size-1));
   assert(maxEdge<32,name+' clipped at '+size+'px');
   console.log(name,size,'edge alpha',maxEdge);
  }
 }
}

async function review() {
 const names=sheenStudy ? [['fluff','B　原版稍长绒'],['fluff-sheen','B　加强反光']] :
  [['../cast-09-geometry','原版光滑'],['matte','细磨砂'],['furfur','A　短绒'],['fluff','B　稍长绒']];
 const title=sheenStudy ? '稍长绒 · 反光对照' : '短绒试样';
 const boardDir=sheenStudy ? path.join(out,'fluff-sheen') : out;
 const half=sheenStudy ? 290 : 182;
 const dy=half-182;
 const layers=[],labels=[];
 for(const [i,[folder,name]] of names.entries()){
  const base=path.join(out,folder,'01-bear'),x=30+(i+.5)*808/names.length;
  const hero=await sharp(base+'.png').resize(half*2).png().toBuffer();
  const hover=await sharp(base+'.png').resize(132).png().toBuffer();
  const icon=await fs.readFile(base+'@2x.png');
  layers.push({input:hero,left:x*2-half,top:139});
  labels.push('<text x="'+x+'" y="'+(274+dy)+'" text-anchor="middle" font-size="14" font-weight="550">'+name+'</text>');
  for(const y of [338,418]){
   layers.push({input:icon,left:2*(x-35)-22,top:2*(y+dy)-22});
   layers.push({input:hover,left:2*(x+23)-66,top:2*(y+dy)-66});
  }
 }
 for(const dark of [true,false]){
  const paper=dark?'#1d1a22':'#f8f5f2',ink=dark?'#fff8f6':'#302734',muted=dark?'#c7bdc7':'#706572';
  const board=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1736" height="${944+2*dy}" viewBox="0 0 868 ${472+dy}">
  <rect width="868" height="${472+dy}" fill="${paper}"/>
  <g font-family="PingFang SC, Helvetica Neue, sans-serif" fill="${ink}">
   <text x="32" y="44" font-size="24" font-weight="650">Furfur</text>
   <text x="119" y="43" font-size="13" fill="${muted}">覆盆子小熊　/　${title}</text>
   <text x="832" y="43" font-size="12" fill="${muted}" text-anchor="end">刘海 22 px　·　悬停 66 px</text>
   <path d="M32 62 H836" stroke="${ink}" opacity=".16"/>
   ${labels.join('')}
  </g>
  <g transform="translate(0 ${dy})">
  <rect x="22" y="298" width="824" height="160" rx="16" fill="#f2f0ef"/>
  <path d="M22 314 Q22 298 38 298 H830 Q846 298 846 314 V378 H22Z" fill="#08080b"/>
  </g>
  </svg>`);
  await sharp(board).composite(layers).png().toFile(path.join(boardDir,dark?'compare.png':'light.png'));
 }
}
build().then(review).catch(e=>{console.error(e);process.exitCode=1});
