// Render the approved Furfur finish on the short-eye geometric cast.
const fs = require('node:fs/promises');
const {shapes,features} = require('./build_gummy_geometry.cjs');
const {makeWash} = require('./furfur_wash.cjs');
const path = require('node:path');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { longPile, reflections, surface, coat, perimeter } = require('./furfur_material.cjs');
const drafts = path.resolve(__dirname,'../assets/notch/gummy-captains/drafts');
const source = path.join(drafts,'cast-09-geometry');
const approved = path.join(drafts,'furfur-01-bear','fluff-sheen');
const out = path.join(drafts,'cast-10-furfur');
const roster = require(path.join(source,'manifest.json'));
// The earlier smooth study keeps its ribbon. Both Furfur renderers share this arch.
const furfurShapes = {...shapes, '08-rainbow': {
 ...shapes['08-rainbow'],
 d:'M11 86 C11 40 29 16 62 16 C95 16 113 40 113 86 C113 99 106 106 95 106 C84 106 78 99 78 88 C78 69 75 55 62 55 C49 55 46 69 46 88 C46 99 40 106 29 106 C18 106 11 99 11 86Z',
 // Peach and sky blue, with a diluted rose tint where the washes meet.
 face:[62,35,0], wash:true, colors:['#FF9575','#E99EC6','#74ABFF']
}};
const images = [['',512],['@2x',44],['@1x',22]];

// Each band follows a lobe or a shoulder. Coordinates in the 124-unit source:
// center x/y, width, height, rotation in degrees, intensity, optional curvature.
const warm = ['#fff3dc','#8b1047'], berry = ['#fff1fa','#562059'];
const lime = ['#ffffdf','#19614d'], cool = ['#ecfaff','#313380'];
const profiles = {
 '02-ring': { colors:lime, part:[54,48], bands:[
   [31,32,25,9,-45,1,.014],[71,21,24,8,12,.59,.012],[20,76,20,9,76,.64,-.014],[95,93,18,7,-44,.28,-.014]] },
 '03-worm': { colors:lime, part:[64,52], bands:[
   [22,67,17,9,-38,.93,.025],[53,46,17,8,-24,.84,.019],[85,29,18,8,-18,1,.024],[64,83,14,6,-20,.39,-.02]] },
 '05-pyramid': { colors:['#fff8ce','#ad401a'], part:[56,46], bands:[
   [53,23,16,9,-12,1,.036],[28,58,30,8,-63,.83,.002],[19,93,16,9,53,.61,-.027],[93,65,32,6,55,.38,.002]] },
 '06-cylinder': { colors:cool, part:[57,40], bands:[
   [34,26,19,10,-25,1,.018],[73,20,28,7,-9,.65,.005],[23,67,28,8,80,.77,0],[102,87,15,6,-70,.24,-.024]] },
 '07-watermelon': { colors:warm, part:[55,53], bands:[
   [23,36,15,9,-3,1,.023],[68,47,30,7,16,.66,.003],[28,77,18,8,52,.7,-.014],[96,88,18,6,-36,.32,-.011]] },
 '08-rainbow': { colors:berry, part:[62,48], bands:[
   [32,39,24,8,-51,1,.013],[69,23,23,7,8,.79,.013],[20,77,21,7,84,.7,-.01],
   [97,54,18,7,64,.38,.01],[96,96,14,6,-23,.29]] },
 '09-bean': { colors:lime, part:[65,59], bands:[
   [31,36,18,8,-15,1,.022],[17,62,17,7,83,.74,-.009],[89,34,18,10,-18,1,.027],[96,84,18,7,-39,.26,-.007]] },
 '10-peach': { colors:warm, part:[62,48], bands:[
   [32,34,18,8,-24,1,.024],[17,64,18,8,86,.71,-.012],[83,32,20,8,4,.84,.021],[99,87,18,7,-47,.28,-.018]] },
 '11-block': { colors:['#ffecff','#381363'], part:[61,45], bands:[
   [54,23,17,8,-17,.96,.017],[47,46,14,7,84,.53],[24,66,15,8,-31,1,.029],[96,64,14,7,16,.6,.02],[88,98,19,6,-7,.25]] },
 '12-bubbles': { colors:cool, part:[61,43], bands:[
   [52,24,21,9,-29,1,.022],[80,30,14,7,50,.51,.022],[23,62,20,9,-45,.91,.021],[102,63,17,8,47,.63,.019],[85,102,15,7,-7,.28,-.018]] },
 '13-heart': { colors:berry, part:[61,49], bands:[
   [30,30,17,9,-14,1,.026],[23,68,22,9,58,.68,-.013],[85,27,20,9,-17,.92,.026],[94,80,24,7,-48,.32,-.006]] },
 '14-licorice': { colors:['#f1deff','#260953'], part:[57,44], bands:[
   [31,31,26,9,-46,.94,.012],[74,21,21,7,19,.6,.012],[19,72,20,8,72,.59,-.013],[103,82,12,6,-42,.39,-.018]] }
};

// Keep the original notches open in the peach, heart, bean, cloud and roll.
const notches = {
 '03-worm': [[37,54],[70,37],[87,74],[55,89]],
 '08-rainbow': [[62,55],[46,80],[78,80]],
 '09-bean': [[66,43]], '10-peach': [[62,35]],
 '11-block': [[40,55],[85,55]],
 '12-bubbles': [[34,48],[92,49],[62,99]],
 '13-heart': [[61,39]], '14-licorice': [[99,76],[105,67]]
};

function finish(id,svg,d) {
 const {colors:[glint,shadow],part,bands} = profiles[id];
 const lights = bands.map(([cx,cy,w,h,angle,strength,bend=0])=>{
  const cos=Math.cos(angle*Math.PI/180),sin=Math.sin(angle*Math.PI/180);
  return (x,y)=>{
   const u=(x-cx)*cos+(y-cy)*sin;
   const v=(y-cy)*cos-(x-cx)*sin-bend*u*u;
   return strength*Math.exp(-((u/w)**2+(v/h)**2));
  };
 });
 const face = svg.match(/id="face" transform="translate\(([-.\d]+) ([-.\d]+)\)/).slice(1).map(Number);
 const contours=d.split(/(?=M)/).map((subpath,i)=>perimeter(subpath.trim(),i>0));
 return { contours, face, glint, shadow, part, seed:parseInt(id,10)*71,
  lightAt:(x,y)=>lights.reduce((sum,lamp)=>sum+lamp(x,y),.07),
  trim:(x,y)=>(notches[id]||[]).reduce((k,[u,v])=>Math.min(k,.21+.79*Math.min(1,Math.hypot(u-x,v-y)/11)),1)
 };
}

function wrap(content,size) {
 return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="'+size+'" height="'+size+'" viewBox="0 0 124 124">'+content+'</svg>\n';
}

async function sourceSvg(id,tiny=false) {
 const shape=furfurShapes[id];
 if(!shape.wash)return fs.readFile(path.join(source,id+(tiny?'-small':'')+'.svg'),'utf8');
 // The fringe and the bare silhouette dip into the same first-frame wash.
 const size=248,rgba=new Uint8ClampedArray(size*size*4);
 makeWash(size,shape.colors)(0,rgba);
 const png=await sharp(Buffer.from(rgba.buffer),{raw:{width:size,height:size,channels:4}}).png().toBuffer();
 const field='<pattern id="field" patternUnits="userSpaceOnUse" width="124" height="124">'+
  '<image width="124" height="124" xlink:href="data:image/png;base64,'+png.toString('base64')+'"/></pattern>';
 const clear=id=>'<linearGradient id="'+id+'"><stop stop-opacity="0"/></linearGradient>';
 return wrap('<defs><path id="shape" d="'+shape.d+'"/>'+field+
  clear('bloom')+clear('accent')+'</defs><g id="body"><use xlink:href="#shape" fill="url(#field)"/></g>'+
  features(shape,false,tiny),512);
}

async function portrait({id,name},tiny) {
 const svg=await sourceSvg(id,tiny);
 const d=svg.match(/id="shape" d="([^"]+)"/)[1];
 const style=finish(id,svg,d);
 const face=svg.slice(svg.indexOf('<g id="face"'),svg.indexOf('</svg>'));
 const curl=svg.match(/<path id="curl"[^>]*\/>/)?.[0]||'';
 const [x,y,r,b]=style.contours[0].bounds;
 // One gradient coordinate system for body and fringe, including the inner rim.
 const transform='gradientUnits="userSpaceOnUse" gradientTransform="translate('+x+' '+y+') scale('+(r-x)+' '+(b-y)+')"';
 const body=svg.slice(0,svg.indexOf('<g id="face"')).replace(curl,'')
  .replace(/<(linearGradient|radialGradient) /g,'<$1 '+transform+' ')
  .replace('</defs>','<clipPath id="inside"><use xlink:href="#shape" clip-rule="evenodd"/></clipPath></defs>');
 const sheen=reflections(style);
 const pile=surface(false,longPile,sheen,style);
 const edge=coat(d,longPile,tiny,sheen,style);
 const size=tiny?264:768;
 const layer=await sharp(Buffer.from(body+pile+edge+'</svg>'),{density:144}).resize(size)
  .composite([{input:Buffer.from(wrap(sheen.draw(),size)),blend:'atop'}]).png().toBuffer();
 const texture='<image width="124" height="124" xlink:href="data:image/png;base64,'+layer.toString('base64')+'"/>';
 const roll=curl?'<defs><filter id="softCurl"><feGaussianBlur stdDeviation=".58"/></filter></defs><g filter="url(#softCurl)">'+curl+'</g>':'';
 return wrap('<title>'+name+'</title><g id="body">'+texture+roll+'</g>'+face,512);
}

async function build(ids) {
 assert.deepEqual(roster.map(row=>row.id),['01-bear',...Object.keys(profiles)]);
 for(const id of ids)assert(furfurShapes[id],'Unknown character '+id);
 await fs.mkdir(out,{recursive:true});
 for(const row of roster) {
  if(ids.length&&!ids.includes(row.id))continue;
  const root=path.join(out,row.id);
  if(row.id==='01-bear'){
   for(const suffix of ['.svg','-small.svg',...images.map(([s])=>s+'.png')]){
    await fs.copyFile(path.join(approved,row.id+suffix),root+suffix);
   }
  } else {
   const master=await portrait(row,false), icon=await portrait(row,true);
   await fs.writeFile(root+'.svg',master);
   await fs.writeFile(root+'-small.svg',icon);
   for(const [suffix,n] of images) {
    await sharp(Buffer.from(suffix?icon:master)).resize(n,n).png().toFile(root+suffix+'.png');
   }
  }
  console.log('Rendered',row.id);
 }
 if(!ids.length)for(const file of ['manifest.json','roster.js'])await fs.copyFile(path.join(source,file),path.join(out,file));
 await sizeSheet();
}

async function sizeSheet(){
 const width=1000, panel=170, stride=70;
 const layers=[], labels=[];
 for(const [i,{id}] of roster.entries()){
  const base=path.join(out,id);
  const icon=await fs.readFile(base+'@2x.png');
  const hover=await sharp(base+'.png').resize(132).png().toBuffer();
  for(const offset of [0,panel]) {
   const x=111+i*stride;
   layers.push({input:icon,left:2*x-22,top:2*(offset+56)-22});
   layers.push({input:hover,left:2*x-66,top:2*(offset+116)-66});
   labels.push('<text x="'+x+'" y="'+(offset+26)+'" fill="'+(offset?'#665c71':'#c9c2d2')+'">'+id.slice(0,2)+'</text>');
  }
 }
 for(const y of [0,panel]){
  const fill=y?'#4c4357':'#ebe6f1';
  labels.push('<g fill="'+fill+'"><text x="46" y="'+(y+60)+'">22 pt</text><text x="46" y="'+(y+120)+'">66 pt</text></g>');
 }
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+(2*width)+'" height="'+(4*panel)+'" viewBox="0 0 '+width+' '+(2*panel)+'">'+
  '<rect width="100%" height="50%" fill="#09090b"/><rect y="50%" width="100%" height="50%" fill="#f8f6f4"/>'+
  '<g text-anchor="middle" font-family="Menlo,monospace" font-size="12">'+labels.join('')+'</g></svg>';
 await sharp(Buffer.from(svg)).composite(layers).png().toFile(path.join(out,'sizes@2x.png'));
}

module.exports={profiles,notches,furfurShapes,sourceSvg};
if(require.main===module)build(process.argv.slice(2)).catch(error=>{console.error(error);process.exitCode=1});
