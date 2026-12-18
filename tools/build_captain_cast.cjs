// Rebuild the audition boards and sprites with sharp on NODE_PATH.
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const root = path.resolve(__dirname, '../assets/notch');
const out = path.join(root, 'captains-round-01');
const skin = '#BF6C15', ink = '#292525';
const shape = (d, fill) => '<path d="'+d+'" fill="'+fill+'"/>';
const line = (d, w=3.5, stroke=ink) => '<path d="'+d+'" fill="none" stroke="'+stroke+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"/>';
const circ = (x,y,r,fill) => '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'"/>';
const svg = body => '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 128 128">'+body+'</svg>';
const molecule = {x:53.5,y:92,r:1.85};
const face = shape('M24 76C19 69 12 72 13 82Q14 95 25 93C31 108 47 119 64 119S96 109 103 93Q115 94 115 81Q115 70 104 75L100 55Q96 27 66 26Q30 25 25 56Z',skin);
// Each crown is drawn from the left temple to the right; separate fringes close the silhouette.
const crowns = {
 flame:'M23 79Q12 54 24 37Q22 44 29 42Q27 24 49 16Q45 25 53 25Q53 13 68 6Q64 19 77 18Q92 16 96 8Q101 23 94 29Q115 43 105 78',
 crest:'M23 79Q15 56 27 36Q39 16 57 19Q68 12 78 11L74 18Q90 11 101 16L94 25Q108 23 113 29L100 41Q109 54 105 78',
 angular:'M23 79L20 47L32 26L63 17L99 20L109 31L101 45L105 78',
 spikes:'M23 79Q15 58 23 40L15 31L36 33L35 17L51 25L61 7L72 22L91 9L90 27L112 24L102 43Q112 58 105 78',
 part:'M23 79Q14 53 26 37Q35 22 56 23Q62 16 75 18Q109 20 109 56L105 78',
 bob:'M23 89Q9 92 13 79Q17 66 16 55Q13 22 45 18Q88 5 103 38Q109 48 108 68Q108 77 115 87Q109 95 101 88L105 78',
 flat:'M23 79Q19 62 20 43Q20 26 37 24L81 20Q103 18 106 35Q109 52 105 78',
 ruler:'M23 79L18 53Q16 28 34 24L52 22L53 12L64 20L85 18Q106 17 108 40L105 78',
 tangle:'M23 79Q13 66 19 51Q8 38 24 32Q18 18 34 20Q40 8 53 18Q62 5 73 17Q90 9 92 23Q111 20 107 36Q119 46 108 56L105 78',
 lob:'M23 88Q14 97 10 88Q10 83 15 71Q16 57 16 46Q19 15 53 18Q78 8 96 26Q109 38 108 61Q106 77 117 86Q111 98 103 88L105 78',
 bun:'M23 79Q14 52 29 36Q35 28 46 25C37 7 57 0 69 9Q82 8 81 23Q106 31 108 53L105 78',
 silver:'M23 79Q12 72 15 62Q17 56 23 52Q14 48 24 37Q29 29 40 28Q49 15 65 20Q82 13 95 27Q109 32 106 47Q116 54 106 64L105 78',
 lowbun:'M23 79C12 82 4 77 6 67Q6 57 17 58Q15 39 30 26Q48 9 74 17Q101 21 106 45L105 78',
 crop:'M23 79Q16 67 21 52Q18 39 26 34Q26 21 38 23Q46 15 55 20Q65 12 74 19Q88 13 93 23Q106 23 104 35Q114 40 108 53L105 78',
 cloud:'M23 79Q13 75 17 62C3 54 8 40 21 38Q14 21 33 21Q39 6 54 16Q66 2 78 15Q96 7 100 24Q116 24 111 41Q122 49 110 63L105 78',
 flick:'M23 79Q14 61 20 44Q26 21 49 23Q59 7 79 10Q74 15 73 20Q92 9 106 19L95 29Q111 29 114 37L104 48Q109 60 105 78',
 pompadour:'M23 79Q16 60 21 45Q15 34 22 26Q30 16 43 19Q57 4 80 8Q108 8 110 22Q112 35 98 38Q110 53 105 78',
 puffs:'M23 79Q17 70 19 59C1 58 2 39 14 33Q11 19 26 17Q43 16 44 27Q64 14 83 26Q90 12 102 18Q115 20 113 32Q127 43 117 53Q112 59 106 56L105 78',
 wave:'M23 79Q16 71 18 57Q11 49 21 38Q19 25 38 24Q52 8 70 17Q92 8 102 25Q112 32 106 48Q117 57 109 68L105 78',
 hood:'M23 79Q14 73 15 56Q13 24 38 22Q49 12 70 17Q92 13 103 34Q110 50 105 78',
 curtain:'M23 86Q12 92 13 75L15 50Q16 23 36 21Q54 11 65 22Q79 10 94 21Q109 29 108 54L112 82Q110 89 103 86L105 78',
 sweep:'M23 79Q10 62 20 46Q24 27 43 25Q59 13 88 15Q104 14 112 21Q114 30 98 35Q109 55 105 78',
 floppy:'M23 79Q13 79 13 68Q10 49 22 41Q16 23 43 22Q54 15 70 20Q90 18 96 31Q117 26 116 41Q117 52 105 58L105 78',
 swept:'M23 79Q16 63 20 47L7 38L29 36L19 23L48 26L44 13Q64 17 76 22Q94 15 103 22L96 31Q109 42 105 78',
 burst:'M23 79Q15 62 22 47L15 40L30 36L23 22L44 28L48 12L61 22L73 3L79 21L95 14L92 28L111 27L101 43Q111 57 105 78',
 bowl:'M23 79Q13 63 17 46Q20 17 52 15Q80 8 98 29Q114 47 106 67L105 78',
 droop:'M23 79Q13 70 16 52Q18 34 32 26Q46 12 69 19Q92 16 99 33Q116 40 111 57Q110 70 105 78',
 peak:'M23 79L17 48Q17 29 36 27Q40 17 59 18L81 4L77 18L98 12L94 25Q107 34 107 48L105 78',
 split:'M23 79Q16 63 21 47Q15 32 31 28Q37 16 49 22Q58 10 69 21Q83 9 98 19Q111 25 107 39L113 47L105 59L105 78'
};
const fringes={
 side:'L99 72Q98 50 86 43Q70 60 49 55Q29 51 26 75Z',
 shard:'L99 73L92 46L78 53L79 45L59 54L61 46L37 56L29 54L26 75Z',
 smooth:'L100 73Q98 51 93 47Q67 43 36 49Q28 54 26 75Z',
 curls:'L100 73Q96 55 92 51Q83 58 76 49Q65 59 57 50Q43 58 37 51Q29 57 26 75Z',
 center:'L100 73Q95 53 85 54Q69 52 63 39Q54 54 41 55Q29 57 26 75Z',
 shy:'L100 74Q96 55 88 45Q82 61 64 65Q69 57 66 52Q53 62 38 61Q29 61 26 77Z',
 blunt:'L99 73L94 53Q68 58 38 55L33 52L27 75Z',
 swept:'L100 73L94 47Q72 55 51 50Q66 48 67 43Q50 51 34 50L26 75Z'
};
// Display name, stable slug, personality, then the original portrait layers.
// Display names are shared across portrait outfits and locales.
const cast=[
 ['Milo','curious','好奇'],['Rory','ardent','热忱','DA553F','flame','shard','bright','stud'],
 ['Kai','brave','勇敢','266A72','crest','swept','resolute','band'],['Vera','decisive','果断','454378','angular','blunt','level','bar'],
 ['Jett','drive','冲劲','F19A35','spikes','shard','grin','none'],
 ['Owen','composed','冷静','416E90','part','side','still','halfglass'],['Tess','careful','谨慎','675845','bob','center','inspect','round'],
 ['Finn','focused','专注','2E6459','flat','blunt','focus','headset'],['Max','exact','较真','903D50','ruler','smooth','stern','square'],
 ['Toby','worried','多虑','86749C','tangle','curls','worry','none'],
 ['Lily','gentle','温柔','CE8593','lob','center','soft','pearl'],['Ivy','caring','体贴','418D84','bun','side','kind','petal'],
 ['Ellis','patient','耐心','B8BEAF','silver','center','soft','none','chin'],['Noah','openhearted','宽容','AF8575','lowbun','smooth','kind','none','trim'],
 ['Gus','loyal','仗义','333F50','crop','curls','steady','tripleDrops','beard'],
 ['Leo','sunny','乐天','E8AF3B','cloud','curls','laugh','none'],['Pippa','cheeky','俏皮','D96F62','flick','shard','wink','clips'],
 ['Rex','proud','得意','764F94','pompadour','swept','smirk','diamond'],['Zoe','elated','雀跃','54B7A8','puffs','center','cheer','none'],
 ['Lyra','romantic','浪漫','B85783','wave','side','dream','star'],
 ['Eden','slowburn','慢热','A293B8','hood','shy','slow','muffs'],['Ruby','bashful','害羞','B67A65','curtain','shy','bashful','pin'],
 ['Dean','unruffled','淡定','A2ABB4','sweep','swept','still','none','goatee'],['Otis','languid','慵懒','728667','floppy','shy','tired','none'],
 ['Axel','stubborn','倔强','AB5039','swept','swept','firm','ties'],
 ['Zack','hasty','着急','CE663A','burst','shard','rush','none'],['Kit','timid','胆怯','7585A8','bowl','blunt','startled','oval'],
 ['Wren','wistful','失落','68849B','droop','shy','sad','drop'],['Knox','defiant','不服','6F8C43','peak','shard','defy','cut'],
 ['Quinn','awkward','别扭','826382','split','center','aside','offclip']
];
const portraitNames = Object.fromEntries(cast.map(([name,slug],i)=>
 [String(i+1).padStart(2,'0')+'-'+slug,name]));
// Milo's original portrait is a raster image. The others use the cast hair swatch.
const portraitColors = Object.fromEntries(Object.keys(portraitNames).map((id,i)=>
 [id,'#'+(cast[i][3]||'1A8FBF')]));
if(cast.length!==30 || cast.some(([name])=>!/^[A-Z][a-z]{0,4}$/.test(name)) ||
   new Set(cast.map(([name])=>name.toLowerCase())).size!==cast.length)
 throw Error('Expected 30 distinct portrait names of up to five letters');
const E = {
 // Brows: outer, middle, inner heights on each side. Eyes and mouth use simple marks.
 bright:[64,56,62,61,54,58,'open','happy'],steady:[61,60,65,66,59,60,'open','smile'],
 resolute:[61,60,65,66,59,60,'open','pinched'],stern:[56,56,63,63,57,56,'open','flat'],
 level:[61,61,63,63,61,60,'open','flat'],grin:[62,56,63,63,55,60,'arc','grin'],
 still:[62,60,62,62,60,62,'flat','soft'],inspect:[65,60,61,59,54,58,'side','tiny'],
 focus:[60,61,65,65,60,60,'short','flat'],worry:[65,64,58,57,62,65,'up','waver'],
 soft:[64,58,61,61,58,64,'arc','soft'],kind:[65,59,60,61,58,63,'open','soft'],
 laugh:[63,55,59,59,55,63,'arc','grin'],wink:[61,54,57,63,60,62,'wink','smirk'],
 smirk:[61,57,62,57,53,58,'side','smirk'],cheer:[61,52,57,58,52,61,'arc','o'],
 dream:[64,57,60,60,57,64,'up','smile'],slow:[64,60,62,61,58,63,'side','tiny'],
 bashful:[66,61,59,59,61,66,'down','tiny'],tired:[65,62,63,65,62,66,'flat','tiny'],
 firm:[59,60,66,66,60,59,'short','pressed'],rush:[65,60,56,59,62,65,'open','o'],
 startled:[65,58,57,57,58,65,'near','o'],sad:[67,66,59,59,66,67,'down','frown'],
 defy:[60,60,66,61,55,57,'side','pressed'],aside:[64,62,65,61,57,61,'left','sulk']
};
const mouths={
 happy:'M56 98Q64 107 74 96',smile:'M58 99Q65 104 72 98',soft:'M58 99Q65 103 71 98',
 tiny:'M62 99Q65 101 68 99',flat:'M59 99H71',pressed:'M57 100Q65 98 73 99',
 pinched:'M58.5 101L65 96L71.5 101',sulk:'M55.5 101Q59 96.5 64 97.5Q69 99 71 104',
 smirk:'M59 100Q68 103 73 95',waver:'M58 100Q62 97 65 100T73 99',frown:'M59 101Q65 95 71 101'
};
function featureLayers(key){
 const [a,b,c,d,e,f,eyes,mouth]=E[key];
 const brows=line('M40 '+a+'Q46 '+b+' 54 '+c+' M74 '+d+'Q81 '+e+' 88 '+f,4.1);
 let eyeArt='';
 const shift={left:-4,side:4,near:0}[eyes]||0;
 for(let i=0;i<2;i++){
  const x=(i?80:48)+shift+(eyes==='near'?(i?-3:3):0);
  if(eyes==='arc'||(eyes==='wink'&&i)) eyeArt+=line('M'+(x-4)+' 78q4-5 8 0',3.6);
  else if(eyes==='flat') eyeArt+=line('M'+(x-4)+' 76q4 2 8 0',3.4);
  else {const y=eyes==='down'?77:eyes==='up'?72:74;eyeArt+=line('M'+x+' '+y+'v'+(eyes==='short'?3:5),4.5);}
 }
 const nose=line('M62 87h4',2.8);
 const lip=mouth==='grin'?shape('M54 97Q64 100 75 96Q72 108 64 107Q57 107 54 97Z',ink):
      mouth==='o'?circ(65,100,3.8,ink):line(mouths[mouth],3.6);
 return {brows,eyes:eyeArt,nose,lip};
}
const glasses=(style)=>{
 const frame='#302E30';
 let a = line('M58 75q6-4 12 0',2.5,frame);
 for(const x of [48,80]){
  if(style==='round'||style==='oval') a+='<ellipse cx="'+x+'" cy="76" rx="'+(style==='oval'?9:11)+'" ry="'+(style==='oval'?12:10.5)+'" fill="none" stroke="'+frame+'" stroke-width="2.8"/>';
  else if(style==='square') a+='<rect x="'+(x-11)+'" y="67" width="22" height="17" rx="4" fill="none" stroke="'+frame+'" stroke-width="3"/>';
  else a+=line('M'+(x-11)+' 72q0 12 10 12 11 0 12-12',2.8,frame);
 }
 return a;
};
const gold='#F2CC69', cream='#F8E7C5';
const blackMetal='#292729';
const earStudPositions=[[102,91],[107.2,89.5],[112.4,87.5]];
const defiantPiercings=earStudPositions.map(([x,y])=>circ(x,y,1.45,blackMetal)).join('')+
 '<circle cx="20" cy="86" r="3.85" fill="none" stroke="'+blackMetal+'" stroke-width="2.7"/>';
const accents = {
 none:'',stud:circ(107,89,2.7,gold),bar:line('M28 41l11-4',3.2,cream),
 band:shape('M21 48Q58 31 105 40L106 46Q61 37 21 55Z','#D9B653'),
 headset:line('M22 71Q13 27 61 24Q105 18 107 73',3.5,'#343637')+line('M20 73v10M107 73v10',7,'#404646')+line('M108 82q0 11-16 12',2,'#404646'),
 pearl:circ(20,89,2.8,cream)+circ(108,89,2.8,cream),
 petal:shape('M34 36Q23 31 28 25Q35 25 36 34Q34 22 42 22Q46 30 37 36Z',cream),
 hoop:line('M20 88q-5 11 2 12 6 0 6-7',2.5,gold),
 tripleDrops:earStudPositions.map(([x,y]) =>
  '<g transform="translate('+x+' '+y+')">'+circ(0,0,1.15,gold)+line('M0 0v4',1.1,gold)+
  shape('M0 3C-.5 5.5-2 9.5-2 11.4C-2 14.5 2 14.5 2 11.4C2 9.5.5 5.5 0 3Z',gold)+'</g>'
 ).join(''),
 clips:line('M26 42l11-6M29 47l11-6',2.8,'#FFE4B7'),
 diamond:shape('M108 86l4 4-4 5-4-5Z',cream),
 star:line('M106 87v5',2,gold)+shape('M106 91l2 4 5 1-4 3 1 5-4-3-4 3 1-5-4-3 5-1Z',gold),
 muffs:line('M19 78Q10 24 62 21Q112 18 109 78',3.8,cream)+line('M18 73v12M110 73v12',11,cream),
 pin:shape('M30 47l9-9 2 3-9 9Z','#FFD2A4'),
 ties:shape('M21 49Q60 35 104 47L104 52Q64 41 21 56Z','#F1D5A6')+shape('M22 49Q10 38 4 42Q10 53 21 53Q10 54 8 64Q21 62 24 52Z','#F1D5A6'),
 drop:line('M106 89v6',1.7,cream)+shape('M106 94q-8 10 0 10t0-10Z','#ACD5DE'),
 cut:line('M26 45l8-5M27 50l8-5',2.4,skin)+shape('M98 83Q96 89 91.5 94L92 91.7L86.5 97Q89.2 90.5 92.4 87.8L92 90Z','#874520')+defiantPiercings,
 offclip:line('M87 33l9 9',3.4,'#E8A3BA'),
};
const beards={
 chin:shape('M51 112Q60 115 66 112Q70 115 76 111Q71 121 63 122Q54 120 51 112Z','#AFB8AA'),
 trim:shape('M36 102Q45 111 54 111Q63 116 73 111Q81 112 92 102Q82 121 64 120Q46 119 36 102Z','#80695F'),
 beard:shape('M27 89Q34 99 45 103Q52 106 56 106Q63 111 71 106Q85 105 102 88Q98 112 79 118L64 123L49 119Q32 111 27 89Z','#363C47'),
 pencil:line('M60 95q3-2 5-1m4 0q4 0 7-3',1.8,'#4D3941'),
 goatee:shape('M55 110Q64 113 73 110Q71 119 62 122Q56 118 55 110Z','#777F83')
};
function layers(row) {
 const [, , , hex,crown,fringe,emotion,accent,beard]=row;
 const hair=shape(crowns[crown]+fringes[fringe],'#'+hex);
 const ornament= ['round','square','halfglass','oval'].includes(accent)?glasses(accent):accents[accent];
 if(ornament===undefined) throw Error(accent);
 const cheeks = emotion==='bashful' ? [38,90].map(x=>'<ellipse cx="'+x+'" cy="89" rx="8" ry="5.8" fill="#E67466"/>').join('') : '';
 let base=face+hair+(beards[beard]||'')+cheeks;
 if(accent==='cut') base='<defs><clipPath id="defiant-ear"><path clip-rule="evenodd" d="M0 0H128V128H0Z M23 86a3 3 0 1 0-6 0a3 3 0 1 0 6 0Z"/></clipPath></defs><g clip-path="url(#defiant-ear)">'+base+'</g>';
 return {base,...featureLayers(emotion),front:ornament+circ(molecule.x,molecule.y,molecule.r,ink)};
}
function draw(row){return svg(Object.values(layers(row)).join(''));}
const names=['行动派','思考派','关怀派','活力派','慢节奏','小情绪'];
const t=(x,y,s,size,color='#282A2A',align='start',bold=false)=>'<text x="'+x+'" y="'+y+'" text-anchor="'+align+'" font-family="PingFang SC, Helvetica Neue, sans-serif" font-size="'+size+'" font-weight="'+(bold?600:400)+'" fill="'+color+'">'+s+'</text>';
async function board(items,small){
 const w=small?508:1040,h=small?454:1250,top=small?66:118,rh=small?63:182,left=small?60:94,col=small?86:182;
 const bg=small?'#151717':'#F7F8F6',fg=small?'#F4F5F3':'#252A29',muted=small?'#B4BCB8':'#5C6962';
 let body=t(24,small?33:53,small?'刘海区 · 22px':'小队长 · 人像图鉴',small?20:36,fg,'start',true);
 if(!small)body+=t(26,82,'经典版   /   30 位角色',16,muted);
 const imgs=[];
 for(let i=0;i<items.length;i++){
  const r=Math.floor(i/5),c=i%5,y=top+r*rh,x=left+col*(c+.5);
  if(!c){body+=line('M24 '+(y-8)+'H'+(w-24),1,small?'#39413D':'#D8DED8');body+=t(24,y+(small?20:68),names[r],small?10:15,muted);}
  const sz=small?22:140;
  imgs.push({input:await sharp(items[i].png).resize(sz,sz).png().toBuffer(),left:Math.round(x-sz/2),top:y});
  body+=t(x,y+(small?42:159),cast[i][0],small?12:21,fg,'middle',true);
 }
 const base=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><rect width="100%" height="100%" fill="'+bg+'"/>'+body+'</svg>');
 await sharp(base).composite(imgs).png().toFile(path.join(out,small?'cast-22px.png':'cast-overview.png'));
}
module.exports={cast,layers};
if(require.main===module)(async()=>{
 await fs.mkdir(out,{recursive:true});
 const items=[];
 const namesOnly=process.argv.includes('--names-only');
 await fs.writeFile(path.join(root,'portrait-names.js'),
  '// Generated by tools/build_captain_cast.cjs. Keep IDs stable.\nwindow.portraitNames = Object.freeze('+
  JSON.stringify(portraitNames,null,2)+');\nwindow.portraitColors = Object.freeze('+
  JSON.stringify(portraitColors,null,2)+');\n');
 for(let i=0;i<cast.length;i++){
  const row=cast[i],id=String(i+1).padStart(2,'0')+'-'+row[1],png=path.join(out,id+'.png');
  if(namesOnly){items.push({png});continue}
  if(!i)await fs.copyFile(path.join(root,'captain-curious-v1.png'),png);
  else{
   const src=draw(row);await fs.writeFile(path.join(out,id+'.svg'),src);
   await sharp(Buffer.from(src)).png().toFile(png);
  }
  await sharp(png).resize(22,22).png().toFile(path.join(out,id+'-22.png'));
  items.push({png});
 }
 await board(items,false);await board(items,true);
 console.log(out);
})().catch(e=>{console.error(e);process.exitCode=1});
