// Scan the two painted layers independently, with overscan to detect clipped marks.
const sharp=require('sharp'), assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process'), path=require('node:path');
const parts=JSON.parse(execFileSync('python3',['-c',
 'import sys,json,xml.etree.ElementTree as E; E.register_namespace("","http://www.w3.org/2000/svg"); print(json.dumps([E.tostring(x,encoding="unicode") for x in E.parse(sys.argv[1]).getroot()]))',
 path.resolve(__dirname,'../assets/notch/captains-round-01/03-brave.svg')],{encoding:'utf8'}));
const rig=require('./brave_motion.cjs')(parts);
async function bounds(frame,hide){
 const body='<svg xmlns="http://www.w3.org/2000/svg" width="208" height="164" viewBox="-24 -10 208 164"><style>g[data-layer="'+hide+'"]{display:none}</style>'+frame+'</svg>';
 const alpha=await sharp(Buffer.from(body)).ensureAlpha().extractChannel(3).raw().toBuffer();
 let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
 const rows=[];
 for(let i=0;i<alpha.length;i++)if(alpha[i]>2){
  const x=i%208-24,y=Math.floor(i/208)-10;
  l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
  const row=rows[y+10]??={y,l:x,r:x};row.r=x;
 }
 return {l,r,t,b,rows:rows.filter(Boolean)};
}
(async()=>{
 const gaps=rig.states.map(()=>[]);
 for(let f=0;f<Math.round(rig.total*60);f++){
  const s=rig.sample(f/60),svg=rig.drawing(s),c=await bounds(svg,'head');
  if(!Number.isFinite(c.l))continue;
  const h=await bounds(svg,'cues');
  assert(c.l>=-12&&c.r<172&&c.t>=2&&c.b<140,'cue clipped');
  let gap2=Infinity;
  for(const a of c.rows)for(const b of h.rows){
   const dx=Math.max(0,s.i===3?b.l-a.r-1:a.l-b.r-1);
   const dy=Math.max(0,Math.abs(a.y-b.y)-1);
   gap2=Math.min(gap2,dx*dx+dy*dy);
  }
  gaps[s.i].push(Math.sqrt(gap2)*22/138);
 }
 for(const [i,g] of gaps.entries()){
  assert(g.length);g.sort((a,b)=>a-b);
  assert(g[0]>=2.65 && g.at(-1)<=3.35,rig.states[i]+' outside 3px contour tolerance');
  console.log(rig.states[i], [g[0],g[Math.floor(g.length/2)],g.at(-1)].map(x=>x.toFixed(2)));
 }
})().catch(e=>{console.error(e);process.exitCode=1});
