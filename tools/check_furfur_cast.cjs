const fs=require('node:fs/promises');
const assert=require('node:assert/strict');
const path=require('node:path');
const sharp=require('sharp');
const {sourceSvg}=require('./build_furfur_cast.cjs');
const drafts=path.resolve(__dirname,'../assets/notch/gummy-captains/drafts');
const out=path.join(drafts,'cast-10-furfur');
const source=path.join(drafts,'cast-09-geometry');
const sample=path.join(drafts,'furfur-01-bear','fluff-sheen');
const roster=require(path.join(out,'manifest.json'));
const face=svg=>svg.slice(svg.indexOf('<g id="face"'),svg.indexOf('</svg>')).trim();
const alpha=svg=>sharp(Buffer.from(svg)).extractChannel('alpha').raw().toBuffer();

async function verify(){
 assert.deepEqual(roster,require(path.join(source,'manifest.json')));
 assert.equal(new Set(roster.map(r=>r.id)).size,13);
 assert(!roster.some(r=>r.id.startsWith('04-')));
 for(const suffix of ['.svg','-small.svg','.png','@1x.png','@2x.png']){
  const name='01-bear'+suffix;
  assert((await fs.readFile(path.join(out,name))).equals(await fs.readFile(path.join(sample,name))),name+' changed');
 }
 for (const {id} of roster) {
  const base=path.join(out,id);
  const masters=[];
  for(const suffix of ['.svg','-small.svg']){
   const svg=await fs.readFile(base+suffix,'utf8');
   const before=await sourceSvg(id,suffix==='-small.svg');
   masters.push(svg);
   for(const key of ['body','face','left-eye','right-eye','mouth'])assert(svg.includes('id="'+key+'"'),id+' '+key);
   assert(face(svg)===face(before),id+' face changed');
   if(id==='14-licorice')assert(svg.includes(before.match(/<path id="curl"[^>]+\/>/)[0]),'curl changed');
   const body=svg.slice(0,svg.indexOf('<g id="face"'))+'</svg>';
   const eyes=svg.slice(0,svg.indexOf('<g id="body"'))+face(svg)+'</svg>';
   const [mask,expression]=await Promise.all([alpha(body),alpha(eyes)]);
   assert(expression.some(a=>a>240),id+' empty face');
   assert(!expression.some((a,i)=>a>32 && mask[i]<240),id+' face crosses outline');
   const old=await alpha(before);
   for(let i=0;i<mask.length;i++){
    if(old[i]>245 && mask[i]<220)throw Error(id+' lost solid area at pixel '+i);
   }
  }
  for(const [suffix,n] of [['',512],['@1x',22],['@2x',44]]){
   const {data,info}=await sharp(base+suffix+'.png').raw().toBuffer({resolveWithObject:true});
   assert.deepEqual([info.width,info.height,info.channels],[n,n,4]);
   const expected=await sharp(Buffer.from(masters[suffix?1:0])).resize(n,n).raw().toBuffer();
   assert(data.equals(expected),id+suffix+' differs from its SVG');
   const a=(x,y)=>data[4*(x+y*n)+3];
   assert.equal(a(0,0)+a(0,n-1)+a(n-1,0)+a(n-1,n-1),0);
   // Downsampling can leave a subpixel fringe. The master must have a fully clear border.
   for(let i=0;i<n;i++)assert(Math.max(a(i,0),a(i,n-1),a(0,i),a(n-1,i))<=(n===512?0:31),id+' cropped at '+n);
   if(id==='02-ring'){
    const center=Math.floor(n*52/124);
    assert.equal(a(center,center),0,'opaque ring at '+n);
    assert(a(Math.floor(n*.49),Math.floor(n*.83))>235,'missing lower rim');
   }
   if(id==='08-rainbow'){
    const at=(x,y)=>a(Math.floor(n*x),Math.floor(n*y));
    assert(at(.5,.28)>220&&at(.22,.72)>220&&at(.78,.72)>220,'missing arch at '+n);
    for(let y=Math.floor(n*.63);y<n;y++)assert.equal(a(Math.floor(n/2),y),0,'blocked doorway at '+n);
    const warm=x=>{const i=4*(Math.floor(n*x)+n*Math.floor(n*.7));return data[i]-data[i+2]};
    assert(warm(.22)>60&&warm(.78)<-60,'missing warm to cool gradient at '+n);
   }
  }
 }
 console.log('OK: 13 stable IDs, 5 unchanged sample files, 26 layered SVGs, 39 matching transparent PNGs. Faces, curl, ring hole, arch, gradient, margins and corners checked.');
}
verify().catch(error=>{console.error(error);process.exitCode=1});
