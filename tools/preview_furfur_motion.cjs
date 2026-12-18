// A silent, seamless running loop. Sample at exactly 20 fps without retiming.
const {player,root}=require('./check_furfur_motion.cjs');
const {pathToFileURL}=require('node:url');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {execFileSync}=require('node:child_process');
async function overview(page){
  const png=await page.evaluate(()=>{
    const b=document.createElement('canvas'),tile=document.createElement('canvas');
    b.width=1700;b.height=2880;tile.width=tile.height=360;
    const c=tile.getContext('2d',{willReadFrequently:true}),g=b.getContext('2d');
    g.scale(2,2);g.imageSmoothingQuality='high';g.fillStyle='#1c1a23';g.fillRect(0,0,850,1440);
    g.fillStyle='#fffaff';g.font='750 27px ui-rounded,system-ui';g.fillText('Furfur',26,52);
    g.textAlign='center';g.fillStyle='#ded6f1';g.font='600 15px system-ui';
    const columns=Object.entries(states);
    columns.forEach(([,s],j)=>g.fillText(s.label,203+114*j,47));
    cast.forEach((r,i)=>{
      const y=72+104*i;
      g.fillStyle='#373341';g.fillRect(24,y,802,.7);
      g.textAlign='left';g.fillStyle='#b0a6c5';g.font='12px ui-monospace,monospace';g.fillText(r.id.slice(0,2),27,y+42);
      g.fillStyle='#fffaff';g.font='600 15px system-ui';g.fillText(abbr(r),27,y+65);
      columns.forEach(([k,s],j)=>{
        const pose=k==='running'&&r.kind!=='bubbles'?.36/r.cycles:s.poster;
        render(c,r.id,k,pose*s.ms);
        g.drawImage(tile,155+114*j,y+4,96,96);
      });
    });
    return b.toDataURL().split(',')[1];
  });
  await fs.writeFile(path.join(root,'overview.png'),Buffer.from(png,'base64'));
}
async function review(page){
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'toda-furfur-motion-'));
  try{
    await page.goto(pathToFileURL(path.join(root,'index.html')).href);
    const duration=await page.evaluate(()=>{play(false);return states.running.ms});
    await overview(page);
    if(process.argv.includes('--still'))return;
    const count=duration/50;
    for(let i=0;i<count;i+=4){
      const files=await page.evaluate(({i,count})=>{
        const result=[];
        for(let j=i;j<Math.min(count,i+4);j++){
          const cv=sheet('running',((j+21)%count)*50);
          result.push(cv.toDataURL().split(',')[1]);
        }
        return result;
      },{i,count});
      await Promise.all(files.map((data,j)=>fs.writeFile(path.join(tmp,String(i+j).padStart(4,'0')+'.png'),Buffer.from(data,'base64'))));
    }
    const palette=path.join(tmp,'palette.png');
    const ff=args=>execFileSync('ffmpeg',['-loglevel','error','-y','-framerate','20','-i',path.join(tmp,'%04d.png'),...args],{stdio:'inherit'});
    ff(['-vf','palettegen=reserve_transparent=0','-frames:v','1',palette]);
    ff(['-i',palette,'-lavfi','paletteuse=dither=sierra2_4a:diff_mode=rectangle','-loop','0',path.join(root,'running.gif')]);
    console.log('Furfur •',count,'frames',duration,'ms');
  }finally{await fs.rm(tmp,{recursive:true,force:true})}
}
player(review).catch(error=>{console.error(error);process.exitCode=1});
