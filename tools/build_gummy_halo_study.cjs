const fs=require('node:fs/promises');
const path=require('node:path');
const sharp=require('sharp');
const out=path.resolve(__dirname,'../assets/notch/gummy-captains/drafts/halo-v2');
// A single mould keeps hue and rim light comparable across swatches.
const silhouette='M10 60C10 40 24 20 43 19C56 18 65 24 72 35C85 27 98 29 107 39C123 57 120 78 107 88C95 99 78 97 63 88C45 96 26 90 17 79C12 73 10 67 10 60Z';
const flavours=[
 ['lemon','柠檬黄','#FFE87D','#F2BD40','#FF9A54','#FFFFB1','#FFDF82'],
 ['melon','蜜瓜绿','#BEFFAC','#76E8A4','#65CCE2','#E5FFAB','#82FAB8'],
 ['peach','蜜桃粉','#FFA8BE','#FF629A','#C477F0','#FFD5A4','#FF93BB'],
 ['violet','葡萄紫','#E8BEFF','#B88BF7','#8385F0','#FFD1ED','#B6A1FF']
];
function svg(f,size,finish=null){
 const [, ,light,main,shade,warm,glow]=f;
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 128 128">
 <defs><path id="s" d="${silhouette}"/>
 <linearGradient id="c" x1=".08" y1=".68" x2=".97" y2=".35" gradientUnits="objectBoundingBox"><stop stop-color="${light}"/><stop offset=".37" stop-color="${main}"/><stop offset=".70" stop-color="${light}"/><stop offset="1" stop-color="${shade}"/></linearGradient>
 <radialGradient id="b" cx=".23" cy=".83" r=".66"><stop stop-color="${warm}" stop-opacity=".68"/><stop offset=".8" stop-color="${warm}" stop-opacity="0"/></radialGradient>
 <linearGradient id="r" x1="0" y1=".8" x2="1" y2=".35"><stop stop-color="${warm}"/><stop offset=".48" stop-color="${glow}"/><stop offset="1" stop-color="${shade}"/></linearGradient>
 <filter id="outer" filterUnits="userSpaceOnUse" x="-18" y="-18" width="166" height="166" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="5"/></filter>
 <filter id="inner" filterUnits="userSpaceOnUse" x="-18" y="-18" width="166" height="166" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="2.4"/></filter>
 <clipPath id="inside"><path d="${silhouette}"/></clipPath>${finish?.defs||''}</defs>
 <g transform="translate(4 6) scale(.94)" xmlns:xlink="http://www.w3.org/1999/xlink">
 <use xlink:href="#s" fill="none" stroke="url(#r)" stroke-width="9" opacity="${finish?.halo??'.51'}" filter="url(#outer)"/>
 <g clip-path="url(#inside)" opacity=".84"><use xlink:href="#s" fill="url(#c)" opacity=".91"/>
 <use xlink:href="#s" fill="url(#b)"/><use xlink:href="#s" fill="none" stroke="url(#r)" stroke-width="5" filter="url(#inner)" opacity=".75"/></g>
 ${finish?.surface||''}<g transform="translate(64 65) rotate(4)">
 <path d="M-19 -4Q-18 -7 -15 -5L-2 0Q-1 6 -8 8Q-15 10 -19 4Q-21 1 -19 -4ZM2 0L14 -7Q18 -9 19 -5Q22 2 17 6Q12 11 6 7Q2 5 2 0Z" fill="#FFF7FC"/>
 <ellipse cx="-9" cy="2" rx="4.9" ry="4.6" fill="#211B2B"/><ellipse cx="11" cy="1" rx="4.9" ry="4.6" fill="#211B2B"/>
 <path d="M-4 12Q0 16 4 11" fill="none" stroke="#211B2B" stroke-width="2.5" stroke-linecap="round"/></g></g></svg>`;
}
async function main(){
 await fs.mkdir(out,{recursive:true});
 const width=600, height=234, overlays=[], labels=[];
 for(const [i,f] of flavours.entries()){
  const [id,name]=f, x=75+150*i;
  const render=n=>sharp(Buffer.from(svg(f,n))).png().toBuffer();
  const mini=await render(44);
  await fs.writeFile(path.join(out,id+'.svg'),svg(f,512));
  await fs.writeFile(path.join(out,id+'.png'),await render(512));
  await fs.writeFile(path.join(out,id+'@2x.png'),mini);
  overlays.push({input:await render(268),left:x*2-134,top:12});
  for(const y of [161,200])overlays.push({input:mini,left:x*2-22,top:y*2});
  labels.push(`<text x="${x}" y="143" text-anchor="middle" font-family="PingFang SC,sans-serif" font-size="14" fill="#F0EBF0">${name}</text>`);
 }
 const board=`<svg xmlns="http://www.w3.org/2000/svg" width="${width*2}" height="${height*2}" viewBox="0 0 ${width} ${height}"><rect width="600" height="234" fill="#201E22"/>${labels.join('')}<rect y="154" width="600" height="39" fill="#121214"/><rect y="193" width="600" height="41" fill="#F2EFEC"/></svg>`;
 await sharp(Buffer.from(board)).composite(overlays).png().toFile(path.join(out,'study@2x.png'));
}
module.exports={svg,peach:flavours[2],silhouette};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
