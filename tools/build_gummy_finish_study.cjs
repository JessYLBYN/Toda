const fs=require('node:fs/promises'), path=require('node:path'), sharp=require('sharp');
const {svg,peach,silhouette}=require('./build_gummy_halo_study.cjs');
const out=path.resolve(__dirname,'../assets/notch/gummy-captains/drafts/surface-v3');
let seed=30109;
const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const n=x=>Number(x.toFixed(2));
function powder(count){
 const cloud=[];
 for(let i=0;i<count;i++){
  const x=n(8+rand()*112),y=n(17+rand()*82),r=n(.12+rand()*.24);
  cloud.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${i%3?'#FFF1EA':'#88496A'}" opacity="${n(.13+rand()*.28)}"/>`);
 }
 return cloud.join('');
}
const veil='<radialGradient id="veil" cx=".24" cy=".19" r=".92"><stop stop-color="#FFF1E9" stop-opacity=".72"/><stop offset=".55" stop-color="#FBD7E2" stop-opacity=".39"/><stop offset="1" stop-color="#D89EC0" stop-opacity=".18"/></radialGradient>';
const frost={halo:'.13',defs:veil,surface:`<g clip-path="url(#inside)"><path d="${silhouette}" fill="url(#veil)"/>${powder(6200)}</g>`};
function chip(x,y,r,a){
 const k=.55+rand()*.4;
 return `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(rand()*175)}) scale(${n(r)} ${n(r*k)})" opacity="${n(a)}"><path d="M-1 -.62L.44 -1L1 .19L.48 .91L-.73 .76Z" fill="#F8CFDF"/><path d="M-1 -.62L.44 -1L.16 .06L-.73 .76Z" fill="#FFF6E8"/><path d="M.16 .06L1 .19L.48 .91L-.73 .76Z" fill="#BC789F"/></g>`;
}
// Sample the actual mould perimeter so the grains sit on the rim, not in the halo.
const coords=silhouette.match(/-?\d+(?:\.\d+)?/g).map(Number);
function rimGrains(){
 let [x,y]=coords, pieces='';
 for(let i=2;i<coords.length;i+=6){
  const [a,b,c,d,e,f]=coords.slice(i,i+6),count=Math.ceil((Math.hypot(a-x,b-y)+Math.hypot(c-a,d-b)+Math.hypot(e-c,f-d))*.65);
  for(let j=0;j<count;j++){
   const t=(j+rand())/count,s=1-t;
   pieces+=chip(s**3*x+3*s*s*t*a+3*s*t*t*c+t**3*e,s**3*y+3*s*s*t*b+3*s*t*t*d+t**3*f,.38+rand()**2*1.2,.54+rand()*.42);
  }
  x=e;y=f;
 }
 return pieces;
}
const crystals=Array.from({length:2100},()=>chip(8+rand()*112,17+rand()*82,.24+rand()**2*1.15,.32+rand()*.60)).join('');
const sour={halo:'.19',defs:'',surface:`<g clip-path="url(#inside)">${powder(2600)}${crystals}</g>${rimGrains()}`};
async function main(){
 await fs.mkdir(out,{recursive:true});
 const layers=[],labels=[];
 for(const [i,[id,name,material]] of [['clear','晶透（原版）',null],['frost','磨砂',frost],['sour','酸砂',sour]].entries()){
  const png=size=>sharp(Buffer.from(svg(peach,size,material))).png().toBuffer();
  const big=await png(512),mini=await png(44),x=87+164*i;
  await fs.writeFile(path.join(out,id+'.png'),big);
  await fs.writeFile(path.join(out,id+'@2x.png'),mini);
  layers.push({input:await png(316),left:2*x-158,top:2});
  for(const y of [171,210])layers.push({input:mini,left:2*x-22,top:2*y});
  labels.push(`<text x="${x}" y="156" text-anchor="middle" font-family="PingFang SC,sans-serif" font-size="15" fill="#F4EDF1">${name}</text>`);
 }
 const panel=`<svg xmlns="http://www.w3.org/2000/svg" width="1004" height="482" viewBox="0 0 502 241"><rect width="502" height="241" fill="#201E22"/>${labels.join('')}<rect y="166" width="502" height="36" fill="#121214"/><rect y="202" width="502" height="39" fill="#F2EFEC"/></svg>`;
 await sharp(Buffer.from(panel)).composite(layers).png().toFile(path.join(out,'study@2x.png'));
}
main().catch(e=>{console.error(e);process.exitCode=1});
