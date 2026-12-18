const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const dir = path.resolve(__dirname,'../assets/notch/gummy-captains/drafts/cast-09-geometry');
const roster = require(path.join(dir,'manifest.json'));
const previous = require(path.join(dir,'../cast-07-expressions/manifest.json'));

async function alpha(svg) {
 return sharp(Buffer.from(svg)).extractChannel('alpha').raw().toBuffer();
}

async function verify() {
 assert.deepEqual(roster,previous);
 assert.equal(new Set(roster.map(r=>r.id)).size,13);
 assert(!roster.some(r=>r.id==='04-cherries'));
 for(const {id} of roster) {
  const bodies = new Map();
  for(const variant of ['','wide']){
   const base=path.join(dir,variant,id);
   for(const suffix of ['','-small']){
    const svg=await fs.readFile(base+suffix+'.svg','utf8');
    for(const key of ['body','shape','face','left-eye','right-eye','mouth'])assert(svg.includes('id="'+key+'"'),id+' '+key);
    const body=svg.replace(/<g id="face"[\s\S]*<\/svg>/,'</svg>');
    if (variant) assert.equal(body,bodies.get(suffix),id+' mismatched outlines');
    else bodies.set(suffix,body);
    const face=svg.replace(/<g id="body"[\s\S]*?<g id="face"/,'<g id="face"');
    const [outline,features]=await Promise.all([alpha(body),alpha(face)]);
    assert(features.some(a=>a>240),id+' blank face');
    assert(!features.some((a,i)=>a>32 && outline[i]<240),id+' '+variant+suffix+' face crosses outline');
    const center=outline[215*512+212];
    if(id==='02-ring')assert.equal(center,0,'ring opening');
   }
   for(const [suffix,n] of [['',512],['@1x',22],['@2x',44]]) {
    const {data,info}=await sharp(base+suffix+'.png').raw().toBuffer({resolveWithObject:true});
    assert.deepEqual([info.width,info.height,info.channels],[n,n,4]);
    const px=(x,y)=>data[4*(y*n+x)+3];
    assert.equal(px(0,0)+px(n-1,0)+px(0,n-1)+px(n-1,n-1),0);
    for(let i=0;i<n;i++)assert(Math.max(px(i,0),px(i,n-1),px(0,i),px(n-1,i))<32,id+' clipped edge at '+n);
   }
  }
 }
 console.log('Verified 13 stable IDs, matching bodies, 52 layered SVGs and 78 transparent PNGs.');
}
verify().catch(e=>{console.error(e);process.exitCode=1});
