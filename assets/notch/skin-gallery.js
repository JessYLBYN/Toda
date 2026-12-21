// The gallery samples its own poses. It never mutates live captain or task state.
window.TodaSkinGallery = function (stage,prefs) {
 const dropdown=document.getElementById('dropdown'),dialog=document.getElementById('connections');
 const reduced=matchMedia('(prefers-reduced-motion:reduce)');
 const portraits=Object.entries(window.portraitNames);
 const random=items=>items[Math.floor(Math.random()*items.length)];
 const clamp=t=>Math.max(0,Math.min(1,t));
 const ease=t=>clamp(t)**2*(3-2*clamp(t));
 let cast=[],skin,fur,states=[],frame=0,active=false,nextPair=0,lastFrame=0,pointer=null,lastActor;
 // Art-directed positions in percent, in manifest order (not numeric ID).
 // The same portrait gets the same spot with or without a Christmas hat.
 const furPositions={
  wide:[[5,22],[23,12],[47,22],[65,12],[85,28],
        [15,51],[34,42],[62,47],[97,55],[4,87],[29,80],[53,88],[79,76]],
  compact:[[8,16],[35,10],[62,19],[92,12],[20,38],[48,35],[83,40],
           [5,62],[33,60],[62,60],[96,66],[19,89],[69,90]]
 };
 const portraitPositions={
  wide:[[4,11],[13,18],[23,9],[32,15],[41,9],[51,18],[61,10],[71,15],[35,34],[92,27],
        [2,36],[16,37],[25,31],[45,36],[57,41],[66,30],[81,32],[97,46],
        [9,56],[25,63],[35,51],[47,59],[70,51],[86,61],[99,76],
        [3,84],[18,90],[37,81],[56,91],[76,82]],
  compact:[[5,8],[16,12],[28,6],[39,13],[52,24],[68,26],[82,23],
           [2,25],[15,26],[27,23],[39,29],[62,37],[96,26],
           [8,42],[24,39],[45,43],[73,40],[89,44],
           [2,61],[20,56],[39,63],[58,55],[80,59],
           [13,76],[32,87],[54,73],[96,71],[3,93],[64,94],[88,90]]
 };
 function mount(){
  skin=prefs.state.skin;fur=skin==='furfur';
  const members=fur?[...prefs.fur.values()]:portraits.map(([id,name])=>({id,name}));
  cast=members.map(member=>{
   const {id}=member,n=parseInt(id),canvas=document.createElement('canvas');
   const name=member.nickname||portraits[n-1][1];
   canvas.width=canvas.height=fur?300:240;
   if(!fur)canvas.dataset.portraitPad=14;
   canvas.dataset.character=id;
   canvas.setAttribute('role','listitem');canvas.setAttribute('aria-label',name);
   return {canvas,id,n,gaze:{x:0,y:0,weight:0}};
  });
  // Set each shadow before insertion so switching skins never fades it in from zero.
  layout();
  stage.replaceChildren(...cast.map(item=>item.canvas));
  stage.dataset.skin=skin;
  stage.setAttribute('aria-label',document.querySelector('#skinOptions input:checked').parentNode.textContent);
  states=[];
 }
 function layout(){
  const width=stage.clientWidth,height=stage.clientHeight;
  if(!active||!width||!height)return;
  if(pointer&&reduced.matches&&!frame)frame=requestAnimationFrame(tick);
  pointer=null;light(0,0);
  const positions=fur?furPositions:portraitPositions;
  const spots=width/height<1.62?positions.compact:positions.wide;
  // Preserve visual density relative to the 542 × 234 desktop composition.
  const scale=Math.min(height*1.08,Math.sqrt(width*height*234/542),width*.64);
  cast.forEach((item,i)=>{
   const [x,y]=spots[i],depth=y/100,style=item.canvas.style;
   item.x=width*x/100;item.y=height*depth;
   item.size=scale*(fur ? .224+.41*depth : .177+.306*depth);
   style.width=item.size+'px';style.left=item.x+'px';style.top=item.y+'px';
   style.zIndex=y;
   style.opacity=Math.min(1,.83+.31*depth);
   style.setProperty('--lift',(1.7+5*depth)+'px');
  });
 }
 function light(x,y){
  stage.style.setProperty('--light-x',x);
  stage.style.setProperty('--light-y',y);
 }
 function paint(item,now){
  const {canvas,n,state,start,gaze}=item,elapsed=state?now-start:0;
  if(!fur)return TodaPortraits.draw(canvas,skin,n,state,elapsed,gaze);
  const ctx=canvas.getContext('2d');
  if(state)return FurfurMotion.render(ctx,item.id,state,elapsed,{sleepAmount:ease(elapsed/620),gaze});
  // Resting captains only move their eyes. Reuse the full-detail fur between frames.
  if(!item.coat){
   item.coat=document.createElement('canvas');
   item.coat.width=canvas.width;item.coat.height=canvas.height;
   FurfurMotion.render(item.coat.getContext('2d'),item.id,'running',0,{layer:'body'});
  }
  FurfurMotion.render(ctx,item.id,'running',0,{layer:'face',gaze});
  ctx.save();ctx.globalCompositeOperation='destination-over';
  ctx.drawImage(item.coat,0,0);ctx.restore();
 }
 function animate(item,state,now){
  item.state=state;item.start=now;
  item.end=now+(fur?FurfurMotion.states[state].ms:TodaPortraits.duration(item.n,state));
  item.canvas.dataset.state=state;
 }
 function begin(now){
  const item=random(cast.filter(actor=>!actor.state&&actor!==lastActor));
  if(!states.length)states=['thinking','waiting','failure','running','sleeping'];
  const [state]=states.splice(Math.floor(Math.random()*states.length),1);
  animate(item,state,now);
  lastActor=item;
 }
 function gazeAt(item){
  const gaze=item.gaze;
  // Only the nearest ring looks over. Ease the outer edge of the radius
  // and leave a small neutral zone between the two eyes.
  const dx=pointer?pointer.x-item.x:0;
  const dy=pointer?pointer.y-item.y-(fur?0:item.size*.08):0;
  const d=Math.hypot(dx,dy),weight=pointer?ease((1.35-d/item.size)/.62):0;
  if(!weight&&!gaze.weight&&!gaze.x&&!gaze.y)return false;
  let x,y;
  if(fur){
   // Furfur resolves the target at each animated eye position. Keep the last
   // direction as the influence fades so the face never glances at a corner.
   x=weight?(.5+dx/item.size)*item.canvas.width:gaze.x;
   y=weight?(.5+dy/item.size)*item.canvas.height:gaze.y;
   if(!gaze.weight){gaze.x=x;gaze.y=y}
  }else{
   const gain=weight/Math.max(item.size*.19,d);
   x=dx*gain*5.2;y=dy*gain*3.5;
  }
  let changed=false;
  for(const [key,target] of [['x',x],['y',y],['weight',weight]]){
   const delta=target-gaze[key];
   if(delta===0)continue;
   gaze[key]=reduced.matches||Math.abs(delta)<.015?target:gaze[key]+delta*.43;
   changed=true;
  }
  if(fur&&!gaze.weight)gaze.x=gaze.y=0;
  return changed;
 }
 function tick(now){
  frame=0;
  if(!active)return;
  if(!reduced.matches){
   frame=requestAnimationFrame(tick);
   if(now-lastFrame<1000/32)return;
   lastFrame=now;
  }
  let playing=0;
  for(const item of cast){
   if(item.state&&now>=item.end){
    // Sleep and wake are one continuous performance on the same character.
    if(item.state==='sleeping')animate(item,'waking',now);
    else{
     item.state=null;delete item.canvas.dataset.state;paint(item,now);
     nextPair=now+500+Math.random()*1400;
    }
   }
   if(item.state)playing++;
  }
  if(!reduced.matches){
   if(!playing)begin(now);
   else if(playing===1&&now>=nextPair)begin(now);
  }
  for(const item of cast){
   const moved=gazeAt(item);
   if(moved||item.state)paint(item,now);
  }
 }
 function sync(){
  const show=!document.hidden&&!dropdown.inert&&!dialog.open&&!stage.closest('[hidden]');
  if(show===active&&(!show||skin===prefs.state.skin))return;
  // Switching hats keeps each actor's pose, gaze and animation clock.
  if(show&&active&&!fur&&prefs.state.skin!=='furfur'&&!cast.some(item=>item.canvas.pending)){
   stage.dataset.skin=skin=prefs.state.skin;
   const now=performance.now();
   for(const item of cast)paint(item,now);
   return;
  }
  cancelAnimationFrame(frame);frame=0;pointer=null;active=show;
  if(!show)return;
  if(skin!==prefs.state.skin)mount();
  else layout();
  for(const item of cast){
   item.state=null;delete item.canvas.dataset.state;
   item.gaze={x:0,y:0,weight:0};
   paint(item,0);
  }
  lastFrame=0;nextPair=performance.now()+650+Math.random()*650;
  if(!reduced.matches)frame=requestAnimationFrame(tick);
 }
 function point(e){
  if(!active||e.pointerType==='touch')return;
  const box=stage.getBoundingClientRect();
  const u=(e.clientX-box.left)/box.width,v=(e.clientY-box.top)/box.height;
  pointer=e.type==='pointermove'?{x:u*stage.clientWidth,y:v*stage.clientHeight}:null;
  if(!reduced.matches)light(pointer?2*u-1:0,pointer?2*v-1:0);
  if(!frame)frame=requestAnimationFrame(tick);
 }
 for(const type of ['pointermove','pointerleave','pointercancel'])stage.addEventListener(type,point);
 const visibility=new MutationObserver(sync);
 visibility.observe(dropdown,{attributes:true,attributeFilter:['inert']});
 visibility.observe(dialog,{attributes:true,attributeFilter:['open']});
 document.addEventListener('visibilitychange',sync);
 reduced.addEventListener('change',()=>{active=false;sync()});
 new ResizeObserver(layout).observe(stage);
 return {sync};
};
