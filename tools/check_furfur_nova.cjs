// Run the real Canvas renderer in an isolated browser with an oversized viewport.
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../assets/notch/gummy-captains/furfur-motion-01/nova');
const fps=30;
async function withNova(task){
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const page=await browser.newPage();
    await page.addScriptTag({path:path.join(root,'nova.js')});
    const states=await page.evaluate(()=>FurfurNova.states);
    assert.deepEqual(Object.keys(states),['thinking','failure','waiting','running','sleeping','waking']);
    await task(page,states);
  }finally{await browser.close()}
}

async function verify(page,states) {
  const problems=[];
  for(const [key,state] of Object.entries(states)){
    const result=await page.evaluate(({key,state,fps})=>{
      const {render}=FurfurNova;
      const count=state.ms*fps/1000, faults={}, ranges=[], ns=[512,66,44,22];
      const canvas=n=>{
        const cv=document.createElement('canvas');
        cv.width=cv.height=n;
        return cv.getContext('2d',{willReadFrequently:true});
      };
      function islands(data,n){
        const seen=new Uint8Array(n*n);
        let groups=0;
        for(let i=0;i<seen.length;i++){
          if(seen[i]||data[4*i+3]<127) continue;
          const todo=[i];seen[i]=1;
          let area=0;
          while(todo.length){
            const j=todo.pop();area++;
            for(const d of [-1,1,n,-n]){
              const k=j+d;
              if(!seen[k]&&data[k*4+3]>=127){seen[k]=1;todo.push(k)}
            }
          }
          if(area>n*n*.02) groups++;
        }
        return groups;
      }
      // Fully opaque body tiles only. Averaging removes fine fur, then a second
      // difference rejects smooth gradients but catches a hard internal seam.
      function interiorStep(data,n){
        const stride=8, cols=n/stride;
        const rgb=new Float32Array(cols*cols*3).fill(NaN);
        const start=n/2-128,end=n/2+128;
        for(let y=start;y<end;y+=stride){
          tile:for(let x=start;x<end;x+=stride){
            let r=0,g=0,b=0;
            for(let j=y;j<y+stride;j++){
              let p=(j*n+x)*4;
              for(let i=0;i<stride;i++,p+=4){
                if(data[p+3]<250)continue tile;
                r+=data[p];g+=data[p+1];b+=data[p+2];
              }
            }
            const k=(y*cols+x)/stride*3;
            rgb[k]=r;rgb[k+1]=g;rgb[k+2]=b;
          }
        }
        let worst=0;
        for(const d of [3,cols*3]){
          for(let i=d;i<rgb.length-d;i++){
            const jump=Math.abs(rgb[i]-(rgb[i-d]+rgb[i+d])/2);
            if(jump>worst)worst=jump;
          }
        }
        return worst/(stride*stride);
      }
      const issue=(str,ms)=>{faults[str]??=Math.round(ms)};
      for(const size of ns){
        const pad=Math.ceil(size/16),n=size+2*pad,c=canvas(n);
        const get=(layer,ms)=>{
          render(c,key,ms,{size,pad,layer});
          return c.getImageData(0,0,n,n).data;
        };
        let joined=0,split=0,minSpace=n;
        for(let f=0;f<count;f++){
          const ms=state.once?state.ms*f/(count-1):1000*f/fps;
          const body=get('body',ms),cue=get('cues',ms),eyes=get('face',ms);
          if(size===512){
            // During the coral fade the centre is especially smooth. A second
            // coat on each lobe produces 14–20 levels of contrast here.
            const recovering=key==='failure'&&ms>=1250&&ms<=1600;
            if(interiorStep(body,n)>(recovering?12:21))issue('internal colour seam',ms);
          }
          for(let i=3;i<body.length;i+=4){
            const a=body[i],b=cue[i],e=eyes[i];
            if(!(a||b||e))continue;
            if(a>32&&b>32)issue('overlap '+size,ms);
            if(b>128 && (key==='waiting'||key==='waking') && cue[i-1]<cue[i-3]+40)
              issue('off-palette cue '+size,ms);
            if(e>32&&a<(size<100?140:238))issue('detached face '+size,ms);
            const index=i>>2,x=index%n,y=(index/n)|0;
            if(Math.max(a,b,e)>8)minSpace=Math.min(minSpace,x,y,n-1-x,n-1-y);
            if((x<pad||y<pad||x>=size+pad||y>=size+pad)&&Math.max(a,b,e)>8)issue('clipped '+size,ms);
          }
          if(key==='running'&&[22,66].includes(size)){
            const nc=islands(body,n);
            if(nc===1)joined++;
            if(nc===3)split++;
            const u=f%69;
            if(u>=24&&u<=34&&nc!==3)issue('not three balls '+size,ms);
            if(u===0&&nc!==1)issue('not rejoined '+size,ms);
          }
        }
        const final=state.once?get('all',state.ms):get('all',0);
        const target=state.once?'thinking':key;
        render(c,target,state.once?0:state.ms,{size,pad});
        const next=c.getImageData(0,0,n,n).data;
        if(!final.every((v,i)=>v===next[i]))issue('seam '+size,state.ms);
        if(key==='waking'){
          const first=get('all',0);
          render(c,'sleeping',0,{size,pad});
          const start=c.getImageData(0,0,n,n).data;
          if(!first.every((v,i)=>v===start[i]))issue('wake start '+size,0);
        }
        ranges.push([size,minSpace-pad,joined,split]);
      }
      return {count,faults,ranges};
    },{key,state,fps});
    console.log(key,JSON.stringify(result));
    if(Object.keys(result.faults).length)problems.push(key);
  }
  assert.equal(problems.length,0,'Inspect '+problems.join(', '));
}

if(require.main===module)withNova(verify).catch(e=>{console.error(e);process.exitCode=1});
module.exports={root,fps,withNova};

