// Captain tags identify transport threads. Tabs retain their own task and draft,
// even when multiple transport threads share a single face in a smaller skin.
window.TodaThreads = function ({captains,chat,open,render,visit}) {
 const get=id=>document.getElementById(id);
 const {strings:s}=window.TodaI18n,prefs=window.TodaPreferences;
 const rail=get('chatMembers'),log=get('messages'),panel=get('chatPanel');
 const threads=new Map(),pendingReads=new Map();
 let current=null,sequence=0,initialized=false,active=new Map(),connected=new Set();
 let groups=[],picked=0;
 const taskTabs=window.TodaTaskTabs(activate);
 function* allRows(){
  for(const row of threads.values()){yield row;yield* row.extra}
 }
 function activate(row){select(row);visit(row.tag)}
 const label=t=>s[({running:'runningState',executing:'runningState'})[t.status.toLowerCase()]||t.status.toLowerCase()]||t.status;
 const visible=row=>row===current && !document.hidden && get('preferences').hidden && !get('connections')?.open &&
  !get('dropdown').inert && get('menuContents').classList.contains('ready') &&
  !panel.hidden;
 for(const person of captains.roster){
  const button=document.createElement('button'),badge=document.createElement('span');
  const row={...person,button,badge,items:[],last:0,read:0,task:null,extra:[]};
  threads.set(person.tag,row);
  button.type='button';button.className='chat-person';button.dataset.thread=person.tag;
  button.translate=false;
  button.setAttribute('aria-pressed','false');
  button.setAttribute('aria-controls','chatPanel');
  badge.setAttribute('aria-hidden','true');badge.hidden=true;
  button.append(badge);
  button.onkeydown=event=>{
   const target=({ArrowUp:button.previousElementSibling,ArrowDown:button.nextElementSibling,
    Home:rail.firstElementChild,End:rail.lastElementChild})[event.key];
   if(target){event.preventDefault();target.focus()}
  };
 }
 function order(refreshHeader=false){
  const sorted=[...threads.values()].sort((a,b)=>b.last-a.last||parseInt(a.id)-parseInt(b.id));
  // Never drop a conversation, an attached agent or a saved draft to fit a
  // smaller skin. Only empty, unassigned contacts may leave the sidebar.
  const selected=current?.tag||prefs.panel.thread;
  const contacts=sorted.filter(row=>!row.task&&(row.last||row.tag===selected||connected.has(row.tag)||
   row.draft?.text||row.draft?.files.length||row.draft?.reply)).map(row=>parseInt(row.id));
  const cast=captains.matchCast?.(active,contacts);
  const working=new Map();
  groups=[];
  // Allocation order, unlike inbox order, is unaffected by unread messages.
  for(const n of active.keys()){
   const row=threads.get('Captain-'+n),art=cast?.get(n)??n;
   if(!working.has(art))working.set(art,[]);
   working.get(art).push(row,...row.extra);
  }
  groups.push(...working.values());
  for(const row of sorted)if(!row.task&&(!cast||cast.has(parseInt(row.id))))groups.push([row]);
  for(const group of groups){
   const owner=group[0],art=cast?.get(parseInt(owner.id))??parseInt(owner.id);
   owner.latest=0;
   for(const row of group){
    row.group=group;
    owner.latest=Math.max(owner.latest,row.last);
    if(row.art!==art||row.skin!==prefs.state.skin){
     row.art=art;row.skin=prefs.state.skin;
     for(const {node,message} of row.items)if(message.choice)decorateChoice(node,row);
    }
   }
  }
  groups.sort(([a],[b])=>Number(!!b.task)-Number(!!a.task)||b.latest-a.latest||
   (b.task?.startedAt||0)-(a.task?.startedAt||0)||parseInt(a.id)-parseInt(b.id));
  const shown=new Set(groups.map(([owner])=>owner.button));
  for(const row of threads.values())if(!shown.has(row.button)){
   row.button.remove();row.src=null;
  }
  let index=0;
  for(const group of groups){
   const owner=group[0],{button,art}=owner;
   const selected=group.reduce((a,b)=>(b.picked||0)>(a.picked||0)?b:a);
   const task=selected.task;
   button.onclick=()=>activate(selected);
   button.setAttribute('aria-pressed',String(group.includes(current)&&!panel.hidden));
   const src=[prefs.state.skin,art,task?.id,task?.status,task?.title,task?.finish].join('|');
   if(owner.src!==src){
    owner.src=src;
    const face=captains.avatar(task,42,owner);
    owner.defaultTitle=task?owner.name+' · '+task.title:owner.name;
    button.title=face.title=owner.defaultTitle;
    button.classList.toggle('unassigned',!task);
    button.replaceChildren(face,owner.badge);
    if(group.includes(current))refreshHeader=true;
   }
   if(rail.children[index]!==button)rail.insertBefore(button,rail.children[index]||null);
   index++;
  }
  if(current&&refreshHeader)header();
  return groups[0]?.[0];
 }
 function indicator(el,count,quiet){
  el.hidden=!count&&!quiet;
  el.className=count?'unread-count':'quiet-dot';
  el.textContent=count>99?'99+':count?String(count):'';
 }
 function badges(){
  for(const row of allRows()){
   let count=0,quiet=false;
   for(const {message:m} of row.items){
    if(m.id<=row.read||m.author==='You'||(m.choice?.external&&!m.requiresConfirmation))continue;
    if(m.requiresConfirmation){if(prefs.state.confirm)count++}
    else if(prefs.state.quiet)quiet=true;
   }
   row.unread=count;row.quiet=quiet;
   row.hint=count?s.unread.replace('{n}',count):quiet?s.notificationTitle:'';
  }
  for(const group of groups){
   const row=group[0],count=group.reduce((n,r)=>n+r.unread,0),quiet=group.some(r=>r.quiet);
   indicator(row.badge,count,quiet);
   const hint=count?s.unread.replace('{n}',count):quiet?s.notificationTitle:'';
   const updates=group.length>1?group.filter(r=>r.hint).map(r=>r.task.title||r.task.agentId):[];
   const tooltip=updates.length?[row.name,...updates].join(' · '):row.defaultTitle;
   if(row.button.title!==tooltip)row.button.title=row.button.firstElementChild.title=tooltip;
   const description=[row.name,row.task?label(row.task):s.empty,hint,...updates].filter(Boolean).join(' · ');
   if(row.button.getAttribute('aria-label')!==description)row.button.setAttribute('aria-label',description);
  }
  taskTabs.badges(indicator);
 }
 // Only acknowledge the open conversation. Failed writes retry on the next inbox poll.
 function syncRead(row){
  if(!chat||pendingReads.has(row.tag)||row.read<=(row.saved||0))return;
  // The service stores a single high-water mark per tag. Never skip over
  // an unread message in a sibling tab sharing that tag.
  const root=threads.get(row.tag);
  let id=row.read;
  if(root.extra.length){
   const peers=[root,...root.extra];
   const firstUnread=Math.min(...peers.map(r=>r.items.find(e=>e.message.id>r.read)?.message.id??Infinity));
   id=Math.max(0,...peers.flatMap(r=>r.items.map(e=>e.message.id).filter(n=>n<firstUnread)));
   if(id<=(root.saved||0))return;
  }
  pendingReads.set(row.tag,id);
  chat.post('read',{threadId:row.tag,id}).then(()=>{
   root.saved=Math.max(root.saved||0,id);
  }).catch(()=>{}).finally(()=>pendingReads.delete(row.tag));
 }
 function read(){
  if(!current||!visible(current)||current.read>=current.last)return;
  current.read=current.last;
  syncRead(current);
  badges();
 }
 const progress=window.TodaTaskProgress({captains,prefs});
 // A thread can receive questions even when there is no progress rail.
 function decorateChoice(node,row){
  if(node.dataset.choiceState)return;
  const face=captains.avatar(null,36,row);
  face.className='choice-face';
  face.setAttribute('aria-hidden','true');
  const old=node.querySelector('.choice-face');
  if(old)old.replaceWith(face);
  else node.prepend(face);
 }
 function header(){
  const {task}=current,{name}=current.group[0];
  log.dataset.choiceSkin=prefs.state.skin;
  const palette=prefs.colors(current.art);
  taskTabs.paint(current,palette[0]);
  ['start','middle','end'].forEach((key,i)=>log.style.setProperty('--choice-'+key,palette[i]));
  get('chatName').textContent=name;
  get('threadTask').textContent=task?.title||current.returnTitle||s.empty;
  const state=get('threadState');
  state.dataset.state=task?.status.toLowerCase()||'';
  state.hidden=!task||['running','executing'].includes(state.dataset.state);
  state.textContent=state.hidden?'':label(task);
  progress.render(current);
  log.setAttribute('aria-label',s.messages+' · '+name);
  get('chatInput').placeholder=s.message+' · '+name;
  get('chatInput').setAttribute('aria-label',s.message+' · '+name);
 }
 function select(row){
  if(row===current)return read();
  open(row,current);
  current?.group[0].button.setAttribute('aria-pressed','false');
  current=row;
  current.picked=++picked;
  order(true);
  log.replaceChildren(...row.items.map(entry=>entry.node).filter(node=>!node.hidden));
  log.scrollTop=log.scrollHeight;
  read();badges();
 }
 function assign(tasks){
  active=new Map();
  for(const task of tasks){
   const n=parseInt(task.captainId);
   if(!threads.has('Captain-'+n))continue;
   if(!active.has(n))active.set(n,[]);
   active.get(n).push(task);
  }
  const prior=current?.group;
  let replacement=null;
  for(const [tag,root] of threads){
   const list=active.get(parseInt(root.id))||[],old=[root,...root.extra];
   const byId=new Map(old.map(row=>[row.task?.id,row]));
   const {id,name,button,badge}=root;
   const rows=list.map((task,i)=>{
    const row=byId.get(task.id)||
     (!i&&!list.some(t=>byId.has(t.id))?root:{id,tag,name,button,badge,items:[],last:0,read:0});
    row.task=task;row.shared=list.length>1;row.extra=[];
    return row;
   });
   if(!rows.length){
    const idle=old.includes(current)?current:root;
    idle.task=null;idle.shared=false;idle.extra=[];
    rows.push(idle);
   }
   const first=rows[0];
   first.extra=rows.slice(1);
   if(first!==root){first.src=null;threads.set(tag,first)}
   if(old.includes(current)&&!rows.includes(current))replacement=first;
  }
  // When the selected task ends, keep the user with the same working face.
  if(!current?.task&&prior?.length>1)replacement=prior.find(r=>r.task&&threads.get(r.tag)===r)||replacement;
  if(replacement&&replacement!==current)select(replacement);
  else order(true);
  badges();
  // The desktop uses the same captain groups as Chat, in first-task order.
  // Inbox activity and switching tasks must not move a face on the edge.
  return [...active.keys()].map(n=>threads.get('Captain-'+n))
   .filter(row=>row===row.group[0]).map(row=>row.group.map(member=>member.task));
 }
 function ingest(message){
  const own=message.author==='You';
  const threadId=message.threadId||(own?(message.mentions?.length===1?message.mentions[0]:null):message.author);
  const root=threads.get(threadId);
  if(!root||(!own&&message.author!==root.tag))return;
  const scope=message.taskId||message.activity?.scope;
  const sibling=root.extra.find(r=>r.task.id===scope);
  // A completion event can arrive in the snapshot that removes its tab.
  // Do not append that event to another task now using the same address.
  if(message.taskId&&root.task&&root.task.id!==message.taskId&&!sibling)return;
  const row=sibling||root;
  const m={...message,threadId,id:message.id??++sequence,
   requiresConfirmation:!own&&message.kind!=='status'&&(message.requiresConfirmation??message.mentions?.includes('self')??false)};
  const node=render(m);
  if(m.choice)decorateChoice(node,row);
  row.items.push({message:m,node});
  row.last=m.id;
  if(row===current&&!node.hidden){
   log.append(node);
   if(visible(row))log.scrollTop=log.scrollHeight;
  }
  return {row,message:m};
 }
 function update(messages=[],{oldest,readThrough={},history=false,notify,pendingChoices,choices={},agentSession,localSenders,agentRoutes}={}){
  if(agentSession!==undefined||localSenders!==undefined||agentRoutes!==undefined)
   connected=new Set([agentSession?.captain,...(localSenders||[]),...Object.keys(agentRoutes||{})]);
  let refreshTitle=false;
  for(const row of allRows()){
   if(agentRoutes!==undefined||agentSession!==undefined){
    const title=!row.task&&agentRoutes?.[row.tag]?.returnTitle||'';
    if(row===current&&row.returnTitle!==title)refreshTitle=true;
    row.returnTitle=title;
    row.activityScope=row.shared?row.task.id:
     agentSession?.captain===row.tag?agentSession.binding:agentRoutes?.[row.tag]?.scope;
   }
   if(oldest&&row.items[0]?.message.id<oldest){
    row.items=row.items.filter(entry=>entry.message.id>=oldest);
    row.last=row.items.at(-1)?.message.id||0;
   }
   row.saved=Math.max(row.saved||0,readThrough[row.tag]||0);
   row.read=Math.max(row.saved,row.read);
   if(row.last)syncRead(row);
  }
  for(const message of messages){
   const added=ingest(message);
   if(!added)continue;
   const {row,message:m}=added;
   if(row.draft?.id && row.draft.id===m.clientId){
    for(const file of row.draft.files)URL.revokeObjectURL(file.url);
    row.draft=null;
   }
   if(prefs.state.confirm&&!history&&m.requiresConfirmation&&m.id>row.read&&!visible(row))notify?.(m.id);
  }
  if(pendingChoices){
   for(const row of allRows())for(const {node} of row.items)
    node.updateChoice?.(pendingChoices,choices);
  }
  const first=order();
  if(!initialized){select(threads.get(prefs.panel.thread)||first);initialized=true}
  if(current&&refreshTitle)header();
  else if(current)progress.render(current);
  badges();read();
 }
 function show(){
  if(!current)return;
  current.group[0].button.setAttribute('aria-pressed',String(!panel.hidden));
  if(!visible(current))return;
  progress.recenter();
  log.scrollTop=log.scrollHeight;read();
 }
 const observer=new MutationObserver(show);
 for(const [id,attr] of [['chatPanel','hidden'],['menuContents','class'],['dropdown','inert'],['connections','open'],['preferences','hidden']]){
  if(get(id))observer.observe(get(id),{attributes:true,attributeFilter:[attr]});
 }
 document.addEventListener('visibilitychange',show);
 function language(){
  rail.setAttribute('aria-label',s.selectCaptain);
  panel.lang=window.TodaI18n.locale;
  for(const row of allRows())for(const {node,message} of row.items){
   const actions=node.querySelector('.message-actions');
   if(actions){
    const [reply,...reactions]=actions.children;
    reply.textContent=s.reply;
    reactions.forEach((button,i)=>button.setAttribute('aria-label',[s.like,s.heart,s.celebrate][i]));
   }
   if(message.author==='You')node.querySelector('.author').textContent=s.you;
  }
  if(current)header();
 }
 language();
 window.addEventListener('toda:preference',({detail})=>{
  if(detail==='language')language();
  badges();
 });
 return {assign,update,stateName:label,get current(){return current}};
};
