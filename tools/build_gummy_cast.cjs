const fs=require('node:fs/promises'), path=require('node:path'), sharp=require('sharp');
const vivid=process.argv.includes('--vivid');
const expressions=process.argv.includes('--expressions');
const wet=expressions||process.argv.includes('--wet-wash');
const rounded=wet||process.argv.includes('--rounded');
const outlineStudy=rounded||process.argv.includes('--outline-study');
const washes=outlineStudy||process.argv.includes('--wash');
const out=path.resolve(__dirname,'../assets/notch/gummy-captains/drafts',expressions?'cast-07-expressions':wet?'cast-06-watercolor':rounded?'cast-05-rounded':outlineStudy?'outline-pair-v4':washes?'cast-03-wash':vivid?'cast-02-vivid':'cast-01');
const ink='#302136', ivory='#FFF8F4';
const P=(d,c,a=1)=>`<path d="${d}" fill="${c}" opacity="${a}" fill-rule="evenodd"/>`;
const L=(d,w,c=ink,a=1)=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="${a}"/>`;
const E=(x,y,rx,ry,c,a=1)=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}" opacity="${a}"/>`;
const G=(t,s)=>`<g transform="${t}">${s}</g>`;
const n=v=>+v.toFixed(2);
const oval=(x,y,a,b)=>`M${x-a} ${y}a${a} ${b} 0 1 0 ${2*a} 0a${a} ${b} 0 1 0 ${-2*a} 0Z`;
const gaze=(x,y,dx,dy=0,r=5)=>E(x,y,r+1,r+1.6,ivory)+E(x+dx,y+dy,r*.64,r*.78,ink);
const grin=L('M-4 7q4 5 9-1',2.5);
const faces={
 brave:P('M-15 -6l12 3q-1 9-8 7q-5-1-4-10ZM3 -3l12-4q1 9-6 11q-5 0-6-7Z',ivory)+E(-7,0,3,3.6,ink)+E(10,-.5,3,3.6,ink)+grin,
 rebel:L('M-13 -4l7 4-7 2',3)+gaze(9,-2,-1,0,4)+L('M-2 7q4 0 7-4',2.7),
 easy:L('M-13 -2q4 5 8 0 M4 -2q4 5 8 0',3.3)+grin,
 cheeky:gaze(-8,-2,2,-1,4)+L('M4 -3q4-3 8 0',3)+L('M-3 5q4 5 9-1',2.4),
 shy:L('M-12 -1q3 4 7 1 M4 0q4 3 7-2',2.7)+E(0,7,2,1.5,ink),
 steady:E(-8,-2,2.7,4,ink)+E(8,-2,2.7,4,ink)+L('M-4 7h8',2.5),
 serious:L('M-15 -4l10 2 M4 -2l10-2',3.5)+E(-8,0,2.7,3.6,ink)+E(7,0,2.7,3.6,ink)+L('M-3 8q3-2 7-1',2.5),
 loud:L('M-14 -1q4-7 9-1 M4 -1q4-7 9-1',3.5)+P('M-7 5h15q-1 9-7 10Q-5 15-7 5Z',ink),
 curious:gaze(-9,0,2,-2,4)+gaze(8,-3,2,-2,6)+E(1,9,2.8,3.2,ink),
 sleepy:L('M-13 -1q5 3 10 0 M4 -1q5 3 10 0',3)+E(1,8,2.8,3.1,ink),
 schemer:gaze(-9,-1,-2,1,4)+gaze(8,-2,-2,1,4)+L('M-1 8l6-2',2.8),
 wonder:gaze(-9,-1,-1,-2,5)+gaze(9,-1,-1,-2,5)+E(0,9,3.3,3.8,ink),
 tender:L('M-14 0q4-5 9 0 M4 0q4-5 9 0',3.1)+grin
};
const face=(x,y,key,s=1,rot=0)=>G(`translate(${x} ${y}) rotate(${rot}) scale(${s})`,faces[key]);
const starEye=(x,y,r)=>G(`translate(${x} ${y}) scale(${r})`,P('M0 -8Q1 -3 6 -1Q8 0 6 1Q2 3 0 8Q-2 3 -6 1Q-8 0 -6 -1Q-2 -3 0 -8Z',ink));
const expressionsById={
 '07-watermelon':L('M-16 -9l7 4-8 3 M16 -9l-7 4 8 3',3.8)+P('M-11 3Q0 6 12 2Q11 16 2 17Q-7 17-11 3Z',ink)+P('M-7 5Q0 7 8 5Q6 9 0 9Q-4 9-7 5Z',ivory),
 '08-rainbow':E(-10,-3,3.3,5,ink)+L('M4 -4q5 -6 12 -2',3.8)+P('M-3 5Q4 0 12 4Q16 9 8 12Q0 12-3 5Z',ink),
 '09-bean':L('M-17 -1q4 -4 10 -2',4)+L('M4 -13q5 -4 10 -1',2.9)+gaze(9,0,3,0,7)+L('M-1 10q3 1 5 -1',3),
 '10-peach':L('M-16 -2q5 2 11 1 M5 -1q5 0 10 -3',3.5)+E(0,9,4.4,6.7,ink),
 '12-bubbles':starEye(-9,-3,1.05)+starEye(10,-5,1.18)+L('M-4 8q4 6 9 0',3.2),
 '13-heart':L('M-16 -5q3 0 7 -4 M7 -8q4 4 8 4',2.8)+E(-9,-1,3,4.3,ink)+E(8,0,3,4.3,ink)+L('M-5 7q4 4 10 1',2.9)
};
const castFace=(id,x,y,key,s,rot=0)=>expressions?G(`translate(${x} ${y}) rotate(${rot}) scale(${s})`,expressionsById[id]):face(x,y,key,s,rot);
const bear='M29 24C21 11 33 4 41 8Q47 9 50 16Q62 13 75 16C81 4 96 7 99 16Q101 23 95 29Q102 43 90 55C108 55 113 70 105 75Q99 79 93 75Q96 86 94 93C106 100 104 113 93 116Q82 119 72 112Q61 115 51 112C39 120 27 116 25 108Q23 99 32 92Q30 82 34 74C19 82 13 68 23 59Q29 54 37 55Q23 42 29 24Z';
const ring=oval(60,61,48,43)+oval(60,57,22,18);
const worm='M9 82Q5 66 18 60Q23 57 29 59Q31 47 44 46Q50 45 56 49Q59 34 73 35Q80 35 84 39Q89 24 102 28Q118 31 115 48Q115 60 102 65Q95 68 88 65Q81 79 67 74Q60 90 45 85Q39 99 23 97Q13 96 9 82Z';
const cherries=oval(35,80,23,24)+oval(85,78,24,25);
const pyramid='M55 16Q60 9 66 18L109 87Q115 97 106 99L53 108Q49 109 44 106L12 93Q7 90 12 82Z';
const roll='M28 36C27 23 89 15 92 29L100 84C103 100 40 111 37 95Z';
const melon='M14 36Q12 30 18 32L104 67Q111 70 106 75Q82 107 52 98Q17 91 14 36Z';
const ribbon='M12 77C30 74 42 43 57 32Q73 20 87 31L108 48Q113 52 110 58C93 55 83 82 66 93Q51 104 37 96L12 85Q7 81 12 77Z';
const bean='M10 68C8 48 20 30 38 30C51 30 55 42 64 46C76 52 84 39 97 40C114 40 119 55 113 70C103 96 71 105 43 98Q13 92 10 68Z';
const peach='M12 66C12 47 30 35 48 39Q59 42 63 47Q69 38 83 38C103 38 114 51 110 68Q106 89 78 94Q61 100 45 94Q15 90 12 66Z';
const brick='M15 70Q15 65 20 65H43V39Q43 34 48 34H72Q77 34 77 39V65H100Q105 65 105 70V95Q105 100 100 100H20Q15 100 15 95Z';
const bubbles='M14 72C14 58 23 48 36 48C32 32 44 19 59 19C77 19 89 34 84 48C102 46 113 60 110 76C108 95 84 105 64 91C47 107 16 98 14 77Z';
const heart='M60 106C53 108 13 80 10 51C7 28 24 18 40 21Q54 23 61 35C79 6 112 19 112 45Q114 70 74 99Q65 107 60 106Z';
let seed=109; const rand=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
function grain(coarse){
 let grains='';
 for(let i=0;i<(coarse?2400:4200);i++){
  const x=n(rand()*120),y=n(rand()*120),r=n((coarse?.25:.13)+rand()**2*(coarse?1.05:.23));
  grains+=coarse?P(`M${x} ${y}l${r} ${-r*.8}l${r*.5} ${r}l${-r} ${r*.6}Z`,i%5?'#FFF9E5':'#935287',.48+rand()*.36):E(x,y,r,r,i%3?'#FFFCEB':'#518679',.27);
 }
 return grains;
}
const sand=grain(true),frost=grain(false);
const originalCast=[
 ['01-bear','小熊软糖','勇敢','覆盆子',bear,['#FFB9A1','#FF647B','#B83C80'],()=>E(62,49,11,8,'#FFD2BE',.46)+E(63,84,17,18,'#FFAE9E',.25)+face(63,40,'brave',.88)],
 ['02-ring','酸砂圆圈','不服','酸柠檬',ring,['#FFF6A1','#DBF359','#7ACC55'],()=>sand+face(63,87,'rebel',.88,-5)],
 ['03-worm','毛毛虫磨砂软糖','悠闲','蜜瓜',worm,['#FEF5AE','#A3E5AF','#72BFC8'],()=>L('M29 62q11 4 12 17M56 51q10 4 12 15',3,'#6CA99E',.34)+frost+face(97,46,'easy',.74,-12)],
 ['04-cherries','樱桃型软糖','默契','红樱桃',cherries,['#FFC9AC','#FF617C','#A73C7D'],()=>face(36,79,'cheeky',.79,10)+face(84,78,'shy',.82,-8),
  L('M34 61Q39 35 62 17Q73 15 76 12M63 18Q79 32 84 57',4.8,'#8BC8A2')+P('M65 17Q70 3 90 7Q85 19 65 17Z','#A6E3A5')],
 ['05-pyramid','圆角金字塔','沉稳','琥珀橙',pyramid,['#FFF0A4','#FFB85D','#E78462'],()=>P('M60 14L53 108L8 89Z','#FFEFBA',.37)+L('M60 22L53 98',1.6,'#FFF9D3',.69)+face(76,79,'steady',.82)],
 ['06-cylinder','圆柱形软糖','较真','蓝莓苏打',roll,['#BFEFFF','#7CBCFF','#8B79D9'],()=>G('rotate(-8 60 32)',E(60,32,31,10,'#DCE9FF',.76)+E(61,33,23,5,'#8EADEA',.48))+face(65,65,'serious',.96,-8)],
 ['07-watermelon','一牙西瓜','爽朗','西瓜',melon,['#FFC2A2','#FF8185','#F65E8F'],()=>L('M11 41Q17 91 54 98Q82 104 108 74',13,'#9BE3A6')+L('M15 43Q22 84 55 92Q80 99 106 71',3.4,'#F7F0B2')+E(43,56,1.7,3,ink,.68)+face(64,72,'loud',.78,13)],
 ['08-rainbow','彩虹糖带','外向','什锦莓果',ribbon,['#FFCAD5','#FF8C9E','#B585ED'],()=>['#FFA3AF','#FFD477','#A2E8AA','#80CFE6','#BC9BEF'].map((c,i)=>L(`M2 ${71+i*6}C30 ${94+i*6} 56 ${4+i*6} 84 ${28+i*6}Q101 ${44+i*6} 119 ${38+i*6}`,6.8,c,.95)).join('')+face(64,62,'loud',.85,-24)],
 ['09-bean','弯豆软糖','好奇','青提',bean,['#EAFFAB','#9AE577','#4CC6AC'],()=>face(47,61,'curious',1.03,8)],
 ['10-peach','扁圆蜜桃','慵懒','白桃',peach,['#FFE3BC','#FFA9AE','#DE8EBD'],()=>L('M61 46q8 9 3 18',2.8,'#E98EA2',.62)+face(58,75,'sleepy',1.02)],
 ['11-block','积木软糖','机灵','黑加仑',brick,['#F0C9FF','#C595FF','#8476E6'],()=>L('M44 67h31 M45 72v25M76 71v26',2,'#F8DFFF',.48)+face(62,63,'schemer',.92)],
 ['12-bubbles','三叠泡泡糖','爱幻想','海盐荔枝',bubbles,['#C1FFF6','#82DDE8','#B9A7F6'],()=>E(59,43,23,22,'#CBC1F8',.35)+E(42,72,25,24,'#AAFFF2',.32)+E(83,72,26,25,'#A9C5FF',.42)+face(62,69,'wonder',.99)],
 ['13-heart','心形软糖','体贴','草莓',heart,['#FFD3CD','#FF97B9','#DC71B7'],()=>face(62,60,'tender',1.14,-3)]
];
// Keep the earlier studies reproducible and reserve 04 for the paused cherry pair.
const cast=expressions
 ? [...originalCast.filter(([id])=>id!=='04-cherries'),['14-licorice','甘草卷','俏皮','甘草']]
 : originalCast;
const vividBody={
 '01-bear':['#FF9976','#FF2450','#A80F73'],
 '02-ring':['#FFF47D','#CEF018','#49B738'],
 '03-worm':['#FFF27E','#53E88C','#22ABC0'],
 '04-cherries':['#FF9A82','#FA2149','#A21465'],
 '05-pyramid':['#FFE677','#FF9A19','#EE6438'],
 '06-cylinder':['#9FE5FF','#329BFF','#7156E4'],
 '07-watermelon':['#FFA57E','#FF424E','#EF2778'],
 '08-rainbow':['#FFADC6','#FF527F','#A955EE'],
 '09-bean':['#DDFF76','#62DE37','#13B598'],
 '10-peach':['#FFD5A4','#FF748B','#E35AA7'],
 '11-block':['#E5A6FF','#A64AFF','#6448E9'],
 '12-bubbles':['#8EFFF2','#2ED2EE','#A07EFF'],
 '13-heart':['#FFB4BD','#FF559A','#CF368F']
};
const vividDetails={'#FFA3AF':'#FF5E7E','#FFD477':'#FFC331','#A2E8AA':'#5AE783','#80CFE6':'#31C4ED','#BC9BEF':'#AF65F8','#9BE3A6':'#5EDD79','#CBC1F8':'#B79AFF','#AAFFF2':'#78FFE6','#A9C5FF':'#759FFF'};
function svg(row,size){
 if(row[0]==='14-licorice')return require('./gummy_licorice.cjs')(size);
 if(washes)return washSvg(row,size);
 const [id,,,,d,palette,detail,stem='']=row;
 const [lo,mid,hi]=vivid?vividBody[id]:palette;
 const accents=vivid?detail().replace(/#[0-9A-F]{6}/g,c=>vividDetails[c]||c):detail();
 const dry=id.startsWith('02')||id.startsWith('03');
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 124 124"><defs>
 <clipPath id="inside"><path d="${d}" clip-rule="evenodd"/></clipPath>
 <linearGradient id="body" x1=".05" y1=".7" x2=".94" y2=".26"><stop stop-color="${lo}"/><stop offset=".39" stop-color="${mid}"/><stop offset=".73" stop-color="${mid}"/><stop offset="1" stop-color="${hi}"/></linearGradient>
 <radialGradient id="light" cx=".36" cy=".26" r=".61"><stop stop-color="${lo}" stop-opacity=".77"/><stop offset="1" stop-color="${lo}" stop-opacity="0"/></radialGradient>
 <filter id="mist" x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="2.9"/></filter></defs>
 ${stem}<path d="${d}" fill="none" stroke="${mid}" opacity="${dry?.16:.48}" stroke-width="4.6" filter="url(#mist)"/>
 ${P(d,'url(#body)',.88)}${P(d,'url(#light)',.77)}<g clip-path="url(#inside)"><path d="${d}" fill="none" stroke="${lo}" stroke-width="3" opacity=".55" filter="url(#mist)"/>${accents}</g></svg>`;
}
function washSvg([id,,,,d],size){
 if(rounded)d=({
  '05-pyramid':'M57 17C62 13 68 18 73 26C87 44 102 68 109 85C113 95 108 99 99 102C83 107 60 111 50 110C39 109 23 103 15 97C8 92 9 85 14 76C24 57 45 27 57 17Z',
  '06-cylinder':'M27 36C26 25 42 21 58 19C76 17 90 17 94 30C99 45 102 71 101 85C100 97 85 102 69 105C52 108 40 105 36 94C30 79 26 53 27 36Z',
  '07-watermelon':'M15 43C14 33 19 29 29 31C54 35 84 48 101 60C111 66 113 72 106 80C92 98 69 105 48 97C30 90 18 68 15 43Z',
  '08-rainbow':'M13 76C31 67 40 44 56 31C69 20 80 23 91 32C103 41 114 49 111 56C109 61 101 62 95 68C84 78 76 91 64 97C53 103 42 100 32 94C22 89 8 87 9 81C9 79 11 77 13 76Z',
  '11-block':'M15 78C16 70 22 65 32 65C40 65 43 63 42 56C40 40 43 32 57 31C71 29 79 34 80 44C81 51 77 58 80 62C84 67 92 63 99 66C108 69 111 77 109 87C107 98 100 102 88 103C69 105 45 105 28 102C17 100 12 90 15 78Z',
  '13-heart':'M60 106C50 105 13 80 10 53C7 32 20 18 38 20C50 21 56 31 61 31C67 31 71 22 82 20C100 15 114 28 113 45C112 68 91 91 73 102C68 105 64 107 60 106Z'
 })[id]||d;
 const pigments={
  '01-bear':['#FF9076','#FC416B','#BD368C'],
  '02-ring':['#FFF078','#9BE541','#65BF65'],
  '03-worm':['#E6F48C','#7DE4AA','#68C6CC'],
  '04-cherries':['#FF9C88','#EE3863','#85CA96'],
  '05-pyramid':['#FFE47B','#FF9A32'],
  '06-cylinder':['#9FE5FD','#509DFA','#936EDB'],
  '07-watermelon':outlineStudy?['#FFC177','#FF627E','#F560A0']:['#FFAC87','#FF5067','#80D994'],
  '08-rainbow':['#FFE374','#FA78A1','#85C9F3'],
  '09-bean':['#DDF584','#67D853','#40BDAA'],
  '10-peach':['#FFD095','#FF829C'],
  '11-block':['#DFB3FF','#A566ED','#8376E7'],
  '12-bubbles':['#A6F5DB','#6CCFE7','#BC99F2'],
  '13-heart':['#FFABAD','#FC5795'],
 };
 const [a,b,c=b]=pigments[id];
 const special=id==='04-cherries'||(id==='07-watermelon'&&!outlineStudy);
 const wetEdge=s=>`<g filter="url(#wetEdge)">${s}</g>`;
 let s=Number(id.slice(0,2))*23;
 const random=()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);
 const specks=(count,big)=>Array.from({length:count},()=>{
  const x=n(9+random()*106),y=n(18+random()*89),r=n((big?.48:.17)+random()*(big?1.1:.28));
  return big?P(`M${x} ${y}l${r} ${-r*.9}l${r*.55} ${r*1.3}l${-r} ${r*.45}Z`,a,.74):E(x,y,r,r,a,.29);
 }).join('');
 const marks={
  '01-bear':()=>(wet?'':E(63,84,16,16,a,.2))+face(63,40,'brave',.88),
  '02-ring':()=>specks(wet?275:490,true)+face(63,87,'rebel',.88,-5),
  '03-worm':()=>specks(wet?660:1100,false)+face(97,46,'easy',.74,-12),
  '04-cherries':()=>face(36,79,'cheeky',.79,10)+face(84,78,'shy',.82,-8),
  '05-pyramid':()=>(wet?wetEdge(L('M58 25Q49 56 26 83',12,a,.25)):P(rounded?'M61 14C58 42 62 86 52 112Q22 111 8 89Z':'M60 14L53 108L8 89Z',a,.37))+face(76,79,'steady',.82),
  '06-cylinder':()=>(wet?wetEdge(L('M32 36Q50 22 83 26',7,a,.65)):G('rotate(-8 60 32)',E(60,32,31,10,a,.58)))+face(65,65,'serious',.96,-8),
  '07-watermelon':()=>(outlineStudy?'':L('M11 41Q17 91 54 98Q82 104 108 74',13,c)+E(43,56,1.7,3,ink,.68))+castFace(id,64,72,'loud',expressions?1:.78,13),
  '08-rainbow':()=>(wet?wetEdge(L('M9 84C31 92 60 20 85 37',11,a,.48)):G('translate(0 -5)',L('M2 83C30 106 56 16 84 40Q101 56 119 50',12,a,.68)))+castFace(id,64,62,'loud',.85,-24),
  '09-bean':()=>castFace(id,47,61,'curious',1.03,8),
  '10-peach':()=>L('M61 46q8 9 3 17',2.2,b,.48)+castFace(id,58,75,'sleepy',1.02),
  '11-block':()=>(outlineStudy?'':L('M44 67h31 M45 72v25M76 71v26',1.8,a,.46))+face(62,63,'schemer',.92),
  '12-bubbles':()=>(wet?wetEdge(E(61,35,20,15,c,.40)+E(34,73,19,18,a,.40)):E(59,43,23,22,c,.46)+E(42,72,25,24,a,.34))+castFace(id,62,69,'wonder',.99),
  '13-heart':()=>castFace(id,62,60,'tender',1.14,-3)
 };
 const stem=id==='04-cherries'?L('M34 61Q39 35 62 17Q73 15 76 12M63 18Q79 32 84 57',4.8,c)+P('M65 17Q70 3 90 7Q85 19 65 17Z',c,.86):'';
 // Two broad irregular washes and their softer bleed use the same pigments, never white gloss.
 const v=Number(id.slice(0,2)), layer=P('M-40 6H164V37Q129 16 97 39T52 45Q27 40 -5 68L-40 74Z',a,.64)+
  P('M-25 118Q-3 75 38 78T92 67Q120 40 152 51V160H-25Z',special?b:c,.62);
 if(wet){
  // Modulate the pigment layer, not the silhouette or the facial ink.
  const end=special?b:c;
  const defs=`<filter id="wetEdge" filterUnits="userSpaceOnUse" x="-12" y="-12" width="148" height="148" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".054" numOctaves="2" seed="${v}" result="noise"/><feDisplacementMap in="SourceGraphic" in2="noise" scale="7" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation="3.1"/></filter>`;
  const bloom=(key,col)=>`<radialGradient id="${key}"><stop stop-color="${col}" stop-opacity=".74"/><stop offset=".55" stop-color="${col}" stop-opacity=".53"/><stop offset=".84" stop-color="${col}" stop-opacity=".14"/><stop offset=".94" stop-color="${col}" stop-opacity=".21"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></radialGradient>`;
  const sediment=`<filter id="settle" filterUnits="userSpaceOnUse" x="-4" y="-4" width="132" height="132" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".065 .10" numOctaves="3" seed="${v}" result="grain"/><feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.4 0 0 0 -.56" result="density"/><feComposite in="SourceGraphic" in2="density" operator="in"/></filter>`;
  const pools=wetEdge(G(`rotate(${-19+v%5*8} 62 62)`,E(40+v%3*4,41,42,31,'url(#light)')+E(77-v%4*3,80,45,29,'url(#deep)')))+
    `<g filter="url(#settle)">${E(45,49,72,65,'url(#light)')}${E(82,84,47,35,'url(#deep)')}</g>`+
    `<path d="${d}" fill="none" stroke="${end}" stroke-width="5" opacity=".30" filter="url(#wetEdge)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 124 124"><defs><clipPath id="in"><path d="${d}" clip-rule="evenodd"/></clipPath>${defs}${sediment}${bloom('light',a)}${bloom('deep',end)}
   <linearGradient id="pool" x1=".16" y1="0" x2=".77" y2=".98"><stop stop-color="${a}" stop-opacity=".88"/><stop offset=".49" stop-color="${b}" stop-opacity=".86"/><stop offset="1" stop-color="${end}" stop-opacity=".96"/></linearGradient>
   <filter id="aura" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="2.3"/></filter></defs>${stem}<path d="${d}" fill="none" stroke="${b}" stroke-width="3" opacity=".24" filter="url(#aura)"/>${P(d,'url(#pool)')}<g clip-path="url(#in)">${pools}${marks[id]()}</g></svg>`;
 }
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 124 124"><defs>
 <clipPath id="in"><path d="${d}" clip-rule="evenodd"/></clipPath>
 <linearGradient id="pool" x1="0" y1=".1" x2=".92" y2=".86"><stop stop-color="${a}" stop-opacity=".91"/><stop offset=".52" stop-color="${b}" stop-opacity=".83"/><stop offset="1" stop-color="${special?b:c}" stop-opacity=".94"/></linearGradient>
 <filter id="bleed" x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="2.8"/></filter>
 </defs>${stem}<path d="${d}" fill="none" stroke="${b}" stroke-width="3.5" opacity=".29" filter="url(#bleed)"/>${P(d,'url(#pool)')}
 <g clip-path="url(#in)"><g transform="rotate(${v%2?14:-17} 62 62) translate(0 ${v%5-2})"><g filter="url(#bleed)">${layer}</g><g opacity=".25">${layer}</g></g>${marks[id]()}</g></svg>`;
}
async function main(){
 await fs.mkdir(out,{recursive:true});const overlays=[],labels=[];
 if(outlineStudy){
  for(const [i,id] of ['07-watermelon','11-block'].entries()){
   const row=cast.find(r=>r[0]===id),x=104+176*i;
   const render=size=>sharp(Buffer.from(svg(row,size))).png().toBuffer();
   await fs.writeFile(path.join(out,id+'.svg'),svg(row,512));
   await fs.writeFile(path.join(out,id+'.png'),await render(512));
   const mini=await render(44);
   await fs.writeFile(path.join(out,id+'@2x.png'),mini);
   overlays.push({input:await render(282),left:2*x-141,top:0},{input:mini,left:2*x-22,top:326});
   labels.push(`<text x="${x}" y="151" fill="#FAEFF4" font-family="PingFang SC,sans-serif" font-size="13" text-anchor="middle">${i?'T 形 · 机灵':'弧片 · 爽朗'}</text>`);
  }
  const panel=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="768" height="386" viewBox="0 0 384 193"><rect width="384" height="193" fill="#201E22"/><rect y="159" width="384" height="34" fill="#111113"/>${labels.join('')}</svg>`);
  await sharp(panel).composite(overlays).png().toFile(path.join(out,'study@2x.png'));
  if(!rounded)return;
  overlays.length=labels.length=0;
 }
 for(const [i,row] of cast.entries()){
  const [id,name,trait,flavour]=row,src=svg(row,512);
  await fs.writeFile(path.join(out,id+'.svg'),src);
  const render=s=>sharp(Buffer.from(svg(row,s))).png().toBuffer();
  await fs.writeFile(path.join(out,id+'.png'),await render(512));
  const mini=await render(44);await fs.writeFile(path.join(out,id+'@2x.png'),mini);
  const r=i<5?0:i<9?1:2,j=i-[0,5,9][r],columns=[5,4,cast.length-9][r];
  const x=354+(j-(columns-1)/2)*140,y=r*148+48;
  overlays.push({input:await render(176),left:x*2-88,top:y*2},{input:mini,left:x*2-22,top:(y+117)*2});
  labels.push(`<text x="${x}" y="${y+98}" class="name">${name}</text><text x="${x}" y="${y+113}" class="note">${trait} · ${flavour}</text>`);
 }
 const board=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1416" height="992" viewBox="0 0 708 496"><style>text{font-family:PingFang SC,Helvetica Neue,sans-serif}.name,.note{text-anchor:middle}.name{font-size:13px;fill:#F7F3F4}.note{font-size:10px;fill:#B9B4BF}</style><rect width="708" height="496" fill="#201E22"/><text x="20" y="28" fill="#F2ECED" font-size="15" font-weight="600">软糖小队长</text><text x="686" y="28" text-anchor="end" font-size="11" fill="#BBB2BE">${expressions ? cast.length+" 位" : "01 — "+cast.length}　/　静态试样</text><path d="M20 38H688 M20 191H688 M20 339H688" stroke="#39363C"/>${labels.join('')}</svg>`);
 await sharp(board).composite(overlays).png().toFile(path.join(out,'cast@2x.png'));
 if(wet){
  const checks=[],W=4+44*cast.length,H=112;
  for(const [i,row] of cast.entries()){
   const sprite=await fs.readFile(path.join(out,row[0]+'@2x.png'));
   for(const top of [6,62])checks.push({input:sprite,left:2+i*44,top});
  }
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#19181A"/><rect y="56" width="100%" height="56" fill="#F4F2EF"/></svg>`)).composite(checks).png().toFile(path.join(out,'notch-check@2x.png'));
 }
 await fs.writeFile(path.join(out,'manifest.json'),JSON.stringify(cast.map(([id,name,trait,flavour])=>({id,name,trait,flavour,portrait:id+'.svg',retina:id+'@2x.png'})),null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1});
