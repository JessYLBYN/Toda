// Move the actual desktop panel. The miniature in Settings has its own drag
// interaction and only shares the commit path and the final layout with us.
(() => {
 const scene=el('desktopScene'), notch=el('notch'), panel=el('dropdown'), rail=el('captainRail');
 const island=el('pet').parentElement;
 const grip=document.createElement('div');
 grip.id='dockGrip';grip.setAttribute('aria-hidden','true');panel.append(grip);
 const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(v,b));
 const mix=(a,b,t)=>a+(b-a)*t;
 const smooth=v=>{const t=clamp(v);return t*t*(3-2*t)};
 const ease=t=>1-(1-clamp(t))**3;
 const lerpBox=(a,b,t)=>Object.fromEntries(['x','y','w','h'].map(k=>[k,mix(a[k],b[k],t)]));
 const vertical=edge=>edge==='left'||edge==='right';
 const position=()=>notch.dataset.dock||'top';
 const changes=()=>window.dispatchEvent(new Event('toda:motion'));
 let press=null,flight=null,raf=0,skipClick=false,dropped=null;
 window.TodaDocking={
  get busy(){return !!flight},
  get dragging(){return !!flight&&!!press},
  get tracking(){return press?.type==='mouse'},
  get bounds(){return flight?.box},
  get turn(){return flight?.turn},
  // A fast drag may leave the small launcher before even the first move.
  nativePointer(x,y,down){
   if(!this.tracking)return;
   if(down&&performance.now()-press.lastMove<55)return;
   move(x,y);
   if(!down)release(false);
  }
 };
 function measure(node){
  const r=node.getBoundingClientRect(),s=flight.scale;
  return {x:(r.left-flight.left)/s,y:(r.top-flight.top)/s,w:r.width/s,h:r.height/s};
 }
 function point(x,y){
  return {x:clamp((x-flight.left)/flight.scale,0,scene.offsetWidth),
          y:clamp((y-flight.top)/flight.scale,0,scene.offsetHeight)};
 }
 function pick(p){
  const w=scene.offsetWidth,h=scene.offsetHeight;
  const lift=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--native-bottom'))||0;
  const inset=Math.min(104,Math.min(w,h)*.15);
  const distances={top:p.y,left:p.x,right:w-p.x,bottom:Math.max(0,h-lift-p.y)};
  const edge=Object.keys(distances).sort((a,b)=>distances[a]-distances[b])[0];
  return distances[edge]<=inset?edge:null;
 }
 function makeStrip(){
  const {node}=flight;
  const digits=document.createElement('div');
  digits.className='island';
  const count=meter.cloneNode(true);
  count.removeAttribute('id');count.removeAttribute('aria-describedby');count.tabIndex=-1;
  count.querySelectorAll('.digit .half:nth-child(n+3)').forEach(item=>item.remove());
  digits.append(count);node.replaceChildren(digits);
  flight.digits=digits;
  flight.passengers=[...rail.children].map(button=>{
   const art=button.querySelector('img,canvas,.captain-overflow');
   const image=art.cloneNode(true);
   image.removeAttribute('style');
   const slot=document.createElement('div');slot.className='dock-passenger';
   slot.append(image);
   const badge=button.querySelector('.captain-extra:not([hidden])');
   if(badge)slot.append(badge.cloneNode(true));
   node.append(slot);
   return {slot,image,art,more:button.classList.contains('captain-more')};
  });
  // The horizontal rail runs toward the left, with +N at the far right.
  const n=flight.passengers.length,extra=Number(!!flight.passengers.at(-1)?.more);
  flight.passengers.forEach((row,i)=>row.offset=(n-1)/2-(row.more?0:i+extra));
  flight.digitWidth=digits.offsetWidth;
  flight.width=flight.passengers.length?flight.passengers.length*34+20:flight.digitWidth+10;
 }
 function start(){
  skipClick=true;
  // A task can finish or be replaced while we are dragging its button.
  if(press.owner!==notch&&press.owner.hasPointerCapture(press.id)){
   notch.setPointerCapture(press.id);
   press.owner=notch;
  }
  hideUsage();
  const rect=scene.getBoundingClientRect(),node=document.createElement('div');
  node.id='dockFlight';node.inert=true;node.setAttribute('aria-hidden','true');
  scene.append(node);
  flight={node,left:rect.left,top:rect.top,scale:rect.width/scene.offsetWidth,start:performance.now()};
  flight.origin=measure(press.origin);
  if(press.origin===panel&&position()==='top'){flight.origin.h+=flight.origin.y;flight.origin.y=0}
  cancelHover();clearTimeout(closeTimer);notchCaptains.hide();
  scene.dataset.moving='drag';
  makeStrip();
 }
 function paint(box,radius){
  const f=flight;
  f.box=box;
  Object.assign(f.node.style,{width:box.w+'px',height:box.h+'px',
   transform:'translate3d('+box.x+'px,'+box.y+'px,0)',borderRadius:radius});
  changes();
 }
 function portrait(row,x,y,size,alpha,flip=1){
  const {art,image,slot}=row;
  if(art.tagName==='CANVAS'){
   const ctx=image.getContext('2d');
   ctx.clearRect(0,0,image.width,image.height);ctx.drawImage(art,0,0);
  }
  slot.style.transform='translate('+(x-16)+'px,'+(y-16)+'px) scale('+size/32+')';
  image.style.transform='scaleX('+flip+')';
  slot.style.opacity=alpha;
 }
 function carry(now){
  raf=0;
  const f=flight;
  const t=reduceMotion.matches?1:ease((now-f.start)/235);
  const p=f.point,w=f.width,h=44;
  const edge=pick(p);
  if(edge)f.node.dataset.target=edge;else delete f.node.dataset.target;
  const to={x:clamp(p.x-w/2,0,scene.offsetWidth-w),y:clamp(p.y-h/2,0,scene.offsetHeight-h),w,h};
  const box=lerpBox(f.origin,to,t);
  const opacity=smooth((t-.34)/.66);
  const reveal=(1-t)**2;
  scene.style.setProperty('--carry-fade',reveal);
  f.digits.style.opacity=f.passengers.length?0:opacity;
  f.digits.style.transform='translateX('+(box.w-f.digitWidth)/2+'px)';
  f.passengers.forEach(item=>portrait(item,box.w/2+item.offset*34,box.h/2,32,opacity));
  paint(box,'22px');
  if(t>=1&&f.onCompact)return f.onCompact();
  if(t<1||f.passengers.some(p=>p.art.tagName==='CANVAS'))raf=requestAnimationFrame(carry);
 }
 function move(x,y){
  if(!flight){
   if(Math.hypot(x-press.x,y-press.y)<6)return;
   start();
  }
  flight.point=point(x,y);
  flight.cursor={x,y};
  if(!raf)raf=requestAnimationFrame(carry);
 }
 // Measure the real post-drop slots, including the camera cutout, any
 // overflow button, and the native Dock inset. Never rotate a character.
 function destination(edge){
  const f=flight;
  let box=measure(rail.childElementCount?rail:island);
  if(!vertical(edge)){
   const end=measure(island);
   box.y=Math.min(box.y,end.y);box.h=Math.max(box.h,end.h);
   box.w=end.x+end.w-box.x;
  }
  f.passengers.forEach(row=>{
   const r=measure(row.art);
   row.end={x:r.x+r.w/2-box.x,y:r.y+r.h/2-box.y,size:r.w,
    flip:getComputedStyle(row.art).getPropertyValue('--face-direction').trim()==='-1'?-1:1};
  });
  // Match the first tile, since the live menu trigger supplies the left
  // padding on flat screens while the floating strip has its own padding.
  const digit=meter.querySelector('.digit'), copy=f.digits.querySelector('.digit');
  f.meterX=digit&&copy?measure(digit).x-box.x-copy.offsetLeft:measure(el('meterRegion')).x-box.x;
  return box;
 }
 function finish(){
  if(!flight)return;
  cancelAnimationFrame(raf);raf=0;
  flight.node.remove();flight=null;
  delete scene.dataset.moving;
  scene.style.removeProperty('--carry-fade');
  cancelHover();clearTimeout(closeTimer);sidePoint=null;
  changes();
 }
 function land(edge){
  const f=flight;
  const from=f.box,n=f.passengers.length,side=vertical(edge);
  const to=edge?destination(edge):f.origin;
  const duration=!edge?210:n?540:410;
  const start=performance.now();
  const direction=edge==='left'?-1:1;
  delete f.node.dataset.target;
  scene.dataset.moving=edge||'return';
  function step(now){
   raf=0;
   const t=clamp((now-start)/duration);
   if(t>=1||reduceMotion.matches||f.passengers.some(p=>!p.art.isConnected))return finish();
   const morph=smooth(t/.86);
   const box=lerpBox(from,to,morph);
   // Turn the line joining the heads, never the heads themselves. This
   // preserves their spacing through the diagonal part of a turn.
   const angle=side&&n?smooth(t/.57)*Math.PI/2:0;
   const seat=smooth((t-.54)/.31);
   if(side&&n){
    box.w=mix(44+(from.w-44)*Math.cos(angle),to.w,seat);
    box.h=mix(44+(from.w-44)*Math.sin(angle),to.h,seat);
   }
   // Travel first, then compress against the edge.
   box.x=clamp(mix(from.x+from.w/2,to.x+to.w/2,ease(t/.9))-box.w/2,0,scene.offsetWidth-box.w);
   box.y=clamp(mix(from.y+from.h/2,to.y+to.h/2,ease(t/.9))-box.h/2,0,scene.offsetHeight-box.h);
   const fade=edge?1:1-smooth(t);
   scene.style.setProperty('--carry-fade',1-fade);
   if(side&&n){
    const ink=1-smooth((t-.35)/.42);
    f.turn=[-angle*180/Math.PI,from.w];
    f.node.classList.add('turning');
    f.node.style.setProperty('--turn',-angle+'rad');
    f.node.style.setProperty('--length',from.w+'px');
    f.node.style.setProperty('--ink',ink);
   }
   if(side&&!n){
    // The two shoulders bend inward as the number tiles disappear.
    const k=smooth((t-.38)/.62),w=100-14.29*k;
    const points=[[0,0],[w,0],[w,100],[0,100]];
    if(k){
     points.splice(1,2,...[[0,0],[.07,.09],[.35,.16],[.67,.21],[.9,.26],[1,.33],[1,.67],[.9,.74],[.67,.79],[.35,.84],[.07,.91],[0,1]]
      .map(([x,y])=>[w*mix(1,x,k),100*y]));
    }
    f.node.style.clipPath='polygon('+points.map(([x,y])=>(direction<0?x:100-x)+'% '+y+'%').join(',')+')';
   }
   const digits=f.digits.style;
   const hide=side?smooth((t-.15)/.49):0;
   digits.opacity=fade*(n?(!side?smooth((t-.45)/.4):0):1-hide);
   const embed=edge==='top'||edge==='bottom';
   const dx=mix((box.w-f.digitWidth)/2,embed?f.meterX:0,embed?morph:0);
   const dy=embed?(edge==='top'?-1:1)*Math.sin(t*Math.PI)*8:0;
   digits.transform='translate('+dx+'px,'+dy+'px) scale('+(1-hide*.8)+')';
   f.passengers.forEach((item,i)=>{
    const q=clamp((t-i*.027)/(1-i*.027));
    const slide=side?seat:smooth(t/.82);
    // Reattach the overflow marker to the other end while it is faded out.
    const offset=item.more&&angle>Math.PI/4?-item.offset:item.offset;
    let x=box.w/2+offset*34*Math.cos(angle),y=box.h/2-offset*34*Math.sin(angle);
    let size=32,flip=1,alpha=fade;
    if(side&&item.more)alpha*=1-Math.sin(2*angle);
    if(edge){
     const dest=item.end;
     x=mix(x,dest.x,slide);y=mix(y,dest.y,slide);size=mix(size,dest.size,slide);
     const pull=22*Math.sin(Math.PI*clamp((q-.58)/.42));
     if(side)x+=direction*pull;
     else y+=edge==='top'?-pull:pull;
     if(q>=.76)flip=dest.flip;
    }
    portrait(item,x,y,size,alpha,flip);
   });
   const r=22-11*morph+'px',flat=22*(1-morph)+'px';
   paint(box,side?flat:edge==='top'?[flat,flat,r,r].join(' '):edge==='bottom'?[r,r,flat,flat].join(' '):'22px');
   raf=requestAnimationFrame(step);
  }
  step(start);
 }
 function release(cancel){
  const {id,owner}=press;
  press=null;
  if(owner.hasPointerCapture(id))owner.releasePointerCapture(id);
  changes();
  if(!flight)return;
  cancelAnimationFrame(raf);raf=0;
  const edge=cancel?null:pick(flight.point);
  // Even a flick that delivers move and up in a single frame must travel
  // from the panel before the characters start moving into their slots.
  flight.onCompact=()=>{
   delete flight.onCompact;
   if(edge){
    dropped=flight.cursor;
    TodaPreferences.dockTo(edge);
    finishCollapse();
   }
   if(reduceMotion.matches)return finish();
   land(edge);
  };
  if(cancel&&flight.box)flight.onCompact();
  else carry(performance.now());
 }
 // Preserve the original click until the pointer actually travels 6px.
 // A drag, including an aborted one, must never switch chats or open a panel.
 window.addEventListener('pointerdown',e=>{
  if(e.isPrimary){skipClick=false;dropped=null}
 },true);
 // Re-exposing the strip beneath the stationary cursor produces a synthetic
 // enter, especially with reduced motion. Wait for a real hover instead.
 function atDrop(e){
  if(!dropped)return false;
  if(Math.hypot(e.clientX-dropped.x,e.clientY-dropped.y)<2)return true;
  dropped=null;
  return false;
 }
 notch.addEventListener('pointerenter',e=>{
  if(e.pointerType==='mouse'&&e.target.matches('#meterRegion,#pet,#captainRail button')&&atDrop(e)){
   dropped.hover=e.target;
   e.stopPropagation();
  }
 },true);
 window.addEventListener('click',e=>{
  if(!skipClick||!e.detail)return;
  skipClick=false;e.preventDefault();e.stopImmediatePropagation();
 },true);
 notch.addEventListener('pointerdown',e=>{
  if(press||flight||!e.isPrimary||e.button!==0||e.ctrlKey||el('connections').open)return;
  const target=e.target;
  const launcher=target.closest('#captainRail,#captainPeek img,#captainPeek canvas,.island');
  if(launcher){
   if(target.closest('#usageBubble'))return;
  }else{
   if(panel.inert||!panel.contains(target))return;
   if(target.closest('button:not(.chat-person),input,textarea,select,label,a,[role=option],[contenteditable],#messages,#taskProgress,#chatForm,#orderDesktop,#skinGallery,#generalPanel,.scroll-marks'))return;
   if(e.pointerType==='touch'&&target!==grip)return;
  }
  cancelHover();clearTimeout(closeTimer);
  const owner=target.closest('button')||launcher||notch;
  if(owner===notch)e.preventDefault();
  owner.setPointerCapture(e.pointerId);
  press={owner,origin:panel.inert?launcher:panel,x:e.clientX,y:e.clientY,
   id:e.pointerId,type:e.pointerType,lastMove:performance.now()};
  changes();
 });
 notch.addEventListener('dragstart',e=>{if(press)e.preventDefault()});
 window.addEventListener('pointermove',e=>{
  const hover=dropped?.hover;
  if(atDrop(e))return;
  // The next real movement can be inside the same number or portrait.
  // Resume that tooltip without requiring the user to leave and re-enter.
  if(hover?.contains(e.target))hover.onpointerenter?.(e);
  if(press?.id===e.pointerId){press.lastMove=performance.now();move(e.clientX,e.clientY)}
 },true);
 window.addEventListener('pointerup',e=>{
  if(press?.id!==e.pointerId)return;
  move(e.clientX,e.clientY);
  release(false);
 },true);
 function cancel(){if(press)release(true)}
 for(const event of ['pointercancel','lostpointercapture'])document.addEventListener(event,e=>{
  if(e.pointerId===press?.id&&(event.type==='pointercancel'||e.target===press.owner||!press.owner.isConnected))cancel();
 });
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&press){e.preventDefault();cancel()}
 },true);
 window.addEventListener('blur',cancel);
 window.addEventListener('resize',()=>{cancel();finish()});
 // The source can change mid-drag (including the last task completing).
 let emptyTimer;
 new MutationObserver(records=>{
  if(records.some(r=>r.target===rail)&&!rail.childElementCount&&!flight&&panel.inert){
   notch.dataset.emptied='';
   clearTimeout(emptyTimer);
   emptyTimer=setTimeout(()=>delete notch.dataset.emptied,420);
  }
  if(!flight||!records.some(r=>r.target===rail||r.attributeName==='src'))return;
  if(!press&&!flight.onCompact){finish();return}
  makeStrip();
  if(!raf)raf=requestAnimationFrame(carry);
 }).observe(rail,{childList:true,subtree:true,attributeFilter:['src']});
})();
