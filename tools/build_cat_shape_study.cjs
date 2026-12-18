const sharp = require('sharp');
const fs = require('node:fs/promises');
const path = require('node:path');
const trio=process.argv.includes('--trio')?require('./cat_shape_trio.cjs'):null;
const gingerEdition=process.argv.includes('--ginger');
const inkEdition=gingerEdition||process.argv.includes('--ink')?require('./cat_shape_ink.cjs')(gingerEdition):null;
const out = path.join(__dirname,'../assets/notch/cat-captains/drafts',trio?'shape-trio-v4':gingerEdition?'shape-ginger-v3':inkEdition?'shape-ink-v2':'shape-study-v1');
const ginger='#EAA05C', dark='#A65F38', milk='#FFF2D9', ink='#33253E', pink='#F2B097', sage='#658E84', plum='#5A425E';
const p=(d,c)=>`<path d="${d}" fill="${c}"/>`;
const l=(d,w,c=ink)=>`<path d="${d}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
const e=(x,y,rx,ry,c)=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}"/>`;
const g=(t,x)=>`<g transform="${t}">${x}</g>`;
const face='M-24 -3 Q-27 -12 -24 -25 Q-23 -28 -20 -25 L-10 -18 Q0 -22 10 -18 L21 -26 Q24 -28 24 -23 L23 -5 Q30 11 18 17 Q1 29 -18 19 Q-32 15 -24 -3Z';
function head(expr){
 const eyes=expr==='sleep'?l('M-18 3q4 4 8 0 M8 3q4 4 8 0',2.8):
  e(-12,1,2.8,4.1,ink)+e(12,1,2.8,4.1,ink);
 return p(face,ginger)+'<g clip-path="url(#face)">'+
 p('M-33 9Q-10 12 -5 1L1 -13Q1 -8 4 -10L5 0Q6 10 28 8V35H-33Z',milk)+
 p('M-23 -23l4 12 5-5z M21 -23l-7 8 6 3z',pink)+
 p('M2 10q4-1 6 1l-1 3q-4 0-6-2Z',ginger)+'</g>'+eyes+
 p('M-2.8 8Q0 7 2.8 8Q3 10 0 11.5Q-3 10 -2.8 8Z',dark);
}
// Long and low: rear paws, ribcage, and front paws share a single resting baseline.
const longCat=l('M47 79C28 71 17 81 9 75',7,dark)+
 p('M72 91Q49 94 26 91Q20 92 17 88Q15 84 22 83L43 81Q47 69 66 69Q79 67 98 74L114 83L122 89Q102 94 72 91Z',ginger)+
 p('M49 87Q67 77 88 83L110 86Q117 89 133 87Q146 86 147 90Q148 94 139 95L84 94Q63 95 49 91Z',milk)+
 p('M44 76q6-6 13-6l-3 8q-4 2-4-4l-4 5Z',dark)+
 g('translate(112 78) rotate(9) scale(.68 .61)',head('sleep'))+
 p('M109 91Q122 87 136 90Q140 94 135 96L110 96Q105 95 109 91Z',milk);
// The crescent of negative space separates the curled spine from the tucked muzzle.
const coil=p('M29 79C26 52 43 29 69 25C98 19 124 37 132 61C141 88 129 113 103 122C78 132 49 122 36 103Q31 93 29 79ZM62 78C62 89 73 94 83 92Q98 89 100 75Q99 64 86 62Q68 60 62 78Z',ginger)+
 p('M47 38q5-5 11-7l5 11q0 5-5 2Z M62 30l8-3 3 12q-1 5-4 2Z',dark)+
 p('M111 47Q131 57 132 76Q134 91 121 100Q113 103 109 98Q105 94 111 89Q125 75 112 60Q108 55 111 47Z','#F5B675')+
 g('translate(66 82) rotate(32) scale(.83)',head('sleep'))+
 l('M123 95C111 118 77 125 63 108Q59 101 67 96',15,ginger)+
 l('M68 111Q58 102 67 96',14,milk);
// A physical hiding place: ears peek over the case and paws hook over the screen sill.
const tv=l('M104 47l12-16',3.6,ink)+e(117,30,3,3,ink)+
 p('M29 49L30 30Q31 26 35 29L55 44ZM70 43L90 27Q94 25 94 29L92 48Z',ginger)+
 l('M44 111l-3 7 M112 111l3 7',6,plum)+
 p('M29 43Q73 39 122 43Q133 43 134 56L133 99Q133 111 121 112Q75 115 31 112Q22 111 22 101L21 56Q21 46 29 43Z',sage)+
 p('M35 51Q64 47 98 51Q104 52 104 61L103 92Q103 101 94 102Q63 105 34 101Q29 100 29 93L29 61Q29 53 35 51Z','#304B50')+
 '<g clip-path="url(#screen)">'+g('translate(66 92) rotate(-8) scale(1.04)',head('awake'))+'</g>'+
 e(113,61,4,4,milk)+e(122,61,3,3,pink)+l('M113 81h10m-10 6h10m-10 6h10',2.5,'#345B54')+
 e(44,101,6,4.5,milk)+e(88,101,6,4.5,milk);
// The cat is the controller: forelegs form the two grips; the blaze is part of the shell.
const padBody='M24 73Q26 55 37 48L39 28Q40 24 44 27L61 40Q78 36 94 40L111 27Q115 24 116 29L117 46Q130 52 134 69L144 102Q148 119 135 122Q126 124 116 111L101 95Q79 100 59 95L44 111Q31 127 21 119Q15 115 17 105Z';
const pad=p(padBody,ginger)+'<g clip-path="url(#pad)">'+
 p('M-2 110Q17 95 36 98Q49 98 51 106L43 128H0ZM111 105Q124 91 151 105V128H122Z',milk)+
 p('M60 88Q68 81 72 60L78 45L82 51L87 46L85 66Q86 79 100 84L102 98H57Z',milk)+
 p('M41 31l1 13 12-4z M112 31l-12 10 12 4z',pink)+'</g>'+
 l('M37 68h15m-7.5-7.5v15',5.5,plum)+e(113,64,4.4,4.4,sage)+e(123,72,4.4,4.4,plum)+
 l('M65 65l4 3-4 3 M90 65l-4 3 4 3',2.9)+p('M74 74Q78 72 81 74L78 78Z',dark)+
 p('M80 78q5-2 7 2l-5 1z',ginger);
const designs=[['stretch','一长条','慵懒',longCat],['coil','小猫卷','慢热',coil],['tv','猫咪频道','好奇',tv],['gamepad','肉垫手柄','贪玩',pad]];
async function main(){
 await fs.mkdir(out,{recursive:true});
 const panels=[];
 for(const [i,[id,label,trait,art]] of designs.entries()){
  const drawing=trio?`<defs>${trio.defs}</defs>${trio.art[i]}`:inkEdition?`<defs>${inkEdition.defs}</defs><g filter="url(#keyline)">${inkEdition.art[i]}</g>`:
   `<defs><clipPath id="face"><path d="${face}"/></clipPath><clipPath id="pad"><path d="${padBody}"/></clipPath><clipPath id="screen"><rect x="30" y="52" width="73" height="49" rx="7"/></clipPath></defs>${art}`;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="512" height="512">${drawing}</svg>`;
  await fs.writeFile(path.join(out,id+'.svg'),svg);
  const png=await sharp(Buffer.from(svg)).png().toBuffer();
  await fs.writeFile(path.join(out,id+'.png'),png);
  const mini=await sharp(png).resize(22,22).png().toBuffer();
  await fs.writeFile(path.join(out,id+'-22.png'),mini);
  const tx=(x,y,size,value,color)=>`<text x="${x}" y="${y}" font-family="PingFang SC, sans-serif" font-size="${size}" fill="${color}">${value}</text>`;
  const card=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="230" height="195"><rect width="230" height="195" fill="${trio?'#F2F1EE':['#F3E8DB','#FAEED9','#E3EFE9','#E9E5F2'][i]}"/>${tx(14,24,12,'0'+(i+1)+'  /  '+trait,'#615760')}${tx(14,179,18,label,ink)}<rect x="184" y="153" width="32" height="32" rx="6" fill="#232127"/></svg>`);
  panels.push({left:i%2*230,top:Math.floor(i/2)*195,input:await sharp(card).composite([{input:await sharp(png).resize(176,176).png().toBuffer(),left:27,top:4},{input:mini,left:189,top:158}]).png().toBuffer()});
 }
 await sharp({create:{width:460,height:390,channels:3,background:'#fff'}}).composite(panels).png().toFile(path.join(out,'study.png'));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
