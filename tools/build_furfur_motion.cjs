// Reuse the approved Nova renderer and WebP encoding path. Nova's sample is read only.
const fs=require('node:fs/promises');
const assert=require('node:assert/strict');
const path=require('node:path');
const sharp=require('sharp');
const {player,root}=require('./check_furfur_motion.cjs');
const {sync,portraits,roster}=require('./furfur_motion_data.cjs');
const {exportState}=require('./build_furfur_nova.cjs');
const out=path.resolve(__dirname,'../output');
const read=file=>fs.readFile(path.join(root,file),'utf8');
const folder=id=>id==='12-bubbles'?'nova':id;
const save=(file,data)=>fs.writeFile(file,JSON.stringify(data,null,2)+'\n');
// The signed-off static cast stays intact. Omit its optional mouth layer
// only in the animation pack's fallback, preserving the fur and eye anchors.
async function portrait(id,dir){
  const source=path.join(portraits,id),dest=path.join(dir,'portrait.png');
  const svg=await fs.readFile(source+'.svg','utf8');
  const eyesOnly=svg.replace(/<g id="mouth">[\s\S]*?<\/g>/,'<g id="mouth"></g>');
  if(svg===eyesOnly)return fs.copyFile(source+'.png',dest);
  await sharp(Buffer.from(eyesOnly)).resize(512,512).png().toFile(dest);
}
async function exportBatch(page,cast,states,ids){
  for(const r of cast){
    if(r.kind==='bubbles'||!ids.includes(r.id))continue;
    const dir=path.join(root,r.id),files=[];
    await fs.mkdir(dir,{recursive:true});
    console.log('Drawing',r.id);
    for(const [key,s] of Object.entries(states)){
      // Show the first full takeoff, regardless of how many hops are in a loop.
      const poster=key==='running'?.36/r.cycles:s.poster;
      files.push(await exportState(page,key,{...s,poster},dir,r.id));
    }
    await portrait(r.id,dir);
    await save(path.join(dir,'manifest.json'),{skin:'Furfur',id:r.id,name:r.nickname||r.name,
      source:'../ensemble.js',side:512,fps:30,notchSize:22,hoverSize:66,files});
    console.log('Ready',r.id);
  }
}
async function packageManifest(){
  const characters=[];
  for(const {id,name,trait,flavour} of roster){
    const dir=folder(id),m=JSON.parse(await read(dir+'/manifest.json'));
    assert.equal(m.id,id);assert.equal(m.files.length,6);
    const states={};
    for(const {state,label,durationMs,play,frames,file} of m.files){
      const url=dir+'/'+file;
      await fs.access(path.join(root,url));
      states[state]={label,durationMs,play,frames,file:url,still:dir+'/'+state+'-still.png'};
    }
    characters.push({id,name,trait,flavour,nickname:m.name===name?'':m.name,portrait:dir+'/portrait.png',states});
  }
  await save(path.join(root,'manifest.json'),{skin:'Furfur',side:512,fps:30,notchSize:22,hoverSize:66,
    scripts:['nova/nova.js','cast.js','ensemble.js'],characters});
}
async function offline(){
  let html=await read('index.html');
  for(const file of ['nova/nova.js','cast.js','ensemble.js']){
    const code=await read(file);
    html=html.replace('<script src="'+file+'"></script>',()=>'<script>\n'+code+'\n</script>');
  }
  assert(!html.includes('<script src='));
  await fs.mkdir(out,{recursive:true});
  await fs.writeFile(path.join(out,'Furfur-Motion.html'),html);
}
async function main(args){
  if(args.includes('--offline'))return offline();
  if(args.includes('--manifest'))return packageManifest();
  await sync();
  const all=roster.map(r=>r.id).filter(id=>folder(id)!=='nova');
  const ids=args.length?args:all;
  ids.forEach(id=>assert(all.includes(id),'Unknown or reserved ID '+id));
  const jobs=Math.min(3,ids.length);
  await Promise.all(Array.from({length:jobs},(_,j)=>player((page,cast,states)=>
    exportBatch(page,cast,states,ids.filter((_,i)=>i%jobs===j)))));
  if(!args.length){await packageManifest();await offline()}
}
main(process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1});
