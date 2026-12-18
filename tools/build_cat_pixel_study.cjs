const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const out=path.join(__dirname,'../assets/notch/cat-captains/drafts/shape-pixel-v1');
const colors={o:[234,160,92],w:[255,242,217],k:[37,36,35]};
// Each row is hand placed, including the single-pixel pupils. Periods are air.
const sprites=[
 ['stretch','一长条','慵懒',0,6,[
  '............o....o',
  '............oo..oo',
  '...........ooooooo',
  '......ooooooooowooo',
  '.o..ooooooookkowkko',
  '.oooooooowwooowwwo',
  '...oooowwwwwwwowwwwoo',
  '.ooooooowwww....wwwww',
 ]],
 ['coil','小猫卷','慢热',2,2,[
  '......oooooo',
  '....oooooooooo',
  '...ooooooooooooo',
  '..ooooooooooooooo',
  '.oooooooo....oooo',
  '.ooo.o..o....ooooo',
  'ooooooo.oo....oooo',
  'oooooooooo....oooo',
  'oooookoowkoo..oooo',
  'oooooowwwwo..ooooo',
  'ooooooowww..oooooo',
  '.oooooo....oooooo',
  '.oooowwwoooooooo',
  '..oowwwwwwoooooo',
  '...ooowwwwwwwoo',
  '....ooooowwww',
  '......oooooo',
 ]],
 ['tv','猫咪频道','好奇',1,2,[
  '.....k.......k',
  '......k.....k',
  '.......k...k',
  '.oooooooooooooooooo',
  'oooooooooooooooooooo',
  'ookkkkkkkkkkkkkoowwo',
  'ookkokkkkkkkokkoowwo',
  'ookkoookkkoookkooooo',
  'ookkooooooooookoooko',
  'ookoooooowooookooooo',
  'ookoowkoowowkokoooko',
  'ookooowoowwwookooooo',
  'ookooowwwwwwwokooooo',
  'oooooooooooooooooooo',
  '.oooooooooooooooooo',
  '..kk............kk',
 ]],
 ['gamepad','肉垫手柄','贪玩',1,3,[
  '....o..........o',
  '....oo........oo',
  '...oooo......oooo',
  '...oooooooooooooo',
  '..oooooooooooooooo',
  '..oooooookoowkoooo',
  '.oookoooookwwkooooo',
  '.ookkkoooowwwooowoo',
  '.oookoooowwwwooowoo',
  'oooooooowwwwwwoooooo',
  'ooooooow......wooooo',
  'wooooo.........ooooo',
  'wwooo..........oooww',
  '.www............www',
 ]],
];
async function main(){
 await fs.mkdir(out,{recursive:true});
 const tiles=[];
 for(const [i,[id,name,trait,x,y,rows]] of sprites.entries()){
  const buf=Buffer.alloc(22*22*4);
  rows.forEach((row,j)=>[...row].forEach((c,k)=>{
   if(c==='.')return;
   if(!colors[c]||x+k>=22||y+j>=22)throw Error(id+' pixel out of range');
   buf.set([...colors[c],255],((y+j)*22+x+k)*4);
  }));
  const native=await sharp(buf,{raw:{width:22,height:22,channels:4}}).png().toBuffer();
  await fs.writeFile(path.join(out,id+'-22.png'),native);
  const scaled=n=>sharp(native).resize(22*n,22*n,{kernel:'nearest'}).png().toBuffer();
  await fs.writeFile(path.join(out,id+'.png'),await scaled(16));
  const bg=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="236" height="208"><rect width="236" height="208" fill="#efede8"/><text x="15" y="23" font-family="PingFang SC,sans-serif" font-size="12" fill="#595752">0${i+1} / ${trait}</text><text x="15" y="189" font-family="PingFang SC,sans-serif" font-size="17" fill="#252423">${name}</text><rect x="180" y="164" width="40" height="32" rx="5" fill="#181818"/></svg>`);
  tiles.push({left:i%2*236,top:Math.floor(i/2)*208,input:await sharp(bg).composite([{input:await scaled(7),left:41,top:18},{input:native,left:189,top:169}]).png().toBuffer()});
 }
 await sharp({create:{width:472,height:416,channels:3,background:'#efede8'}}).composite(tiles).png().toFile(path.join(out,'study.png'));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
