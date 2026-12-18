// Toda · soft geometric cast. Build from paths, with no raster dependencies.
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const drafts = path.resolve(__dirname, '../assets/notch/gummy-captains/drafts');
const out = path.join(drafts, 'cast-09-geometry');
const original = path.join(drafts, 'cast-07-expressions');
const ink = '#271D42', cream = '#FFFDF6';

// Coordinates are in the original 124-unit square. Each silhouette can move
// as one piece. The face has its own local origin and follows that piece.
const shapes = {
 '01-bear': {
  d: 'M18 46 C7 23 32 9 47 25 Q50 28 53 27 Q62 25 72 27 Q75 27 78 24 C96 6 119 26 106 47 Q104 50 106 54 C120 91 103 105 63 105 C21 106 5 89 17 55 Q20 50 18 46Z',
  colors: ['#FFAB77','#FA396A','#DF227E'], light:[.22,.17], face:[65,63,-6], mood:'bold'
 },
 '02-ring': {
  d: 'M111 61 C114 89 94 111 63 111 C32 112 12 95 12 66 C12 34 33 14 60 14 C89 13 109 32 111 61Z M71 50 C71 39 62 33 51 34 C38 35 31 44 32 55 C33 67 41 72 53 71 C65 70 72 62 71 50Z',
  colors:['#FFEE4D','#B1EF39','#03BD83'],light:[.15,.29],face:[75,83,-16], mood:'squint', dark:true
 },
 '03-worm': {
  d:'M9 76 C11 62 21 54 33 55 Q37 55 39 51 C44 40 53 36 65 38 Q69 39 72 35 C88 15 119 26 116 50 C114 65 104 73 91 72 Q87 72 85 76 C81 86 70 91 59 88 Q55 87 52 91 C36 110 6 101 9 76Z',
  colors:['#CBF569','#3FD8AC','#0CA6CA'], light:[.89,.1],face:[90,50,-12],mood:'calm',dark:true
 },
 '05-pyramid': {
  d:'M43 21 C49 10 58 10 68 21 C81 35 98 58 109 79 C117 95 112 102 98 104 Q68 108 27 106 C10 105 6 98 12 82 Q24 51 43 21Z',
  colors:['#FFEE73','#FF9D17','#FC531F'],light:[.23,.8],face:[56,73,-2],mood:'steady',dark:true
 },
 '06-cylinder': {
  d:'M14 41 Q12 26 27 22 C43 16 66 13 80 13 Q96 12 99 28 L110 83 Q113 98 98 102 Q69 110 43 111 Q27 112 24 96Z',
  colors:['#73ECFF','#2586FF','#5940E2'],light:[.28,.12],face:[67,64,-10],mood:'focus'
 },
 '07-watermelon': {
  d:'M11 43 C9 32 14 26 26 28 Q60 33 106 52 C117 57 119 63 112 74 C99 95 74 107 50 99 C26 92 13 71 11 43Z',
  colors:['#FFAD49','#FF493C','#FF2586'],light:[.16,.27],face:[58,63,12],mood:'laugh'
 },
 '08-rainbow': {
  d:'M12 74 C33 65 36 35 58 26 C71 20 91 23 108 34 Q120 42 109 50 C89 60 86 89 66 98 C47 106 25 99 11 89 Q1 81 12 74Z',
  colors:['#FFD459','#FF70B5','#5488FF'],light:[.85,.16],face:[63,62,-22],mood:'wink',dark:true
 },
 '09-bean': {
  d:'M10 58 C11 31 37 20 57 39 Q66 48 76 36 C94 15 117 30 116 53 C115 82 94 101 60 102 C29 102 9 85 10 58Z',
  colors:['#D7FA65','#44DB65','#04AF92'],light:[.17,.22],face:[47,61,-4],mood:'curious',dark:true
 },
 '10-peach': {
  d:'M10 70 C8 46 21 26 43 26 Q55 26 62 35 Q68 24 83 25 C104 26 117 45 114 69 C111 94 95 101 62 100 C29 101 11 94 10 70Z',
  colors:['#FFE4A2','#FF9180','#FE5287'],light:[.24,.15],face:[64,66,6],mood:'sleepy',dark:true
 },
 '11-block': {
  d:'M42 32 Q42 15 59 15 H67 Q84 15 84 32 V50 Q84 57 91 57 H97 Q112 57 112 73 V86 Q112 103 95 103 H29 Q12 103 12 86 V73 Q12 57 28 57 H35 Q42 57 42 50Z',
  colors:['#F692FC','#9451F6','#4434DE'],light:[.24,.14],face:[62,71,0],mood:'side'
 },
 '12-bubbles': {
  d:'M34 48 C33 28 47 14 64 15 C83 15 94 29 92 49 C114 52 122 78 109 95 C99 109 78 112 62 99 C46 112 23 107 14 94 C2 76 10 54 34 48Z',
  colors:['#79FADC','#66C7FE','#BB68FF'], light:[.19,.25],face:[62,69,-6],mood:'wonder',dark:true
 },
 '13-heart': {
  d:'M56 36 Q61 42 65 35 C80 10 112 15 114 44 C116 69 94 94 72 108 Q64 113 55 108 C31 93 9 72 10 49 C11 23 37 13 56 36Z',
  colors:['#FFA9B8','#FF5089','#E32178'],light:[.27,.19],face:[63,63,-6],mood:'gentle'
 },
 '14-licorice': {
  d:'M98 77 C106 66 117 72 113 85 C106 104 83 114 61 113 C30 112 11 92 11 63 C11 34 32 12 60 12 C91 12 110 33 106 58 Q105 68 98 77Z',
  colors:['#BF87FF','#662BD7','#31116F'],light:[.22,.16],face:[60,75,6],mood:'play',
  curl:'M100 75 C83 98 50 98 35 80 C18 61 32 32 56 32 C76 32 86 48 76 57 Q69 63 59 58'
 }
};

function features(shape, wide, tiny) {
 const {mood,face:[x,y,angle]} = shape;
 const color = wide || shape.dark ? ink : cream;
 const line = (d,w) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
 const pos = {bold:[1,-1],squint:[-2,-1],calm:[2,0],steady:[0,0],focus:[-2,0],laugh:[1,1],
  wink:[2,-1],curious:[2,-2],sleepy:[0,2],side:[-3,0],wonder:[1,-2],gentle:[1,1],play:[2,0]}[mood];
 const eye = right => {
  const sign=right?1:-1;
  const mid = wide?9.3:8.25;
  const scale = mood==='curious' ? (right?1.12:.82) : 1;
  const turn = {bold:4,focus:-10,gentle:8}[mood] || 0;
  let mark;
  if((mood==='wink' && right) || (mood==='laugh' && !wide)){
   mark = line('M-5 2 Q0 -6 5 2',tiny?5.6:4.5);
  } else if(['calm','sleepy'].includes(mood) && !wide){
   mark = line(mood==='calm'?'M-4.8 -1 Q0 5 4.8 -1':'M-5 0 Q0 2 5 0',tiny?5.3:4.1);
  } else if(mood==='squint'&&!right){
   mark = line('M-4 -4 L3 0 L-4 4',tiny?5:4.1);
  } else if(wide){
   const flat = ['focus','steady','sleepy','calm'].includes(mood);
   const sclera=flat?'<path d="M-9 -3 H9 C9 12 -9 12 -9 -3Z" fill="#FFFDF6"/>':'<ellipse rx="8.9" ry="9.55" fill="#FFFDF6"/>';
   mark = sclera+`<ellipse id="${right?'right':'left'}-pupil" cx="${pos[0]}" cy="${flat?1:pos[1]}" rx="5.2" ry="${flat?3.8:5.9}"/>`;
  } else {
   const w=tiny?8.1:7.3;
   const h={steady:12,focus:14,gentle:13,wonder:18,side:15}[mood]||16.8;
   mark = `<rect x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" rx="${w/2}"/>`;
  }
  return `<g id="${right?'right':'left'}-eye" transform="translate(${sign*mid} 0) rotate(${sign*turn}) scale(${scale})">${mark}</g>`;
 };
 let mouth='';
 if(wide && !['steady','focus','calm','sleepy'].includes(mood))mouth=line('M-4.5 12 Q0 16.8 4.5 12',tiny?3.6:2.9);
 if(mood==='laugh')mouth='<path transform="translate(0 '+(wide?4:0)+')" d="M-5 8 Q0 8.6 5 8 C4.8 17 -4.8 17 -5 8Z"/>';
 if(mood==='sleepy')mouth='<ellipse cy="'+(wide?12:8)+'" rx="3.1" ry="3.9"/>';
 const fit=['play','squint','calm'].includes(mood) ? .89 : 1;
 const z=+(fit*(tiny?1.12:1)).toFixed(3);
 const dy=wide && mouth ? -2 : 0;
 return `<g id="face" transform="translate(${x} ${y}) rotate(${angle})" fill="${color}">
  <g transform="translate(0 ${dy}) scale(${z})"><g id="eyes">${eye(false)}${eye(true)}</g><g id="mouth">${mouth}</g></g>
 </g>`;
}

function portrait(row, wide=false, tiny=false) {
 const shape=shapes[row.id], [a,b,c]=shape.colors, [u,v]=shape.light;
 // A broad, off-axis wash over a single field. Only the candy edge softens.
 const roll = shape.curl ? `<path id="curl" d="${shape.curl}" fill="none" stroke="#DCBFFF" opacity="${tiny ? .85 : .62}" stroke-linecap="round" stroke-width="${tiny ? 6.7 : 5.2}"/>` : '';
 return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="512" height="512" viewBox="0 0 124 124">
 <title>${row.name}</title>
 <defs>
  <path id="shape" d="${shape.d}" fill-rule="evenodd"/>
  <linearGradient id="field" x1="${u}" y1="${v}" x2="${1-u}" y2="${1-v}">
   <stop stop-color="${b}"/><stop offset=".28" stop-color="${b}"/><stop offset="1" stop-color="${c}"/>
  </linearGradient>
  <radialGradient id="bloom" cx="${u}" cy="${v}" r=".76">
   <stop stop-color="${a}"/><stop offset=".27" stop-color="${a}" stop-opacity=".81"/><stop offset="1" stop-color="${a}" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="accent" cx="${1-u}" cy="${v}" r=".62">
   <stop stop-color="${b}"/><stop offset="1" stop-color="${b}" stop-opacity="0"/>
  </radialGradient>
  <filter id="soft" filterUnits="userSpaceOnUse" x="0" y="0" width="124" height="124" color-interpolation-filters="sRGB">
   <feGaussianBlur stdDeviation="${tiny ? .8 : 1.05}"/>
  </filter>
 </defs>
 <g id="body" filter="url(#soft)">
  <use xlink:href="#shape" fill="url(#field)"/>
  <use xlink:href="#shape" fill="url(#bloom)"/>
  <use xlink:href="#shape" fill="url(#accent)" opacity=".8"/>
  ${roll}
 </g>
 ${features(shape,wide,tiny)}
</svg>\n`;
}

async function build() {
 const roster=JSON.parse(await fs.readFile(path.join(original,'manifest.json'),'utf8'));
 assert.deepEqual(roster.map(row=>row.id),Object.keys(shapes));
 for(const wide of [false,true]) {
  const folder=wide?path.join(out,'wide'):out;
  await fs.mkdir(folder,{recursive:true});
  for(const row of roster) {
   const master=portrait(row,wide), icon=portrait(row,wide,true);
   const base=path.join(folder,row.id);
   await fs.writeFile(base+'.svg',master);
   await fs.writeFile(base+'-small.svg',icon);
   for(const [suffix,size] of [['',512],['@1x',22],['@2x',44]]) {
    const src=size===512?master:icon;
    await sharp(Buffer.from(src)).resize(size,size).png().toFile(base+suffix+'.png');
   }
  }
 }
 await fs.writeFile(path.join(out,'manifest.json'), JSON.stringify(roster,null,2)+'\n');
 // The review page also opens via file:// where fetch of local JSON is blocked.
 await fs.writeFile(path.join(out,'roster.js'),
   'const roster = '+JSON.stringify(roster.map(({id,name})=>({id,name})),null,2)+';\n');
 console.log('Wrote',roster.length,'shapes with two face styles');
}
module.exports={shapes,features};
if(require.main===module)build().catch(error=>{console.error(error);process.exitCode=1});
