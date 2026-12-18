// Reuse the portrait rig and its original face layers in the portable desktop.
// No independent timer: the notch, chat and task list all sample the same pose.
window.TodaPortraits = ((sheets,rig) => {
 const cache=new Map(),states=['thinking','failure','waiting','running','sleeping','waking'];
 function duration(n,state){
  // End one-shot wakes before the rig's repeat-only transition to sleep.
  return 1000*(state==='waking'?1.75:rig.durations[states.indexOf(state)])/sheets[n].speed;
 }
 function draw(canvas,skin,n,state,time=0,gaze=null){
  const item=sheets[n];
  if(!cache.has(n)){
   const img=new Image();img.src=item.src;cache.set(n,img);
  }
  const img=cache.get(n);
  if(!img.complete){
   if(!canvas.pending){
    canvas.pending=true;
    img.addEventListener('load',()=>{canvas.pending=false;draw(canvas,skin,n,state,time,gaze)},{once:true});
   }
   return;
  }
  const c=canvas.getContext('2d'),festive=skin==='christmas';
  const i=states.indexOf(state),p=rig.sample(i<0?0:time*item.speed/1000,Math.max(i,0)).p;
  const layer=(index,opacity=1)=>{
   c.globalAlpha=opacity;
   c.drawImage(img,128*index,0,128,128,0,0,128,128);c.globalAlpha=1;
  };
  c.save();c.clearRect(0,0,canvas.width,canvas.height);
  const pad=Number(canvas.dataset.portraitPad||0)*2;
  const scale=(canvas.width-2*pad)/(state&&!pad?160:128);
  c.translate(pad,pad);c.scale(scale,scale);
  if(state&&!pad)c.translate(12,15);
  c.translate(64+p.x*item.amp,94+p.y*item.amp);c.rotate(p.rot*item.amp*Math.PI/180);
  c.scale(1+p.squash*item.amp,1-p.squash*item.amp);c.translate(-64,-94);
  layer(festive?6:0);
  c.save();c.translate(0,p.brow*.6+p.frown*.28);layer(1);c.restore();
  const closed=Math.max(p.closed,p.squeeze);
  // Eye offsets are in the head's local coordinates. Leave brows, glasses and
  // headwear in place, and let blinks/sleep take precedence over the gaze.
  const dx=gaze?gaze.x+p.look*item.amp*(1-gaze.weight):p.look*item.amp;
  const dy=gaze?gaze.y+p.up*(1-gaze.weight):p.up;
  c.save();c.translate(dx,dy+76);c.scale(1,1-.85*closed);c.translate(0,-76);layer(2,1-closed);c.restore();
  if(closed){
   c.globalAlpha=closed;c.strokeStyle='#292525';c.lineWidth=3;c.lineCap='round';
   for(const x of [n===1?53:48,80]){c.beginPath();c.moveTo(x-4,76);c.quadraticCurveTo(x,80,x+4,76);c.stroke()}
   c.globalAlpha=1;
  }
  layer(3);layer(4);layer(festive?7:5);
  c.restore();
 }
 function still(skin,n,size){
  const c=document.createElement('canvas');c.width=c.height=size*2;c.style.width=c.style.height=size+'px';
  c.setAttribute('aria-hidden','true');draw(c,skin,n);return c;
 }
 return {draw,still,duration};
})(portraitSheets,motionRig([]));
