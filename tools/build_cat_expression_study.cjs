const sharp = require('sharp');
const fs = require('node:fs/promises');
const path = require('node:path');
const mist = process.argv.includes('--mist');
const rim = process.argv.includes('--rim');
const gaze = process.argv.includes('--gaze');
const acting = process.argv.includes('--acting');
const out = path.join(__dirname, '../assets/notch/cat-captains/drafts',acting?'expression-acting-v6':gaze?'expression-gaze-v5':rim?'expression-rim-v4':mist?'expression-mist-v3':'expression-v2');
const ink = '#211846', white = '#FFF3DE';
const fill = (d, color) => `<path d="${d}" fill="${color}"/>`;
const line = (d, w=6) => `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const oval = (x,y,rx,ry,c) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}"/>`;
const head = 'M14 53 Q11 38 16 17 Q17 13 22 16 L39 27 Q54 20 71 23 L84 25 Q95 15 106 12 Q111 11 112 17 Q115 34 111 49 Q119 57 118 70 L123 76 Q125 80 113 81 L117 87 Q117 90 107 90 Q94 108 72 110 Q43 115 23 99 Q17 95 13 90 L7 90 Q4 88 10 81 L4 78 Q2 76 9 70 Q9 61 14 53Z';
const blaze='Q10 68 23 70 Q45 74 50 59 Q55 51 58 40 L62 44 Q65 39 68 34 Q71 47 70 55 Q69 67 81 68 Q96 76 112 69 Q123 66 132 68';
const details =
 fill('M16 20 Q17 17 20 20 L31 31 Q22 34 17 42Z M91 29 Q99 20 107 17 Q109 26 106 37Z','#F8B89B')+
 fill('M41 24 L48 22 Q50 36 46 36 Q42 35 41 24Z M51 23 L57 21 Q57 31 54 32 Q52 33 51 23Z','#C5783D')+
 fill('M66 77 Q73 75 80 80 Q79 85 74 84 Q69 83 66 79Z','#E5A25D');
const base = `<defs><clipPath id="head"><path d="${head}"/></clipPath></defs>`+
 fill(head,'#E99B51')+'<g clip-path="url(#head)">'+fill('M-5 76 '+blaze+' V128 H-5Z',white)+details+'</g>';
function rimCoat(){
 // Feather only coverage. The colour field underneath extends beyond the silhouette.
 const extent='x="-32" y="-32" width="192" height="192"';
 return `<defs><filter id="soft-rim" filterUnits="userSpaceOnUse" ${extent}><feGaussianBlur stdDeviation="8.5"/></filter>
 <mask id="coverage" maskUnits="userSpaceOnUse" ${extent}><path d="${head}" fill="white" filter="url(#soft-rim)"/></mask>
 <radialGradient id="warm"><stop offset="52%" stop-color="#E99B51"/><stop offset="100%" stop-color="#F7BE84"/></radialGradient></defs>
 <g mask="url(#coverage)"><rect ${extent} fill="url(#warm)"/>`+
 fill('M-32 78 L-5 76 '+blaze+' L160 70 V160 H-32Z',white)+details+'</g>';
}
const nose = fill('M60 74 Q65 72 69 74 Q70 76 66 79 Q64 81 61 78 Q58 75 60 74Z','#995642');
function mistCoat(){
 const fog=(id,s)=>`<filter id="${id}" filterUnits="userSpaceOnUse" x="-28" y="-28" width="184" height="184" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${s}"/></filter>`;
 // The broad veil is the same bicolour coat, so white cheeks don't cast orange halos.
 const patches='<g clip-path="url(#head)" filter="url(#bloom)">'+
  oval(41,44,19,12,'#FFD396')+oval(95,55,17,13,'#F5B776')+
  oval(41,86,23,10,'#FFFDF7')+oval(83,103,27,8,'#EED9C5')+'</g>';
 return '<defs>'+fog('haze',4.8)+fog('down',2.1)+fog('bloom',5.2)+
  '<g id="coat">'+base+patches+'</g></defs>'+
  '<use href="#coat" xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="#coat" filter="url(#haze)" opacity=".82"/>'+
  '<use href="#coat" xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="#coat" filter="url(#down)" opacity=".93"/>';
}
function glance(id,d,x,y,rx,ry){
 return `<defs><clipPath id="${id}"><path d="${d}"/></clipPath></defs>`+fill(d,white)+
  `<g clip-path="url(#${id})">${oval(x,y,rx,ry,ink)}</g>`+line(d,3.1);
}
const curiousEyes=gaze?
 glance('near','M29 58C29 52 33 48 39 48C46 48 51 54 51 60C51 66 47 70 41 70C34 70 29 66 29 58Z',44,53,6.1,8)+
 glance('far','M73 55C73 46 79 42 87 42C96 42 100 48 100 55C100 63 95 69 87 69C79 69 73 64 73 55Z',92,48,7.2,9):
 oval(40,59,10,12,ink)+oval(40,59,5,7,white)+oval(43,57,3.8,5,ink)+
 oval(86,56,12,14,ink)+oval(86,56,6.4,8.5,white)+oval(90,54,4.4,5.5,ink);
const aloofEyes=gaze?
 glance('narrow','M28 58Q39 59 51 57Q49 66 39 66Q32 66 28 58Z',34,59,4.9,6.2)+
 glance('raised','M76 57Q86 49 99 50Q100 62 89 65Q80 67 76 57Z',81,54,5.8,8)+
 line('M28 58Q39 59 51 57 M76 57Q86 49 99 50',4):
 line('M29 55l19 4 M78 58l20-7',7)+oval(43,61,4.5,5.8,ink)+oval(90,59,4.7,5.6,ink);
const expressions = [
 ['01-curious','好奇',
  acting?
   glance('back-eye','M32 59Q33 50 42 51Q51 52 51 61Q49 70 40 68Q32 68 32 59Z',45,55,5.8,7)+
   glance('leading-eye','M68 54C68 43 75 34 87 34C101 34 107 43 106 55C105 68 97 73 86 73C76 72 68 66 68 54Z',93,44,10,12)+
   line('M62 87q5 3 11-2',4.5):curiousEyes+oval(65,87,4.6,5.5,ink)],
 ['07-aloof','傲娇',
  acting?line('M29 59q10 4 22 1',6)+
   glance('side-eye','M76 47Q86 50 103 46Q104 65 91 67Q79 68 76 47Z',81,54,6,10)+
   line('M76 47q12 3 27-1',5)+line('M58 90q5-6 10-5l6 1',5):aloofEyes+
  line('M58 88q7 1 13-5',4.8)],
 ['18-unbothered','淡定',
  line('M29 61q9 10 19 0 M78 61q10 10 20 0',6.4)+line('M58 85q6 6 13 0',4.8)]
];
async function main(){
 await fs.mkdir(out,{recursive:true});
 const tiles=[];
 for(const [i,[id,label,expression]] of expressions.entries()){
  const faceArt=(rim?rimCoat():mist?mistCoat():base)+expression+nose;
  const src=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${rim?'-17 -18 162 162':mist?'-8 -8 144 144':'0 0 128 128'}" width="512" height="512">${acting&&i===0?'<g transform="rotate(-10 64 67)">'+faceArt+'</g>':faceArt}</svg>`;
  await fs.writeFile(path.join(out,id+'.svg'),src);
  const png=await sharp(Buffer.from(src)).png().toBuffer();
  await fs.writeFile(path.join(out,id+'.png'),png);
  const mini=await sharp(png).resize(22,22).png().toBuffer();
  await fs.writeFile(path.join(out,id+'-22.png'),mini);
  const text=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="224"><rect width="180" height="224" fill="#EAE7F0"/><text x="90" y="174" text-anchor="middle" font-family="PingFang SC,sans-serif" font-size="17" fill="${ink}">${label}</text><rect x="70" y="185" width="40" height="30" rx="6" fill="#19191C"/></svg>`);
  tiles.push({left:i*180,top:0,input:await sharp(text).composite([{input:await sharp(png).resize(154,154).png().toBuffer(),left:13,top:4},{input:mini,left:79,top:189}]).png().toBuffer()});
 }
 await sharp({create:{width:540,height:224,channels:3,background:'#EAE7F0'}}).composite(tiles).png().toFile(path.join(out,'study.png'));
 if(acting){
  const cols=['好奇','傲娇','淡定'], overlays=[];
  let labels='';
  const txt=(x,y,s,size)=>`<text x="${x}" y="${y}" fill="#332b42" font-family="PingFang SC,sans-serif" font-size="${size}" text-anchor="middle">${s}</text>`;
  for(const [i,c] of cols.entries())labels+=txt(128+i*145,25,c,16);
  for(const [r,folder] of ['expression-v2','expression-acting-v6'].entries()){
   const y=31+r*151; labels+=txt(34,y+64,r?'新版':'原版',14);
   for(const [i,[id]] of expressions.entries()){
    const dir=path.resolve(out,'..',folder),x=128+i*145;
    labels+=`<rect x="${x-20}" y="${y+114}" width="40" height="30" rx="5" fill="#19191c"/>`;
    overlays.push({input:await sharp(path.join(dir,id+'.png')).resize(114,114).png().toBuffer(),left:x-57,top:y},{input:path.join(dir,id+'-22.png'),left:x-11,top:y+118});
   }
  }
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="496" height="335"><rect width="496" height="335" fill="#EAE7F0"/>${labels}</svg>`)).composite(overlays).png().toFile(path.join(out,'comparison.png'));
 }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
