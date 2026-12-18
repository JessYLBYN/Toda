// Build square, transparent chat/notch assets from the approved portrait layers.
const sharp=require('sharp'), fs=require('node:fs/promises'), path=require('node:path');
const {cast,layers}=require('./build_captain_cast.cjs');
const rig=require('./brave_motion.cjs')([]);
const festive=process.argv.includes('--christmas');
const root=path.resolve(__dirname,'../assets/notch'), out=path.join(root,festive?'captain-motion-christmas':'captain-motion-01');
const keys=['thinking','failure','waiting','running','sleeping','waking'];
// Pace and gesture amplitude: keep the same status vocabulary but give it personality.
const profiles=[[1.06,1.14],[1.1,1.12],[1,1],[1.08,.8],[1.16,1.2],
 [.86,.66],[.92,.84],[1.02,.73],[.96,.87],[1.09,1.03],
 [.89,.73],[.95,.83],[.78,.64],[.84,.76],[1.01,.98],
 [1.07,1.13],[1.12,1.18],[1.01,.94],[1.17,1.22],[.88,.98],
 [.8,.77],[.87,.83],[.81,.63],[.77,.72],[1.03,1.06],
 [1.18,1.15],[1.08,.94],[.84,.75],[1.08,1.12],[.94,.89]];
const side=160,origin=[-12,-15],fps=25,pad=5,full=side+2*pad;
const n=v=>Number(v.toFixed(3)),ink='#292525';
const group=(body,tf='',opacity=1)=>opacity<=.001?'':'<g transform="'+tf+'" opacity="'+n(opacity)+'">'+body+'</g>';
const stroke=(d,c=ink,w=3.6)=>'<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"/>';
const shift=(x,y)=>'translate('+n(x)+' '+n(y)+')';
const svg=(body,w,h,view)=>'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="'+view+'">'+body+'</svg>';
const pill=(x,y,r,c)=>'<circle cx="'+n(x)+'" cy="'+n(y)+'" r="'+r+'" fill="'+c+'"/>';
const fade=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
const portableImage=(buf,x,y,w,h)=>'<image x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="data:image/png;base64,'+buf.toString('base64')+'"/>';
async function curiousLayers(file){
 // Only this original is raster. Separate the actual ink from its locally sampled skin.
 const {data,info}=await sharp(file).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const unit=128/info.width, base=Buffer.from(data),result={base:'',brows:'',eyes:'',lip:'',nose:'',front:''};
 const patches=[['brows',155,248,72,36],['brows',293,225,70,40],['eyes',200,284,30,50],
  ['eyes',314,281,29,50],['lip',238,369,70,42]];
 for(const [key,x,y,w,h] of patches){
  const stencil=Buffer.alloc(w*h*4);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   const pos=((y+j)*info.width+x+i)*4, idx=(j*w+i)*4, u=(i+1)/(w+1);
   const skin=[0,1,2].map(k=>Math.round(data[pos-4*(i+1)+k]*(1-u)+data[pos+4*(w-i)+k]*u));
   if(data[pos]>skin[0]-5)continue;
   const alpha=Math.min(1,Math.max(0,(skin[0]-data[pos])/(skin[0]-39)));
   for(let k=0;k<3;k++){stencil[idx+k]=Math.min(255,Math.max(0,(data[pos+k]-(1-alpha)*skin[k])/alpha));base[pos+k]=skin[k]}
   stencil[idx+3]=Math.round(255*alpha);
  }
  const buf=await sharp(stencil,{raw:{width:w,height:h,channels:4}}).png().toBuffer();
  result[key]+=portableImage(buf,x*unit,y*unit,w*unit,h*unit);
 }
 result.base=portableImage(await sharp(base,{raw:info}).resize(192,192).png().toBuffer(),0,0,128,128);
 return result;
}
async function getEdges(file){
 const alpha=await sharp(file).resize(128,128).ensureAlpha().extractChannel(3).raw().toBuffer();
 return Array.from({length:128},(_,y)=>{
  let l=128,r=-1;for(let x=0;x<128;x++)if(alpha[y*128+x]>3){l=Math.min(l,x);r=x}
  return [l,r];
 });
}
function rail(edges,y0,y1,left=false){
 const span=edges.slice(Math.max(0,Math.floor(y0)-1),Math.min(128,Math.ceil(y1)+2));
 return left?Math.min(...span.map(q=>q[0]))-2:Math.max(...span.map(q=>q[1]))+2;
}
function draw(L,edges,index,i,t,p,amp){
 const cur=index===0, tilt=p.rot*amp, glance=p.look*amp, shut=p.closed, pinch=p.squeeze, eyeY=cur?77:76;
 const blink=Math.max(shut,pinch), brows=group(L.brows,shift(0,p.brow*.6+p.frown*.28)+' rotate('+n(-p.brow*.26)+' 64 63)');
 const eyes=group(L.eyes,shift(glance,p.up)+' translate(64 '+eyeY+') scale(1 '+n(1-.85*blink)+') translate(-64 '+(-eyeY)+')',1-blink);
 let closed='';
 for(const [x,sign] of [[cur?53:48,1],[80,-1]]){
  closed+=group(stroke('M'+(x-4)+' '+eyeY+'q4 4.4 8 0'),shift(glance,p.up),shut);
  closed+=group(stroke('M'+(x-3*sign)+' '+(eyeY-3.3)+'l'+(5*sign)+' 3.3 '+(-5*sign)+' 3.3'),shift(glance,p.up),pinch);
 }
 const lips=group(L.lip,'',1-p.mouth)+group('<ellipse cx="'+(cur?68:65)+'" cy="99" rx="3.6" ry="4.2" fill="'+ink+'"/>','',p.mouth);
 const head=L.base+brows+eyes+closed+L.nose+lips+L.front;
 let cues='';
 // Limit the clearance to a few artwork units; anchor to the occupied rows, not the full head box.
 if(i===0&&p.dots){const x=rail(edges,18,32)+6;
  for(let j=0;j<3;j++)cues+=group(pill(x+j*5.7,28-j*3.2,2.1,'#6699D4'),'',p.dots*fade((t-.58-j*.25)/.24));
 }
 if(i===1&&p.cross){const x=rail(edges,21,34)+9;cues=group(stroke('M-3.5-3.5l7 7m0-7-7 7','#D95854',2.8),shift(x,27)+' scale('+n(.85+.15*p.cross)+')',p.cross)}
 if(i===2&&p.clock){const x=rail(edges,18,34)+10;cues=group(stroke('M0-5a5 5 0 1 1-.01 0Z','#B39453',2)+group(stroke('M0-3v3l2 1','#B39453',1.6),'rotate('+n(p.angle)+')'),shift(x,26),p.clock)}
 if(i===3&&p.dash){const x=rail(edges,20,32,true)-5;cues=group(stroke('M-7 0h7m-9 5h6','#269D9B',2.7),shift(x-p.dash,24),p.dash)}
 if(i===4&&p.z){const x=rail(edges,12,39)+5;
  for(let j=0;j<2;j++){const u=((t/1.74+j*.5)%1+1)%1;cues+=group(stroke('M0 0h5.5L0 6h5.5','#9987C7',2.2),shift(x+2*u,33-18*u)+' scale('+n(.7+.36*u)+')',p.z*Math.sin(Math.PI*u)**.8)}
 }
 if(i===5&&p.sun){const x=rail(edges,17,35)+10;cues=group(stroke('M-4 1l-2 4m6-8 1-5m4 8 4-3','#D39B3B',2.5),shift(x,27),p.sun)}
 const tf=shift(p.x*amp,p.y*amp)+' translate(64 94) rotate('+n(tilt)+') scale('+n(1+p.squash*amp)+' '+n(1-p.squash*amp)+') translate(-64 -94)';
 return [group(head,tf),group(cues,tf)];
}
// Render both layers in one raster pass; verify margins and alpha separation before compositing.
async function raster(pair){
 const panel=(body,x)=>'<svg x="'+x+'" width="'+full+'" height="'+full+'" viewBox="'+[origin[0]-pad,origin[1]-pad,full,full].join(' ')+'">'+body+'</svg>';
 const raw=await sharp(Buffer.from(svg(panel(pair[0],0)+panel(pair[1],full),full*2,full,'0 0 '+(full*2)+' '+full))).ensureAlpha().raw().toBuffer();
 const result=Buffer.alloc(side*side*4);let overflow=0,overlap=0;
 for(let y=0;y<full;y++){for(let x=0;x<full;x++){
  const a=(y*full*2+x)*4,b=a+full*4,ha=raw[a+3],ca=raw[b+3];
  if(!ha&&!ca)continue;
  if(x<pad||y<pad||x>=side+pad||y>=side+pad){overflow=Math.max(overflow,ha,ca);continue}
  if(ha>8&&ca>8)overlap++;
  const src=ca>ha?b:a,d=((y-pad)*side+x-pad)*4;
  result.writeUInt32LE(raw.readUInt32LE(src),d);
 }}
 if(overflow>8||overlap)throw Error('square crop/overlap: '+overflow+'/'+overlap);
 // Check downsampled alpha masks too: tiny diagonal gaps can vanish in the notch.
 const tile=await sharp(raw,{raw:{width:full*2,height:full,channels:4}})
  .extract({left:pad,top:pad,width:side,height:side}).resize(22,22).extractChannel(3).raw().toBuffer();
 const mark=await sharp(raw,{raw:{width:full*2,height:full,channels:4}})
  .extract({left:full+pad,top:pad,width:side,height:side}).resize(22,22).extractChannel(3).raw().toBuffer();
 for(let k=0;k<tile.length;k++)if(tile[k]>32&&mark[k]>32)throw Error('head/cue share a visible 22px pixel');
 return result;
}
function descriptor(row,index){
 const id=String(index+1).padStart(2,'0')+'-'+row[1];
 return {id,name:row[0],trait:row[2],files:keys.map((state,i)=>({
  state,label:rig.states[i],durationMs:Math.round((i===4?2.7:rig.durations[i])*fps/profiles[index][0])*1000/fps
 }))};
}
async function buildOne(row,index,fit=1){
 const id=String(index+1).padStart(2,'0')+'-'+row[1],home=path.join(out,id);
 await fs.mkdir(home,{recursive:true});
 const portrait=path.join(root,'captains-round-01',id+'.png'),L=index?layers(row):await curiousLayers(portrait);
 const still=path.join(home,'portrait.png');
 if(festive){
  const {clip,hat,cover}=require('./christmas_hat.cjs')(index);
  const original=portableImage(await fs.readFile(portrait),0,0,128,128);
  await sharp(Buffer.from(svg(clip+cover(original)+hat,512,512,'0 0 128 128'))).png().toFile(still);
  L.base=clip+cover(L.base);
  L.front=cover(L.front)+hat;
 }else await sharp(portrait).resize(160,160).png().toFile(still);
 const edges=await getEdges(festive?still:portrait);
 const [speed,amp]=profiles[index],files=[];
 for(let i=0;i<keys.length;i++){
  // Sleep is a sustained breathing cycle; waking eases back into its starting pose for standalone looping.
  const length=i===4?2.7:rig.durations[i],count=Math.round(length*fps/speed), frames=[];
  for(let f=0;f<count;f++){
   const phase=f/count,time=i===4?3.6+.9+length*phase:length*phase;
   const s=rig.sample(time,i);
   if(i===4)s.t=phase*3.48; // An integer number of floating Z cycles.
   if(i===2)s.p.angle=phase*360;
   try {
    let pair=draw(L,edges,index,i,s.t,s.p,amp);
    if(fit<1)pair=pair.map(layer=>group(layer,'translate(65 64) scale('+fit+') translate(-65 -64)'));
    frames.push(await raster(pair));
   } catch(e){
    // One uniform fit for every state, never resize an individual frame.
    if(/^square crop\/overlap: [1-9]\d*\/0$/.test(e.message)&&fit>.90)return buildOne(row,index,n(fit-.035));
    throw Error(id+' '+keys[i]+' '+f+' '+e.message);
   }
  }
  const pixels=Buffer.concat(frames), raw={width:side,height:side*count,channels:4,pageHeight:side};
  const delay=Array(count).fill(1000/fps),base=path.join(home,keys[i]);
  await sharp(pixels,{raw}).gif({delay,loop:0,effort:2,colours:96,dither:0}).toFile(base+'.gif');
  await sharp(pixels,{raw}).webp({lossless:true,effort:1,delay,loop:0}).toFile(base+'.webp');
  files.push({state:keys[i],label:rig.states[i],durationMs:count*1000/fps});
 }
 console.log(id+' · six states checked');
 return {id,name:row[0],trait:row[2],files};
}
async function main(){
 await fs.mkdir(out,{recursive:true});
 const records=[];
 const start=process.argv.includes('--names-only')?cast.length+1:Number(process.argv.slice(2).find(a=>/^\d+$/.test(a))||1);
 for(const [i,row] of cast.entries()){
  if(i+1>=start){records.push(await buildOne(row,i));continue}
  const record=descriptor(row,i);
  for(const {state} of record.files)for(const ext of ['gif','webp'])await fs.access(path.join(out,record.id,state+'.'+ext));
  records.push(record);
 }
 await fs.writeFile(path.join(out,'manifest.json'),JSON.stringify({side,notchSize:22,fps,characters:records},null,2));
 let template=await fs.readFile(path.join(__dirname,'cast_motion_player.html'),'utf8');
 if(festive)template=template.replaceAll('小队长 · 动态图鉴','小队长 · 圣诞动态图鉴');
 await fs.writeFile(path.join(out,'index.html'),template.replace('/* CAST_DATA */[]',JSON.stringify(records)));
}
module.exports={curiousLayers,profiles};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
