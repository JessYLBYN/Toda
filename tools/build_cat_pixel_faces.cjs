const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const out=path.join(__dirname,'../assets/notch/cat-captains/drafts/expression-pixel-v1');
const side=22, colors={o:[234,160,92],w:[255,242,217],k:[40,31,54]};
// Transparent padding is implicit. All expressions share these exact coat pixels.
const base=[
 '', '..................oo','..oo.............ooo',
 '..oooo...oooooo.oowo','..owooooooooooooowwo','..owwooooooooooooooo',
 '..oooooooooowooooooo','..ooooooooowwooooooo','..ooooooooowwooooooo',
 '..oooooooowwwwoooooo','.ooooooooowwwwooooooo','.ooooooooowwwwooooooo',
 '.oooowwwwwwwwwwwwoooo','wwwwwwwwwwwwwwwwwwwwww',
 '.wwwwwwwwwkkowwwwwwww','..wwwwwwwwwwwoowwwww',
 '.wwwwwwwwwwwwwwwwwwww','...wwwwwwwwwwwwwwww',
 '....wwwwwwwwwwwwww','......wwwwwwwwww','........wwwwww',''
];
const faces=[
 ['01-curious','好奇',[[4,8,['.kk.','kwkk','kwkk','.kk.']],[13,7,['.kkk.','kwwkk','kwkkk','kwkkk','.kkk.']],[10,16,['kk','kk']]]],
 ['07-aloof','傲娇',[[4,9,['kk...','.kkkk','...kk']],[13,8,['....kk','..kkk.','kkkk..','.kk...']],[9,16,['...kk','kkk..']]]],
 ['18-unbothered','淡定',[[3,10,['kk..kk','.kkkk.']],[13,10,['kk..kk','.kkkk.']],[9,16,['k..k','.kk.']]]],
];
function draw(overlays){
 const buf=Buffer.alloc(side*side*4);
 function stamp(x,y,rows){
  rows.forEach((row,j)=>[...row].forEach((c,i)=>{
   if(c==='.')return;
   if(!colors[c]||x+i>=side||y+j>=side)throw new Error('Invalid sprite pixel');
   buf.set([...colors[c],255],4*((y+j)*side+x+i));
  }));
 }
 stamp(0,0,base);for(const glyph of overlays)stamp(...glyph);
 return sharp(buf,{raw:{width:side,height:side,channels:4}}).png().toBuffer();
}
async function main(){
 await fs.mkdir(out,{recursive:true});
 const panels=[];
 for(const [i,[id,label,glyphs]] of faces.entries()){
  const native=await draw(glyphs);
  const scale=n=>sharp(native).resize(side*n,side*n,{kernel:'nearest'}).png().toBuffer();
  await fs.writeFile(path.join(out,id+'-22.png'),native);
  await fs.writeFile(path.join(out,id+'.png'),await scale(16));
  const card=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="224"><rect width="180" height="224" fill="#EAE7F0"/><text x="90" y="174" text-anchor="middle" font-family="PingFang SC,sans-serif" font-size="17" fill="#281F36">${label}</text><rect x="70" y="185" width="40" height="30" rx="6" fill="#19191C"/></svg>`);
  panels.push({left:180*i,top:0,input:await sharp(card).composite([{input:await scale(7),left:13,top:5},{input:native,left:79,top:189}]).png().toBuffer()});
 }
 await sharp({create:{width:540,height:224,channels:3,background:'#EAE7F0'}}).composite(panels).png().toFile(path.join(out,'study.png'));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
