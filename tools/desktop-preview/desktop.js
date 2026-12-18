(() => {
 const root=el('desktopScene'),finder=el('finder'),pointer=el('pointer'),folder=el('portraits');
 const {render,cast,states}=FurfurMotion;
 for(const img of document.querySelectorAll('[data-mac]'))img.src=deskIcons[img.dataset.mac];
 for(const name of ['finder','safari','messages','mail','photos','notes','music','store','settings','terminal','folder','trash']){
  if(name==='folder')el('dock').append(document.createElement('i'));
  const img=new Image();img.alt='';img.src=deskIcons[name];el('dock').append(img);
 }
 // The simulated Dock has a known footprint. Lift only if it will actually
 // reach the rail, including its magnified icons and a small gap.
 const notch=el('notch'),rail=el('captainRail'),dock=el('dock'),edge=dock.parentElement;
 function avoidDock(){
  let lift=0;
  if(notch.dataset.dock==='bottom'&&(edge.matches(':hover')||root.classList.contains('show-dock'))){
   const strip=(rail.firstElementChild?rail:el('pet')).getBoundingClientRect();
   const box=dock.getBoundingClientRect();
   if(strip.right+8>box.left&&strip.left-8<box.right)lift=dock.offsetHeight+24;
  }
  notch.toggleAttribute('data-raised',lift>0);
  notch.style.setProperty('--lift',lift+'px');
 }
 const geometry=new ResizeObserver(avoidDock);
 for(const node of [rail,dock,root])geometry.observe(node);
 for(const event of ['pointerenter','pointerleave'])edge.addEventListener(event,avoidDock);
 new MutationObserver(avoidDock).observe(root,{attributeFilter:['class']});
 window.addEventListener('toda:dock',avoidDock);
 // Keep whole simulated menu items on either side of the expanded panel.
 const menuItems=root.querySelectorAll('.mac-left>*,.mac-right>*'),dropdown=el('dropdown');
 function fitMenuBar(){
  const panel=!notch.dataset.dock&&dropdown.getAttribute('aria-hidden')==='false'&&dropdown.getBoundingClientRect();
  for(const item of menuItems){
   const bounds=item.getBoundingClientRect();
   item.style.visibility=panel&&bounds.right>panel.left-8&&bounds.left<panel.right+8?'hidden':'';
  }
 }
 const menuObserver=new MutationObserver(fitMenuBar);
 menuObserver.observe(dropdown,{attributeFilter:['aria-hidden']});
 menuObserver.observe(notch,{attributeFilter:['data-dock']});
 function time(){
  const d=new Date(),hhmm=d.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
  el('wallClock').textContent=(innerWidth<856?'':d.toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'short'})+'  ')+hhmm;
  fitMenuBar();
 }
 time();setInterval(time,5000);
 const thumb=el('playTour').querySelector('canvas').getContext('2d');
 const tmp=desk.canvas(64);
 [1,8,12].forEach((n,i)=>{
  render(tmp.getContext('2d'),desk.art(n).id,'running',1270);thumb.drawImage(tmp,i*52-6,16,65,65);
 });
 const tiles=new Map();
 for(const r of cast){
  const n=parseInt(r.id),b=document.createElement('button'),c=desk.canvas(79),span=document.createElement('span');
  span.translate=false;span.textContent=desk.names(n);b.title=desk.names(n)+' · 在刘海中查看';
  b.type='button';b.append(c,span);folder.append(b);
  b.onclick=()=>{const t=desk.choose(n);closeFinder();desk.show(t)};
  tiles.set(n,{b,c,r});render(c.getContext('2d'),r.id,'running',states.running.ms*.36/r.cycles);
 }
 desk.paintFolder=now=>{
  if(finder.hidden)return;
  for(const {b,c,r} of tiles.values()){
   const hover=b.matches(':hover,:focus-visible');
   if(hover||b.hasAttribute('data-selected')){
    render(c.getContext('2d'),r.id,'running',hover?now:states.running.ms*.36/r.cycles);
    b.toggleAttribute('data-selected',hover);
   }
  }
 };
 desk.refreshFolder=()=>{
  for(const {r,b} of tiles.values())b.classList.toggle('assigned',desk.list.some(t=>t.captainId===r.id));
 };
 function filter(){
  const q=el('search').value.toLowerCase().trim();let matches=0;
  for(const [n,{r,b}] of tiles){
   b.hidden=![r.name,r.id,desk.names(n)].join(' ').toLowerCase().includes(q);
   if(!b.hidden)matches++;
  }
  el('folderInfo').textContent=matches?matches+' 个项目 · 选择角色在刘海中预览':'没有匹配的角色';
 }
 el('search').oninput=filter;
 function openFinder(){
  closePanels();finder.hidden=false;desk.refreshFolder();filter();fit();
 }
 function closeFinder(){finder.hidden=true;el('search').value=''}
 el('pick').onclick=openFinder;
 el('closeFolder').onclick=el('minimize').onclick=closeFinder;
 el('maximize').onclick=()=>{finder.classList.toggle('zoomed');fit()};
 el('cycle').onclick=()=>{desk.cycle();desk.refreshFolder()};
 el('view').onclick=()=>{
  const rows=folder.classList.toggle('rows');el('view').setAttribute('aria-label',rows?'以图标显示':'以列表显示');
 };
 const bar=el('titlebar');
 bar.onpointerdown=e=>{
  if(e.target.closest('button,label')||finder.classList.contains('zoomed'))return;
  const x=e.clientX-finder.offsetLeft,y=e.clientY-finder.offsetTop;
  bar.setPointerCapture(e.pointerId);
  bar.onpointermove=event=>move(event.clientX-x,event.clientY-y);
 };
 bar.onlostpointercapture=()=>bar.onpointermove=null;
 function move(x,y){
  finder.style.left=Math.max(6,Math.min(x,innerWidth-finder.offsetWidth-6))+'px';
  finder.style.top=Math.max(35,Math.min(y,innerHeight-finder.offsetHeight-6))+'px';
 }
 function fit(){
  if(!finder.hidden&&!finder.classList.contains('zoomed'))move(finder.offsetLeft,finder.offsetTop);
  time();
 }
 window.addEventListener('resize',fit);
 function closePanels(){desk.hide();menu(false);hideUsage()}
 // A presentation cursor uses the same menu handlers as mouse input. Cancel
 // timers and release the pointer as soon as the viewer takes control.
 let moveCursor;
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 function stop(){
  if(!desk.tour)return;
  desk.tour=null;moveCursor?.cancel();pointer.setAttribute('hidden','');root.classList.remove('show-dock');
  closePanels();desk.restoreTab();
 }
 function replay(){
  stop();closeFinder();closePanels();desk.reset();
  if(reduceMotion.matches){
   if(notch.dataset.dock)menu(true,'tasks');
   else desk.show(desk.list[0]);
   return;
  }
  const session=desk.tour={};
  el('listTab').click();
  let previous={x:innerWidth*.47,y:innerHeight*.34};
  const pos=({x,y})=>'translate('+x+'px,'+y+'px)';
  async function go(target,ms=460){
   const box=target.getBoundingClientRect(),p={x:box.x+box.width/2,y:box.y+box.height/2};
   moveCursor?.cancel();
   moveCursor=pointer.animate([{transform:pos(previous)},{transform:pos(p)}],
    {duration:ms,easing:'cubic-bezier(.32,.04,.15,1)',fill:'forwards'});
   previous=p;await pause(ms);
  }
  const button=i=>el('captainRail').children[i];
  const topIntro=[
   [830,()=>button(0),()=>desk.show(desk.list[0])],
   [3300,()=>button(1),()=>desk.show(desk.list[1])],
   [2100,()=>button(2),()=>desk.show(desk.list[2])],
   [2000,null,()=>desk.finish()],
   [850,()=>el('meter'),()=>{desk.hide();showUsage()}]
  ];
  const plan=[
   ...(notch.dataset.dock?[]:topIntro),
   [notch.dataset.dock?830:1550,()=>notch.dataset.dock?button(0):el('pet'),()=>{desk.hide();menu(true,'tasks')}],
   [2450,()=>el('chatMembers').firstElementChild,()=>el('chatMembers').firstElementChild.click()],
   [2350,()=>el('openHome'),()=>el('openHome').click()],
   [1000,()=>el('usageTab'),()=>el('usageTab').click()],
   [2900,()=>el('listTab'),()=>el('listTab').click()],
   [650,null,()=>{stop();desk.reset()}]
  ];
  if(!notch.dataset.dock)root.classList.add('show-dock');
  pointer.style.transform=pos(previous);pointer.removeAttribute('hidden');
  (async()=>{
   for(const [wait,target,action] of plan){
    await pause(wait);
    if(desk.tour!==session)return;
    if(target)await go(target());
    if(desk.tour!==session)return;
    action();
    if(desk.active===desk.list[1])root.classList.remove('show-dock');
   }
  })();
 }
 root.addEventListener('pointerdown',e=>{
  stop();
  if(!e.target.closest('#notch'))closePanels();
  else if(!e.target.closest('#captainPeek,#captainRail'))desk.hide();
 },true);
 root.addEventListener('pointermove',e=>{
  if(desk.tour&&Math.abs(e.movementX)+Math.abs(e.movementY)>0)stop();
 },true);
 el('notch').addEventListener('pointerenter',stop);
 el('playTour').onclick=replay;
 document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||el('connections').open||!el('preferences').hidden)return;
  if(e.key==='Escape'){stop();closePanels();closeFinder();return}
  if(e.target.closest('input,textarea,[contenteditable]')||e.metaKey||e.ctrlKey||e.altKey)return;
  if(e.key.toLowerCase()==='r'){replay();return}
  stop();
  if(e.key.toLowerCase()==='f')openFinder();
  if(e.key.toLowerCase()==='e'&&desk.active)desk.finish();
 });
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
 reduceMotion.addEventListener('change',stop);
 if(document.body.hasAttribute('data-open-home')||document.body.hasAttribute('data-open-chat')||new URLSearchParams(location.search).has('chat'))menu(true,'tasks');
 // An automatic tour would open the side panel on a timer and close it as
 // soon as the real pointer arrives. Keep the replay button available.
 else if(!sideDock()&&!document.body.hasAttribute('data-preview-right')&&!new URLSearchParams(location.search).has('manual')&&!reduceMotion.matches)replay();
})();
