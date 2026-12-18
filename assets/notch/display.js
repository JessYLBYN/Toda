// The actual bar and Settings preview share the same top cutout. Offline
// desktop scenes explicitly simulate a screen and never contact a service.
(() => {
 const notch=document.getElementById('notch');
 // The native host owns the physical screen. WKWebView's outer dimensions
 // describe a cropped panel and cannot identify the monitor or its cutout.
 if(Array.isArray(window.todaScreen))return;
 function apply(gap){
  notch.toggleAttribute('data-joined',!gap);
  if(gap)notch.style.setProperty('--cutout',gap);
  else notch.style.removeProperty('--cutout');
 }
 const mode=new URLSearchParams(location.search).get('cutout');
 const override=mode==='0'?0:mode==='1'?185:null;
 if(window.deskIcons)return apply(override??(document.body.hasAttribute('data-flat')?0:185));
 apply(override??0);
 if(location.protocol!=='http:'||!['127.0.0.1','localhost'].includes(location.hostname))return;

 const scene=document.getElementById('desktopScene');
 const revealHeight=96,clearance=8,activation=6;
 let displays=[],lastPosition='',signature='',pending=false,monitor=null;
 let nearEdge=false,returnTimer;
 function avoidDock(){
  let lift=0;
  if(notch.dataset.dock==='bottom'&&monitor){
   const rect=scene.getBoundingClientRect(),scale=rect.height/scene.offsetHeight;
   const screenBottom=monitor.y+monitor.height;
   const sceneBottom=window.screenY+window.outerHeight-window.innerHeight+rect.bottom;
   const inset=monitor.bottomInset||0;
   // visibleFrame generally reserves only the activation strip in auto-hide
   // mode. A web page can anticipate a reveal but cannot inspect Dock icons.
   const reserve=inset>4?inset:nearEdge?revealHeight:0;
   if(reserve&&scale>0&&sceneBottom>screenBottom-reserve){
    lift=Math.min(scene.offsetHeight-72,Math.ceil((sceneBottom-screenBottom+reserve+clearance)/scale));
   }
  }
  notch.toggleAttribute('data-raised',lift>0);
  notch.style.setProperty('--lift',lift+'px');
 }
 window.addEventListener('pointermove',e=>{
  if(e.pointerType!=='mouse'||notch.dataset.dock!=='bottom'||!monitor||monitor.bottomInset>4)return;
  const distance=monitor.y+monitor.height-e.screenY;
  if(!nearEdge&&distance>activation)return;
  // Hold the raised rail still while the user moves up to a captain or its bubble.
  if(distance<=revealHeight+clearance||e.target.closest?.('#captainRail,#captainPeek,#pet')){
   clearTimeout(returnTimer);returnTimer=null;
   if(!nearEdge){nearEdge=true;avoidDock()}
  }else if(!returnTimer){
   returnTimer=setTimeout(()=>{nearEdge=false;returnTimer=null;avoidDock()},220);
  }
 });
 window.addEventListener('toda:dock',()=>{
  clearTimeout(returnTimer);returnTimer=null;nearEdge=false;avoidDock();
 });
 new ResizeObserver(avoidDock).observe(scene);
 function locate(){
  const {screenX:x,screenY:y,outerWidth:w,outerHeight:h}=window;
  const position=[x,y,w,h].join();
  if(position===lastPosition)return;
  lastPosition=position;
  let largest=0;
  monitor=null;
  for(const d of displays){
   const overlap=Math.max(0,Math.min(x+w,d.x+d.width)-Math.max(x,d.x))*
                 Math.max(0,Math.min(y+h,d.y+d.height)-Math.max(y,d.y));
   if(overlap>largest){largest=overlap;monitor=d}
  }
  apply(override??monitor?.gap??0);
  avoidDock();
 }
 async function refresh(){
  if(pending||document.hidden)return;
  pending=true;
  try{
   const r=await fetch('/display.json',{headers:{'X-Toda-Usage':'1'},cache:'no-store',redirect:'error',
    signal:AbortSignal.timeout(3000)});
   if(!r.ok)return;
   const data=await r.json();
   if(!Array.isArray(data.screens))return;
   displays=data.screens;
   lastPosition='';
   locate();
  }catch{/* Keep the last known geometry if the local service is unavailable. */}
  finally{pending=false}
 }
 function check(){
  if(document.hidden)return;
  const key=[screen.width,screen.height,screen.availLeft,screen.availTop,screen.availWidth,screen.availHeight,devicePixelRatio].join();
  if(key!==signature){signature=key;refresh()}
  locate();
 }
 check();
 // Moving between monitors does not always resize the window.
 setInterval(check,800);
 window.addEventListener('resize',check);
 window.addEventListener('focus',refresh);
 screen.addEventListener?.('change',refresh);
})();
