// Keep the choice local until the user leaves Placement or closes the panel.
window.TodaPlacement=function(panel,prefs,sample,save){
 const screen=panel.querySelector('#orderDesktop'),crew=panel.querySelector('#orderCrew');
 const dock=screen.querySelector('#orderDock');
 const notch=document.getElementById('notch');
 const dropdown=document.getElementById('dropdown');
 const edges=[...screen.querySelectorAll('button[data-edge]')];
 const edgeOf=button=>button.dataset.edge;
 const current=()=>edges.find(b=>edgeOf(b)===prefs.state.position)||edges[0];
 let selected=current(),pending=false;
 let tasks=[],drag=null,skipClick=false;

 function show(target){
  for(const b of edges)b.toggleAttribute('data-occupied',b===target);
  dock.classList.toggle('moving',!target);
  dock.dataset.edge=edgeOf(target||selected);
 }
 function select(button){
  selected=button;
  pending=selected!==current();
  for(const b of edges)b.setAttribute('aria-pressed',String(b===selected));
  show(selected);
 }
 function applyEdge(){
  const edge=prefs.state.position;
  if((notch.dataset.dock||'top')===edge)return;
  if(edge==='top')delete notch.dataset.dock;
  else notch.dataset.dock=edge;
  window.dispatchEvent(new Event('toda:dock'));
 }
 function commit(){
  if(!pending)return;
  pending=false;
  if(selected!==current())save(edgeOf(selected));
 }
 // A change from another window must not overwrite an in-progress preview.
 function syncEdge(){
  if(!pending&&!drag)select(current());
  if(dropdown.getAttribute('aria-hidden')==='true')applyEdge();
 }
 // Persist on close, but let the panel finish folding into its old edge.
 new MutationObserver(records=>{
  if(dropdown.inert&&records.some(r=>r.attributeName==='inert')){end();commit()}
  if(dropdown.getAttribute('aria-hidden')==='true')applyEdge();
 }).observe(dropdown,{attributeFilter:['aria-hidden','inert']});
 function draw(){
  if(panel.closest('[hidden]'))return;
  const skin=prefs.state.skin;
  // Use the existing animated avatars and clock. With no tasks, provide a
  // draggable sample without creating tasks or inventing activity counts.
  const samples=[2,1,3,12,8];
  const heads=tasks.length?tasks.map(task=>window.notchCaptains.avatar(task,22)):
   samples.map(n=>sample(skin,n));
  for(const head of heads){
   head.removeAttribute('title');head.draggable=false;
   head.style.removeProperty('width');head.style.removeProperty('height');
  }
  // The live rail has already resolved modified files and suppressed counts below two.
  const rail=document.getElementById('captainRail');
  crew.replaceChildren(...heads.map((head,i)=>{
   const slot=document.createElement('div');
   slot.dataset.faceSide=tasks.length?rail.children[i]?.dataset.faceSide||'':prefs.faceSide(samples[i]);
   slot.append(head);
   const badge=rail.children[i]?.querySelector('.captain-extra:not([hidden])');
   if(badge)slot.dataset.files=badge.textContent;
   return slot;
  }));
  const overflow=rail.querySelector('.captain-overflow');
  if(overflow)crew.append(overflow.cloneNode(true));
 }
 function hit(x,y){
  // Use viewport coordinates throughout, including in the scaled notch preview.
  const box=screen.getBoundingClientRect();
  if(x<box.left||x>box.right||y<box.top||y>box.bottom)return;
  const pad=Math.min(12,box.width*.025);
  const target=edges.find(b=>{
   const r=b.getBoundingClientRect();
   return x>=r.left-pad&&x<=r.right+pad&&y>=r.top-pad&&y<=r.bottom+pad;
  });
  if(target)return target;
  // The placed strip can extend past the original glass target.
  if(!dock.classList.contains('moving')){
   const r=dock.getBoundingClientRect();
   const left=Math.min(r.left,crew.getBoundingClientRect().left);
   if(x>=left-pad&&x<=r.right+pad&&y>=r.top-pad&&y<=r.bottom+pad)
    return edges.find(b=>edgeOf(b)===dock.dataset.edge);
  }
 }
 function end(target){
  if(!drag)return;
  const {pointerId,source,moved}=drag;
  drag=null;skipClick=moved;
  if(source.hasPointerCapture(pointerId))source.releasePointerCapture(pointerId);
  screen.classList.remove('dragging');
  select(moved&&target?target:selected);
 }
 function start(e){
  if(!e.isPrimary||e.button!==0||drag)return;
  skipClick=false;
  const source=selected;
  source.setPointerCapture(e.pointerId);
  const rect=crew.getBoundingClientRect();
  const onCrew=e.clientX>=rect.left&&e.clientX<=rect.right&&e.clientY>=rect.top&&e.clientY<=rect.bottom;
  drag={source,pointerId:e.pointerId,x:e.clientX,y:e.clientY,moved:false,
   dx:onCrew?rect.left+rect.width/2-e.clientX:0,dy:onCrew?rect.top+rect.height/2-e.clientY:0};
 }
 dock.onpointerdown=start;
 for(const b of edges){
  b.onclick=e=>{
   if(!skipClick||!e.detail)select(b);
   skipClick=false;
  };
  b.onkeydown=e=>{
   const side={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'top',ArrowDown:'bottom'}[e.key];
   if(!side||drag)return;
   e.preventDefault();
   const target=edges.find(button=>edgeOf(button)===side);
   select(target);target.focus({preventScroll:true});
  };
  b.onpointerdown=e=>{
   if(b===selected)start(e);
   else if(!drag)skipClick=false;
  };
 }
 screen.onpointermove=e=>{
  if(drag?.pointerId!==e.pointerId)return;
  if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4)return;
  drag.moved=true;screen.classList.add('dragging');
  const box=screen.getBoundingClientRect();
  dock.style.setProperty('--x',100*(e.clientX+drag.dx-box.left)/box.width+'%');
  dock.style.setProperty('--y',100*(e.clientY+drag.dy-box.top)/box.height+'%');
  show(hit(e.clientX,e.clientY));
 };
 screen.onpointerup=e=>{
  if(drag?.pointerId===e.pointerId)end(hit(e.clientX,e.clientY));
 };
 screen.onlostpointercapture=screen.onpointercancel=e=>{
  if(drag?.pointerId===e.pointerId)end();
 };
 // Cancel the drag before the enclosing panel's Escape handler runs.
 document.addEventListener('keydown',e=>{
  if(drag&&e.key==='Escape'){e.preventDefault();end()}
 },true);
 window.addEventListener('blur',()=>end());
 select(selected);applyEdge();
 return {
  update(rows){tasks=rows;draw()},
  syncEdge,
  // A drop on the real desktop takes precedence over an uncommitted
  // choice in the miniature. Keep both views and the stored edge in sync.
  dockTo(edge){
   const button=edges.find(b=>edgeOf(b)===edge);
   if(!button||drag)return;
   select(button);
   commit();
   applyEdge();
  },
  sync(){
   end();
   if(panel.closest('[hidden]')){
    commit();
    if(!dropdown.inert)applyEdge();
   }else draw();
  }
 };
};
