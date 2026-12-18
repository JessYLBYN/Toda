const sharp = require('sharp');
const fs = require('node:fs/promises');
const path = require('node:path');
const out = path.resolve(__dirname,'../assets/notch/cat-captains/drafts/mixed-cast-v1');
const ink='#2B2536', white='#FFF2D9', orange='#EAA05C', tux='#534D59', blue='#889BA9';
const p=(d,c)=>`<path d="${d}" fill="${c}"/>`;
const l=(d,w,c)=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const oval=(x,y,a,b,c)=>`<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${c}"/>`;
const g=(t,s)=>`<g transform="${t}">${s}</g>`;
const orangeFace='M-34 -5L-33 -32Q-34 -38 -29 -35L-11 -23Q1 -28 13 -23L30 -36Q34 -39 34 -33L32 -7Q38 1 39 7L44 10L34 15L38 19L27 21Q12 34 -3 33Q-20 32 -30 22L-41 20L-37 15L-44 12L-36 8Z';
const curious=
 l('M42 94C23 98 21 85 13 87Q9 89 13 94',9,orange)+
 p('M20 109Q23 89 36 74Q49 57 67 59Q82 63 82 81Q83 95 99 103Q104 106 100 111L69 111Q53 119 27 116Q18 117 20 109Z',orange)+
 p('M49 107Q56 94 73 87Q79 92 88 97L111 100Q117 102 114 108Q112 111 101 111L77 109Q57 117 49 113Z',white)+
 g('translate(76 62) rotate(13)',p(orangeFace,orange)+'<g clip-path="url(#cheeks)">'+
 p('M-48 11Q-11 17 -5 0L1 -18L4 -12L8 -14L7 0Q11 13 45 9V41H-48Z',white)+'</g>'+
 oval(-13,-2,5.3,7,ink)+oval(18,-5,7,9,ink)+oval(-11,-4,1.7,2,white)+oval(21,-8,2,2.5,white)+
 p('M0 8q4-2 8 0l-4 5Z',ink)+p('M6 13q5-1 8 3l-6 1Z',orange));
const backFace='M-21 -3L-22 -25Q-22 -29 -19 -26L-6 -16Q4 -19 11 -15L23 -24Q26 -27 25 -22L23 -2Q26 15 7 19Q-14 22 -23 11Z';
const aloof=
 l('M89 68C111 56 123 40 113 26Q107 18 101 23',8,tux)+
 p('M29 64Q39 54 57 58L78 60Q97 53 101 66Q106 79 95 88L106 102Q109 106 105 109L100 110L83 93L75 89Q58 91 52 86L39 108Q37 114 31 111L30 108L39 84Q29 78 29 64Z',tux)+
 p('M30 106l9 1q-3 9-10 5Z M98 103l7-2q8 7 0 9l-6-2Z',white)+
 p('M38 64q9 1 18 8l-5 13-6-4-2 4-5-12Z',white)+
 g('translate(43 52) rotate(-5)',p(backFace,tux)+
 p('M4 7q8-1 20-4Q23 16 8 19Q0 20 -8 17Q0 14 4 7Z',white)+
 p('M-17 0l14 3q-7 9-14 1ZM5 2q7-4 15-4q-2 9-10 10Z',white)+
 l('M-7 2v3M16-1v4',3.8,ink)+p('M2 10l5-1-2 4Z',ink));
const calm=
 p('M8 95C9 82 23 72 43 70Q55 66 71 68L73 47Q73 43 77 46L89 57Q96 55 103 56L114 45Q118 42 117 48L116 68Q127 82 120 95Q114 109 91 110L33 110Q5 110 8 95Z',blue)+
 p('M72 87Q86 84 92 77Q99 85 116 85Q114 103 95 106Q80 105 72 87Z',white)+
 l('M75 74q5 5 10 0M99 73q6 5 12-1',3.9,ink)+p('M91 82h6l-3 4Z',ink)+
 l('M20 92q6 13 30 8',3.5,ink);
const entries=[['01-curious','好奇','橘白长毛',curious],['07-aloof','傲娇','黑白短毛',aloof],['18-unbothered','淡定','蓝灰短毛',calm]];
async function main(){
 await fs.mkdir(out,{recursive:true});const tiles=[];
 for(const [i,[id,label,coat,art]] of entries.entries()){
  const src=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="512" height="512"><defs><clipPath id="cheeks"><path d="${orangeFace}"/></clipPath></defs>${art}</svg>`;
  await fs.writeFile(path.join(out,id+'.svg'),src);
  const big=await sharp(Buffer.from(src)).png().toBuffer();
  const small=await sharp(big).resize(22,22).png().toBuffer();
  await fs.writeFile(path.join(out,id+'.png'),big);
  await fs.writeFile(path.join(out,id+'-22.png'),small);
  const bg=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="220"><rect width="200" height="220" fill="#F3F1EB"/><g font-family="PingFang SC,sans-serif" text-anchor="middle"><text x="100" y="163" fill="#28272B" font-size="19">${label}</text><text x="100" y="182" fill="#675F5A" font-size="12">${coat}</text></g><rect x="81" y="188" width="38" height="29" rx="6" fill="#201F22"/></svg>`);
  tiles.push({left:200*i,top:0,input:await sharp(bg).composite([{input:await sharp(big).resize(144,144).png().toBuffer(),left:28,top:5},{input:small,left:89,top:191}]).png().toBuffer()});
 }
 await sharp({create:{width:600,height:220,channels:3,background:'#F3F1EB'}}).composite(tiles).png().toFile(path.join(out,'study.png'));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
