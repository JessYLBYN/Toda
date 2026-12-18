// The task owns the step number. Scrolling only changes which steps can be seen.
window.TodaTaskProgress = function ({captains,prefs}) {
 const rail=document.getElementById('taskProgress'),compact=document.getElementById('compactStage');
 const list=rail.querySelector('.stage-list'),tip=rail.querySelector('.stage-tip');
 const reduced=matchMedia('(prefers-reduced-motion:reduce)');
 let current,planKey,layoutKey,returnTimer,hoverTimer,pointed,returning=false;

 function dismiss(){
  clearTimeout(hoverTimer);
  pointed?.removeAttribute('aria-describedby');
  pointed=null;
  tip.hidden=true;
 }
 function explain(item){
  dismiss();
  if(!item||!list.contains(item))return;
  pointed=item;
  const title=document.createElement('strong'),body=document.createElement('span');
  title.dir=body.dir='auto';
  title.textContent=item.getAttribute('aria-label');
  body.textContent=item.dataset.detail||title.textContent;
  const name=item.querySelector('.stage-name');
  const abbreviated=!name.clientWidth||name.scrollWidth>name.clientWidth;
  tip.replaceChildren(body);
  if(abbreviated&&title.textContent!==body.textContent)tip.prepend(title);
  tip.hidden=false;
  item.setAttribute('aria-describedby',tip.id);
  // The bubble is a sibling of the clipped list so the edge mask never fades it.
  const y=item.offsetTop-list.scrollTop+(item.offsetHeight-tip.offsetHeight)/2;
  tip.style.top=Math.max(3,Math.min(y,list.clientHeight-tip.offsetHeight-3))+'px';
 }
 function middle(item){
  // The leading spacer already centres the first step. Subtract its offset so
  // fractional panel heights don't introduce an extra pixel of rounding.
  return item.offsetTop-list.firstElementChild.offsetTop;
 }
 function edges(){
  if(!current||!list.clientHeight)return;
  const top=list.scrollTop,bottom=top+list.clientHeight;
  const first=list.firstElementChild,last=list.lastElementChild;
  const above=top-first.offsetTop,below=last.offsetTop+last.offsetHeight-bottom;
  list.toggleAttribute('data-above',above>1);
  list.toggleAttribute('data-below',below>1);
  list.style.setProperty('--above-distance',Math.max(0,above*2)+'px');
  list.style.setProperty('--below-distance',Math.max(0,below*2)+'px');
 }
 function recenter(animate=false){
  clearTimeout(returnTimer);
  dismiss();
  returning=false;
  if(!current||!list.clientHeight)return;
  const target=middle(current);
  const last=list.lastElementChild;
  list.toggleAttribute('data-scroll',target>list.firstElementChild.offsetTop+1 ||
   target+list.clientHeight<last.offsetTop+last.offsetHeight-1);
  returning=animate&&!reduced.matches&&Math.abs(target-list.scrollTop)>1;
  list.scrollTo({top:target,behavior:returning?'smooth':'instant'});
  edges();
 }
 function settle(){
  clearTimeout(returnTimer);
  if(!current||Math.abs(list.scrollTop-middle(current))<=1){returning=false;return}
  if(!returning)returnTimer=setTimeout(()=>recenter(true),3000);
 }
 list.addEventListener('scroll',()=>{
  dismiss();
  edges();
  settle();
  if(!returning&&matchMedia('(hover:hover)').matches&&list.matches(':hover')){
   hoverTimer=setTimeout(()=>explain(list.querySelector('li:hover')),140);
  }
 },{passive:true});
 for(const type of ['wheel','touchstart']){
  list.addEventListener(type,()=>{returning=false;settle()},{passive:true});
 }
 list.addEventListener('pointermove',e=>{
  const item=e.target.closest('li');
  if(e.pointerType==='mouse'&&!returning&&pointed!==item)explain(item);
 });
 list.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')dismiss()});
 list.addEventListener('focusout',dismiss);
 list.addEventListener('focusin',e=>explain(e.target.closest('li')));
 list.addEventListener('click',e=>explain(e.target.closest('li')));
 list.addEventListener('keydown',e=>{
  const item=e.target.closest('li');
  if(!item)return;
  const next={ArrowUp:item.previousElementSibling,ArrowDown:item.nextElementSibling,
   Home:list.firstElementChild,End:list.lastElementChild}[e.key];
  if(!next)return;
  e.preventDefault();
  returning=false;
  next.focus({preventScroll:true});
  if(list.hasAttribute('data-scroll'))list.scrollTop=middle(next);
  requestAnimationFrame(()=>{if(document.activeElement===next)explain(next)});
 });
 new ResizeObserver(()=>recenter()).observe(list);

 function updateText(item,{label,detail}){
  item.dataset.detail=typeof detail==='string'?detail.trim():'';
  item.setAttribute('aria-label',label);
  item.querySelector('.stage-name').textContent=label;
 }
 function render(person){
  const {task}=person;
  const {stages,step}=task?.progress||{};
  const valid=Array.isArray(stages)&&Number.isInteger(step)&&step>=1&&step<=stages.length&&
   stages.every(s=>typeof s?.label==='string'&&s.label.trim());
  const layout=valid?JSON.stringify([prefs.state.skin,person.id,task.id,task.startedAt,step,stages.length]):null;
  const key=valid?JSON.stringify([layout,stages]):null;
  if(planKey===key)return;
  planKey=key;
  compact.textContent=valid?step+'/'+stages.length+' · '+stages[step-1].label:'';
  // Late summaries should preserve focus and the reader's three-second scroll timer.
  if(valid&&layout===layoutKey){
   stages.forEach((stage,i)=>updateText(list.children[i],stage));
   if(pointed)explain(pointed);
   return;
  }
  layoutKey=layout;
  clearTimeout(returnTimer);
  dismiss();
  current=null;
  rail.hidden=compact.hidden=!valid;
  list.replaceChildren();
  if(!valid)return;
  const [start,middleColor,end]=prefs.colors(parseInt(person.id));
  for(const [name,value] of Object.entries({start,middle:middleColor,end}))
   rail.style.setProperty('--stage-'+name,value);
  // Keep visual, keyboard and screen reader order aligned with the task plan.
  const items=document.createDocumentFragment();
  for(const [i,stage] of stages.entries()){
   const item=document.createElement('li'),marker=document.createElement('span');
   const title=document.createElement('span');
   item.tabIndex=i+1===step?0:-1;
   item.dataset.phase=i+1<step?'done':i+1===step?'current':'next';
   title.className='stage-name';title.dir='auto';
   marker.className='stage-marker';marker.setAttribute('aria-hidden','true');
   if(i+1===step){
    current=item;
    item.setAttribute('aria-current','step');
    marker.append(captains.avatar(null,28,person));
   }
   item.append(title,marker);
   updateText(item,stage);
   items.append(item);
  }
  list.append(items);
  recenter();
 }
 return {render,recenter};
};
