const fs=require('node:fs/promises');
const path=require('node:path');
const sharp=require('sharp');
const out=path.resolve(__dirname,'../assets/notch/gummy-captains/drafts/material-v1');
const curve=(d,c,w,a=1)=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-opacity="${a}" stroke-linecap="round" stroke-linejoin="round"/>`;
const oval=(x,y,rx,ry,c,a=1)=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}" opacity="${a}"/>`;
const glow=(id,x,y,stops)=>`<radialGradient id="${id}" cx="${x}%" cy="${y}%" r="73%">${stops.map(([pos,color,alpha])=>`<stop offset="${pos}%" stop-color="${color}" stop-opacity="${alpha}"/>`).join('')}</radialGradient>`;
const bear='M30 23C23 11 30 4 39 5C46 5 49 9 51 14Q63 11 76 15C82 2 97 5 101 14Q104 22 96 30Q102 39 96 50Q94 55 89 58C106 57 114 69 109 77Q105 85 96 83Q99 91 98 96C109 101 108 113 101 118Q89 126 76 117Q67 120 55 118C43 126 27 122 25 112Q22 103 32 96Q31 91 33 83C19 86 15 74 22 65Q27 59 39 58Q25 51 26 39Q26 30 30 23Z';
const bean='M10 69C7 50 17 30 37 28C49 26 57 32 64 41C71 50 78 49 89 43C105 35 118 42 121 55C128 82 99 102 73 104C43 107 15 96 10 69Z';
const types=[
 {id:'raspberry-bear',label:'覆盆子熊',sub:'RASPBERRY',shape:bear,bright:'#FFD5AC',light:'#FF7E83',mid:'#F9305D',deep:'#A51253',edge:'#FFB7B3',ink:'#5D1439',
  body:()=>oval(64,85,24,28,'url(#lobe)',.77)+oval(37,110,13,10,'url(#lobe)',.85)+oval(90,110,13,10,'url(#lobe)',.85)+oval(63,49,16,10,'url(#lobe)',.87)+
   curve('M30 70q2-5 8-6M96 67q7 2 7 7','#FFB8A2',3,.72)+curve('M32 113q3 5 10 4M87 117q7 1 12-4','#FFA789',2.7,.9),
  face:()=>oval(49,40,3.1,4.4,'#69183C')+oval(77,40,3.1,4.4,'#69183C')+oval(63,48,3.5,2.5,'#941B48'),
  gloss:()=>curve('M32 17q-1-7 6-8 M40 28q5-7 15-8','#FFF3D9',4.6,.97)+curve('M83 13q4-5 9-3','#FFE7CD',2.6,.88)+curve('M47 71q4-5 9-6','#FFE4C8',3,.81)},
 {id:'grape-bean',label:'青提弯豆',sub:'GREEN GRAPE',shape:bean,bright:'#F5FFD5',light:'#C1F774',mid:'#68D879',deep:'#1D9979',edge:'#C8FFD6',ink:'#144D41',
  body:()=>curve('M26 82C43 102 83 103 106 79','#D4FFA1',4.2,.57)+curve('M72 53q8 4 20-4','#FAFFD0',2.8,.8),
  face:()=>oval(36,60,3.5,5.1,'#174D40')+oval(54,63,3.3,5,'#174D40')+curve('M40 72q4 4 8 0','#266D4E',2.7),
  gloss:()=>curve('M19 54q4-16 18-20','#FFFFE7',5.4,.97)+curve('M43 34l3 1','#F6FFD2',2.9,.92)+curve('M94 46q9-5 15 0','#F4FFE3',3.4,.92)}
];
function portrait(t){
 const defs=glow('syrup',37,30,[[0,t.bright,.91],[25,t.light,.96],[62,t.mid,.91],[84,t.deep,.92],[100,t.mid,.8]])+
  glow('lobe',34,24,[[0,t.light,.9],[47,t.mid,.78],[82,t.deep,.8],[100,t.edge,.83]])+
  `<clipPath id="sil"><path d="${t.shape}"/></clipPath>`;
 const art=`<path d="${t.shape}" fill="url(#syrup)"/><g clip-path="url(#sil)"><path d="${t.shape}" fill="none" stroke="${t.edge}" stroke-width="3.7" stroke-opacity=".66"/>${t.body()}${t.gloss()}${t.face()}</g>`;
 return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 128 128"><defs>${defs}</defs><g transform="${t.id==='grape-bean'?'rotate(-15 64 68)':'rotate(-4 64 64)'}">${art}</g></svg>`;
}
async function main(){
 await fs.mkdir(out,{recursive:true});
 const labels=[],layers=[];
 for(const [i,t] of types.entries()){
  const svg=portrait(t);await fs.writeFile(path.join(out,t.id+'.svg'),svg);
  const render=size=>sharp(Buffer.from(svg.replaceAll('="512"',`="${size}"`))).png().toBuffer();
  const large=await render(512),retina=await render(44);
  await fs.writeFile(path.join(out,t.id+'.png'),large);await fs.writeFile(path.join(out,t.id+'@2x.png'),retina);
  const x=125+210*i;
  labels.push(`<text x="${x}" y="218" text-anchor="middle" fill="#F8F5EB" font-family="PingFang SC,sans-serif" font-size="19" font-weight="600">${t.label}</text><text x="${x}" y="235" text-anchor="middle" fill="#BBB6BB" font-family="Helvetica Neue,sans-serif" font-size="9" letter-spacing="2">${t.sub}</text>`);
  for(const [s,y,b] of [[146,50,await render(292)],[22,258,retina],[22,294,retina]]){
   layers.push({input:b,left:2*x-s,top:y*2});
  }
 }
 const board=`<svg xmlns="http://www.w3.org/2000/svg" width="920" height="656" viewBox="0 0 460 328"><rect width="460" height="328" fill="#222226"/><text x="20" y="30" font-family="Helvetica Neue,sans-serif" font-weight="600" font-size="13" letter-spacing="2.5" fill="#EEE9E4">GUMMY CLUB</text><text x="440" y="30" text-anchor="end" font-family="PingFang SC,sans-serif" font-size="11" fill="#BDB7BD">材质试样  /  01</text>${labels.join('')}<rect y="251" width="460" height="36" fill="#101113"/><rect y="287" width="460" height="41" fill="#F3F0EB"/><g font-family="Helvetica Neue,sans-serif" font-size="10"><text x="16" y="273" fill="#BBB">22 pt</text><text x="16" y="309" fill="#615F62">22 pt</text></g></svg>`;
 await sharp(Buffer.from(board)).composite(layers).png().toFile(path.join(out,'study@2x.png'));
}
main().catch(e=>{console.error(e);process.exitCode=1});
