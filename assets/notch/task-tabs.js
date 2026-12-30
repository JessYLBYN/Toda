// Only a shared captain has an interactive title. Rows retain their original
// transport identity, even when a smaller skin groups multiple conversations.
window.TodaTaskTabs=function(activate){
 const get=id=>document.getElementById(id);
 const title=get('taskSwitcher'),list=get('taskTabs');
 const alerts=get('taskAlerts'),unread=get('unreadTasks'),more=get('moreUnreadTasks');
 const items=new WeakMap(),shortcuts=new WeakMap();
 let rows=[],selected;
 function close(restore=false){
  if(list.hidden)return;
  list.hidden=true;
  title.setAttribute('aria-expanded','false');
  if(restore&&!title.hidden)title.focus({preventScroll:true});
 }
 function focus(row){
  const item=items.get(row);
  item.focus({preventScroll:true});
  const top=item.offsetTop-5,bottom=top+item.offsetHeight+10;
  if(top<list.scrollTop)list.scrollTop=top;
  else if(bottom>list.scrollTop+list.clientHeight)list.scrollTop=bottom-list.clientHeight;
 }
 function open(){
  if(!rows.length)return;
  title.setAttribute('aria-expanded','true');
  list.hidden=false;
  focus(selected);
 }
 function choose(row){
  if(!rows.includes(row))return;
  close(true);
  activate(row);
 }
 title.onclick=()=>list.hidden?open():close(true);
 more.onclick=open;
 title.onkeydown=e=>{
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   e.preventDefault();open();
  }else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
   const delta=(e.key==='ArrowRight'?1:-1)*(title.dir==='rtl'?-1:1);
   e.preventDefault();
   choose(rows[(rows.indexOf(selected)+delta+rows.length)%rows.length]);
  }
 };
 list.onkeydown=e=>{
  const index=Array.prototype.indexOf.call(list.children,e.target);
  const i=({ArrowUp:index-1,ArrowDown:index+1,Home:0,End:rows.length-1})[e.key];
  if(i===undefined)return;
  e.preventDefault();
  focus(rows[(i+rows.length)%rows.length]);
 };
 function dismiss(e){
  if(!list.hidden&&!title.contains(e.target)&&!list.contains(e.target))close();
 }
 document.addEventListener('pointerdown',dismiss,true);
 document.addEventListener('focusin',dismiss,true);
 document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||list.hidden)return;
  e.preventDefault();e.stopPropagation();close(true);
 },true);
 // A native collapse or a navigation shortcut need not move browser focus.
 const observer=new MutationObserver(()=>{
  if(get('chatPanel').hidden||get('dropdown').inert)close();
 });
 observer.observe(get('chatPanel'),{attributeFilter:['hidden']});
 observer.observe(get('dropdown'),{attributeFilter:['inert']});
 function paint(current,tint){
  rows=current.group.length>1?current.group:[];
  title.hidden=!rows.length;
  get('threadTask').hidden=!!rows.length;
  if(current!==selected||!rows.length)close();
  selected=current;
  if(!rows.length){
   list.replaceChildren();
   alerts.hidden=true;unread.replaceChildren();
   return;
  }
  title.dir=list.dir=['ar','he','fa'].includes(TodaI18n.locale)?'rtl':'ltr';
  alerts.dir=title.dir;
  list.setAttribute('aria-label',TodaPreferences.labels.taskList);
  list.style.setProperty('--task-tint',tint);
  const names=rows.map(r=>r.task.title||r.task.agentId);
  const seen=new Map();
  rows.forEach((row,i)=>{
   let item=items.get(row);
   if(!item){
    item=document.createElement('button');item.type='button';item.tabIndex=-1;
    item.setAttribute('role','menuitemradio');
    const name=document.createElement('b'),badge=document.createElement('span');
    name.dir='auto';name.translate=false;
    badge.hidden=true;badge.setAttribute('aria-hidden','true');
    item.append(name,badge);
    item.onclick=()=>choose(row);
    items.set(row,item);
   }
   const name=names[i],n=(seen.get(name)||0)+1;
   seen.set(name,n);
   const label=names.indexOf(name)===names.lastIndexOf(name)?name:name+' ('+n+')';
   item.title=[label,row.task.agentId,row.task.model].filter(Boolean).join(' · ');
   item.firstChild.textContent=label;
   item.setAttribute('aria-checked',String(row===current));
   if(row===current)title.firstElementChild.textContent=label;
   if(list.children[i]!==item)list.insertBefore(item,list.children[i]||null);
  });
  while(list.children.length>rows.length)list.lastElementChild.remove();
  if(!list.hidden&&!list.contains(document.activeElement))focus(current);
 }
 function badges(indicator){
  if(!rows.length)return;
  for(const row of rows){
   const item=items.get(row);
   indicator(item.lastChild,row.unread,row.quiet);
   item.setAttribute('aria-label',[item.firstChild.textContent,row.hint].filter(Boolean).join(' · '));
  }
  // Name the actual source. Never put another task's alert on the open title.
  const pending=rows.filter(row=>row!==selected&&(row.unread||row.quiet))
   .sort((a,b)=>Number(!!b.unread)-Number(!!a.unread)||b.last-a.last);
  alerts.hidden=!pending.length;
  const visible=pending.slice(0,2);
  visible.forEach((row,i)=>{
   let link=shortcuts.get(row);
   if(!link){
    link=document.createElement('button');link.type='button';
    const name=document.createElement('b'),badge=document.createElement('span');
    name.dir='auto';name.translate=false;
    badge.setAttribute('aria-hidden','true');
    link.append(name,badge);
    link.onclick=()=>{
     const focused=link.matches(':focus-visible');
     choose(row);
     if(focused)title.focus({preventScroll:true});
    };
    shortcuts.set(row,link);
   }
   const item=items.get(row);
   link.firstChild.textContent=item.firstChild.textContent;
   link.title=item.title;
   link.setAttribute('aria-label',item.getAttribute('aria-label'));
   indicator(link.lastChild,row.unread,row.quiet);
   if(unread.children[i]!==link)unread.insertBefore(link,unread.children[i]||null);
  });
  while(unread.children.length>visible.length)unread.lastElementChild.remove();
  more.hidden=pending.length<=visible.length;
  if(!more.hidden){
   more.textContent='+'+(pending.length-visible.length);
   more.setAttribute('aria-label',TodaPreferences.labels.taskList+' '+more.textContent);
  }
  title.setAttribute('aria-label',[title.firstElementChild.textContent,TodaPreferences.labels.taskList].join(' · '));
 }
 return {paint,badges};
};
