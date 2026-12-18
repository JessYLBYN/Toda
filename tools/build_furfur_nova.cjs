// Export the same procedural renderer the live preview runs. No image inputs.
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {execFileSync}=require('node:child_process');
const sharp=require('sharp');
const {root,fps,withNova}=require('./check_furfur_nova.cjs');
const assert=require('node:assert/strict');
const side=512;

async function exportState(page,key,state,dir=root,id=null){
  const count=state.ms*fps/1000,frames=[],delays=[];
  for(let first=0;first<count;first+=8){
    const batch=await page.evaluate(({first,key,state,count,side,fps,id})=>{
      const cv=document.createElement('canvas');
      cv.width=cv.height=side;
      const c=cv.getContext('2d',{willReadFrequently:true});
      const frames=[];
      for(let i=first;i<Math.min(first+8,count);i++){
        const time=state.once?i*state.ms/(count-1):i*1000/fps;
        if(id)FurfurMotion.render(c,id,key,time);
        else FurfurNova.render(c,key,time);
        frames.push(cv.toDataURL().split(',')[1]);
      }
      return frames;
    },{first,key,state,count,side,fps,id});
    for(const png of batch){
      const i=frames.length;
      frames.push(await sharp(Buffer.from(png,'base64')).raw().toBuffer());
      delays.push(Math.round((i+1)*1000/fps)-Math.round(i*1000/fps));
    }
  }
  const raw={width:side,height:side*count,pageHeight:side,channels:4};
  const loop=state.once?1:0;
  const file=path.join(dir,key+'.webp');
  const strip=Buffer.concat(frames);
  const pose=state.poster*(state.once?count-1:count);
  const single={width:side,height:side,channels:4};
  await sharp(frames[Math.round(pose)],{raw:single}).png().toFile(path.join(dir,key+'-still.png'));
  frames.length=0;
  await sharp(strip,{raw}).webp({delay:delays,loop,quality:91,alphaQuality:100,effort:2,smartSubsample:true}).toFile(file);
  const meta=await sharp(file,{animated:true}).metadata();
  assert.equal(meta.pageHeight,side);assert.equal(meta.width,side);
  assert.equal(meta.loop,loop);assert(meta.hasAlpha);
  assert.equal(meta.delay.reduce((sum,d)=>sum+d,0),state.ms);
  console.log(key,meta.pages,'frames',state.ms,'ms',loop?'once':'loop');
  return {state:key,label:state.label,file:key+'.webp',durationMs:state.ms,play:loop?'once':'loop',frames:meta.pages};
}

// Only the contact sheet fits each loop to whole beats so the GIF has a clean seam.
// Show how wake lands, then close the eyes again before the next demonstration.
async function review(page) {
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'toda-nova-'));
  const displayFPS=20,cycles={thinking:5,failure:7,waiting:4,running:2,sleeping:4,waking:5};
  const duration=13800,count=displayFPS*duration/1000;
  try{
    for(let i=0;i<count;i+=6){
      const pngs=await page.evaluate(({i,cycles,count})=>{
        const {states,render}=FurfurNova;
        const board=document.createElement('canvas'),cv=document.createElement('canvas');
        board.width=690;board.height=474;cv.width=cv.height=340;
        const a=board.getContext('2d',{willReadFrequently:true}),c=cv.getContext('2d',{willReadFrequently:true});
        a.imageSmoothingQuality='high';
        const result=[];
        for(let j=i;j<Math.min(i+6,count);j++){
          a.fillStyle='#1b1921';a.fillRect(0,0,690,474);
          a.textAlign='left';a.fillStyle='#fffaff';a.font='700 25px ui-rounded,system-ui';a.fillText('Furfur',26,37);
          a.fillStyle='#bcb7c9';a.font='500 15px system-ui';a.fillText('/   Nova',118,36);
          a.textAlign='right';a.fillText('三叠泡泡糖',664,36);
          a.fillStyle='#38353e';a.fillRect(26,54,638,1);
          a.textAlign='center';
          Object.keys(states).forEach((key,k)=>{
            const state=states[key],x=124+(k%3)*221,y=60+Math.floor(k/3)*202;
            const u=(j/count*cycles[key]+state.poster*(state.once?1800/2760:1))%1;
            if(state.once&&u*2760>2170){
              const h=Math.min(1,(u*2760-2170)/470);
              render(c,'sleeping',0,{sleepAmount:h*h*(3-2*h)});
            }else render(c,key,u*(state.once?2760:state.ms));
            a.drawImage(cv,x-85,y,170,170);
            a.fillStyle='#f5f2fa';a.font='500 16px system-ui';a.fillText(state.label,x,y+186);
          });
          result.push(board.toDataURL().split(',')[1]);
        }
        return result;
      },{i,cycles,count});
      await Promise.all(pngs.map((data,j)=>fs.writeFile(path.join(temp,String(i+j).padStart(4,'0')+'.png'),Buffer.from(data,'base64'))));
    }
    const ff=args=>execFileSync('ffmpeg',['-loglevel','error','-y','-framerate',String(displayFPS),'-i',path.join(temp,'%04d.png'),...args],{stdio:'inherit'});
    ff(['-vf','palettegen=reserve_transparent=0','-frames:v','1',path.join(temp,'colors.png')]);
    ff(['-i',path.join(temp,'colors.png'),'-lavfi','paletteuse=dither=bayer:bayer_scale=4','-loop','0',path.join(root,'overview.gif')]);
    console.log('Overview',count,'frames');
  }finally{await fs.rm(temp,{recursive:true,force:true})}
}

// Single-file demo for offline review. Its download control saves the live canvas.
async function standalone(){
  const read=file=>fs.readFile(path.join(root,file),'utf8');
  const js=await read('nova.js');
  const html=(await read('index.html'))
    .replace('<script src="nova.js"></script>',()=>'<script>\n'+js+'\n</script>')
    .replace('download>保存透明 WebP','download href="#">保存当前帧 PNG')
    .replace("$('download').href=k+'.webp';","$('download').onclick=()=>{$('download').href=$('large').toDataURL()};")
    .replace("'+k+'.webp'","'+k+'.png'");
  assert(!html.includes('.webp')&&!html.includes('src="nova.js"'));
  const out=path.resolve(__dirname,'../output');
  await fs.mkdir(out,{recursive:true});
  await fs.writeFile(path.join(out,'Furfur-Nova.html'),html);
}

module.exports={exportState};
if(require.main===module)withNova(async(page,states)=>{
  await standalone();
  if(process.argv.includes('--html-only'))return;
  if(!process.argv.includes('--preview-only')){
    const files=[];
    for(const [key,state] of Object.entries(states))files.push(await exportState(page,key,state));
    const data={skin:'Furfur',id:'12-bubbles',name:'Nova',source:'nova.js',side,fps,notchSize:22,hoverSize:66,files};
    await fs.writeFile(path.join(root,'manifest.json'),JSON.stringify(data,null,2)+'\n');
    await fs.copyFile(path.resolve(root,'../../drafts/cast-10-furfur/12-bubbles.png'),path.join(root,'portrait.png'));
  }
  await review(page);
}).catch(error=>{console.error(error);process.exitCode=1});
