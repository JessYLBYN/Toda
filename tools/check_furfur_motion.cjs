// Check the live renderer offscreen. The 30 fps samples match the WebP exporter.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const path=require('node:path');
const {root,roster}=require('./furfur_motion_data.cjs');
const {makeWash}=require('./furfur_wash.cjs');
async function player(task){
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const page=await browser.newPage();
    for(const file of ['nova/nova.js','cast.js','ensemble.js'])await page.addScriptTag({path:path.join(root,file)});
    const {cast,states}=await page.evaluate(()=>({cast:FurfurMotion.cast,states:FurfurMotion.states}));
    assert.deepEqual(cast.map(r=>r.id),roster.map(r=>r.id));
    assert.equal(cast.length,13);assert.equal(Object.keys(states).length,6);
    await task(page,cast,states);
  }finally{await browser.close()}
}
// Check pigment continuity in local coordinates, before movement and fur.
function verifyWash(colors){
  const n=124,paint=makeWash(n,colors),frames=207;
  let prior=new Uint8ClampedArray(n*n*4),next=prior.slice(),change=0,edge=0;
  for(let i=0;i<=frames;i++){
    paint((1-Math.cos(2*Math.PI*i/frames))/2,next);
    for(let k=0;k<next.length;k++){
      if(i)change=Math.max(change,Math.abs(next[k]-prior[k]));
      if(k%(4*n)>=4)edge=Math.max(edge,Math.abs(next[k]-next[k-4]));
      if(k>=4*n)edge=Math.max(edge,Math.abs(next[k]-next[k-4*n]));
    }
    [prior,next]=[next,prior];
  }
  assert(change<=7&&edge<=12,'abrupt change in the watercolour wash');
  console.log('Wash peak channel changes per frame / per pixel',change,edge);
}
// Measure the rendered shapes independently of the animation parameters.
async function verifyStrideAndHops(page,id){
  const frames=await page.evaluate(id=>{
    const n=144,cv=document.createElement('canvas');
    cv.width=cv.height=n;
    const c=cv.getContext('2d',{willReadFrequently:true});
    return Array.from({length:100},(_,i)=>{
      FurfurMotion.render(c,id,'running',FurfurMotion.states.running.ms*i/100,{layer:'body'});
      const data=c.getImageData(0,0,n,n).data;
      let left=n,right=0,top=n,l=0,r=0,warmX=0,weight=0;
      for(let j=0;j<n*n;j++){
        const k=j*4,x=j%n,y=Math.floor(j/n);
        if(data[k+3]<210)continue;
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);
        if(x<n/2)l=Math.max(l,y);else r=Math.max(r,y);
        const warmth=Math.max(0,data[k]-data[k+2]-5);
        warmX+=x*warmth;weight+=warmth;
      }
      return {left,right,top,bottom:Math.max(l,r),tilt:Math.sign(l-r),peach:warmX/weight};
    });
  },id);
  if(id==='03-worm'){
    const heights=frames.map(f=>f.bottom);
    assert(Math.max(...heights)-Math.min(...heights)<5,'worm leaves the ground');
    for(const i of [0,33,67]){
      const start=frames[i],reach=frames[i+14],gather=frames[i+29];
      assert(reach.right>start.right+7&&reach.left<gather.left-5,'missing forward stride');
      assert(reach.top>start.top+12&&reach.top>gather.top+12,'missing arch of back');
    }
  }else{
    const peaks=frames.filter((f,i)=>f.top<16&&frames[i-1].top>=16);
    assert.deepEqual(peaks.map(f=>f.tilt),[1,1,-1,-1],'expected two left hops then two right hops');
    const x=i=>frames[i].peach;
    assert(x(0)<45&&x(50)>99,'peach wash must cross the arch');
    // Compare within each lean. Switching feet also shifts the entire arch.
    for(const i of [10,20,30])assert(x(i)<x(i+10)&&x(100-i)<x(90-i),'gradient should reverse');
  }
}
async function verify(page,cast,states){
  const ids=process.argv.slice(2);
  let failures=0,frames=0;
  const sizes=(process.env.SIZES||'512,238,66,44,22').split(',').map(Number);
  const stride=Number(process.env.STEP||1);
  for(const {id,colors,wash} of cast){
    if(ids.length&&!ids.includes(id))continue;
    if(wash)verifyWash(colors);
    if(id==='03-worm'||id==='08-rainbow')await verifyStrideAndHops(page,id);
    const report=await page.evaluate(({id,sizes,stride})=>{
      const {states,render}=FurfurMotion;
      const issues={};
      // Count connected marks on the isolated face layer, never on the fur.
      // The only extra eyes belong to Nova's two airborne companions.
      function eyeCount(data,n){
        let count=0;
        const offsets=[-n-1,-n,-n+1,-1,1,n-1,n,n+1];
        for(let i=3;i<data.length;i+=4){
          if(data[i]<=32)continue;
          const stack=[i];data[i]=0;
          let area=0;
          while(stack.length){
            const p=stack.pop();area++;
            for(const d of offsets){
              const j=p+d*4;
              if(data[j]>32){stack.push(j);data[j]=0}
            }
          }
          if(area>3)count++;
        }
        return count;
      }
      let frames=0;
      for(const size of sizes){
        const pad=Math.ceil(size/12),n=size+pad*2;
        const cv=document.createElement('canvas');cv.width=cv.height=n;
        const c=cv.getContext('2d',{willReadFrequently:true});
        const get=(key,ms,layer='all')=>{
          render(c,id,key,ms,{layer,pad,size,preview:size===238});
          return c.getImageData(0,0,n,n).data;
        };
        for(const [key,s] of Object.entries(states)){
          const fail=(label,ms)=>{issues[label+' '+key+' '+size]??=Math.round(ms)};
          const count=s.ms*30/1000;
          const a=get(key,s.ms),b=get(s.once?'thinking':key,0);
          if(!a.every((v,i)=>v===b[i]))fail('seam',s.ms);
          if(s.once){
            const rest=get('sleeping',0);
            if(!get(key,0).every((v,i)=>v===rest[i]))fail('sleep seam',0);
          }
          let hasCue=false;
          for(let f=0;f<count;f+=stride){
            const ms=s.once?f*s.ms/(count-1):1000*f/30;
            const body=get(key,ms,'body'),eyes=get(key,ms,'face'),cue=get(key,ms,'cues');
            let solid=0,face=0,mark=0,edge=n;
            for(let i=3;i<body.length;i+=4){
              const a=body[i],b=eyes[i],d=cue[i];
              if(!(a||b||d))continue;
              if(a>32&&d>32)fail('overlap',ms);
              if(b>32&&a<(size<100?140:238))fail('detached face',ms);
              if(a>128)solid++;
              if(b>32)face++;
              if(d>32)mark++;
              if(Math.max(a,b,d)>8){
                const k=i>>2,x=k%n,y=(k/n)|0;
                edge=Math.min(edge,x,y,n-1-x,n-1-y);
              }
            }
            if(edge<pad)fail('clipped',ms);
            if(solid<size*size*.105||!face)fail('missing',ms);
            if(size===512){
              const marks=eyeCount(eyes,n);
              const split=id==='12-bubbles'&&key==='running'&&f%69>=17&&f%69<=41;
              if(marks!==2&&!(split&&marks===6))fail('unexpected facial marks '+marks,ms);
              if(split&&f%69>=24&&f%69<=34&&marks!==6)fail('missing satellite eyes',ms);
            }
            if(mark)hasCue=true;
            if(key==='running'&&mark)fail('unexpected marks',ms);
            if(id==='02-ring'&&size>=44){
              // Flood the transparent exterior. The remaining void must stay open.
              const seen=new Uint8Array(n*n),q=new Int32Array(n*n);
              let end=1,hole=0;seen[0]=1;
              for(let j=0;j<end;j++){
                const x=q[j];
                for(const y of [x-n,x+n,x-1,x+1]){
                  if(y>=0&&y<seen.length&&!seen[y]&&body[y*4+3]<128){q[end++]=y;seen[y]=1}
                }
              }
              for(let j=0;j<seen.length;j++)if(!seen[j]&&body[j*4+3]<128)hole++;
              if(hole<size*size*.017)fail('closed hole',ms);
            }
            frames++;
          }
          if(!hasCue&&key!=='running')fail('no cue',0);
        }
      }
      return {issues,frames};
    },{id,sizes,stride});
    console.log(id,report.frames,JSON.stringify(report.issues));
    failures+=Object.keys(report.issues).length;
    frames+=report.frames;
  }
  console.log('Samples',frames,'issues',failures);assert.equal(failures,0);
}
if(require.main===module)player(verify).catch(e=>{console.error(e);process.exitCode=1});
module.exports={player,root};
