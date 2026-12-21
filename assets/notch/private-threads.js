// Captain IDs, never translated labels or a task's position, identify conversations.
window.TodaThreads = function ({captains,chat,open,render,visit}) {
 const get=id=>document.getElementById(id);
 const {strings:s}=window.TodaI18n,prefs=window.TodaPreferences;
 const rail=get('chatMembers'),log=get('messages'),panel=get('chatPanel');
 const threads=new Map(),pendingReads=new Map();
 let current=null,sequence=0,initialized=false,active=[],connected=new Set();
 const label=t=>s[({running:'runningState',executing:'runningState'})[t.status.toLowerCase()]||t.status.toLowerCase()]||t.status;
 const visible=row=>row===current && !document.hidden && get('preferences').hidden && !get('connections')?.open &&
  !get('dropdown').inert && get('menuContents').classList.contains('ready') &&
  !panel.hidden;
 for(const person of captains.roster){
  const button=document.createElement('button'),badge=document.createElement('span');
  const row={...person,button,badge,items:[],last:0,read:0,task:null};
  threads.set(person.tag,row);
  button.type='button';button.className='chat-person';button.dataset.thread=person.tag;
  button.translate=false;
  button.setAttribute('aria-pressed','false');
  button.setAttribute('aria-controls','chatPanel');
  badge.setAttribute('aria-hidden','true');badge.hidden=true;
  button.append(badge);
  button.onclick=()=>{select(row);visit(row.tag)};
  button.onkeydown=event=>{
   const target=({ArrowUp:button.previousElementSibling,ArrowDown:button.nextElementSibling,
    Home:rail.firstElementChild,End:rail.lastElementChild})[event.key];
   if(target){event.preventDefault();target.focus()}
  };
 }
 function order(refreshHeader=false){
  const sorted=[...threads.values()].sort((a,b)=>Number(!!b.task)-Number(!!a.task) ||
   b.last-a.last || (b.task?.startedAt||0)-(a.task?.startedAt||0) ||
   parseInt(a.id)-parseInt(b.id));
  // Never drop a conversation, an attached agent or a saved draft to fit a
  // smaller skin. Only empty, unassigned contacts may leave the sidebar.
  const selected=current?.tag||prefs.panel.thread;
  const contacts=sorted.filter(row=>!row.task&&(row.last||row.tag===selected||connected.has(row.tag)||
   row.draft?.text||row.draft?.files.length||row.draft?.reply)).map(row=>parseInt(row.id));
  const cast=captains.matchCast?.(active,contacts);
  let first,index=0;
  for(const row of sorted){
   const {button,task}=row,n=parseInt(row.id);
   if(cast&&!cast.has(n)){
    button.remove();
    row.src=null;
    continue;
   }
   first??=row;
   const art=cast?.get(n)??n;
   const src=[prefs.state.skin,art,task?.id,task?.status,task?.title,task?.finish].join('|');
   if(row.src!==src){
    row.src=src;
    row.art=art;
    const face=captains.avatar(task,42,row);
    button.title=face.title=task?row.name+' · '+task.title:row.name;
    button.classList.toggle('unassigned',!task);
    button.replaceChildren(face,row.badge);
    for(const {node,message} of row.items)if(message.choice)decorateChoice(node,row);
    if(row===current)refreshHeader=true;
   }
   const i=index++;
   if(rail.children[i]!==button)rail.insertBefore(button,rail.children[i]||null);
  }
  if(current&&refreshHeader)header();
  return first;
 }
 function indicator(el,count,quiet){
  el.hidden=!count&&!quiet;
  el.className=count?'unread-count':'quiet-dot';
  el.textContent=count>99?'99+':count?String(count):'';
 }
 function badges(){
  for(const row of threads.values()){
   let count=0,quiet=false;
   for(const {message:m} of row.items){
    if(m.id<=row.read||m.author==='You')continue;
    if(m.requiresConfirmation){if(prefs.state.confirm)count++}
    else if(prefs.state.quiet)quiet=true;
   }
   indicator(row.badge,count,quiet);
   const hint=count?s.unread.replace('{n}',count):quiet?s.notificationTitle:'';
   const description=[row.name,row.task?label(row.task):s.empty,hint].filter(Boolean).join(' · ');
   if(row.button.getAttribute('aria-label')!==description)row.button.setAttribute('aria-label',description);
  }
 }
 // Only acknowledge the open conversation. Failed writes retry on the next inbox poll.
 function syncRead(row){
  if(!chat||pendingReads.has(row.tag)||row.read<=(row.saved||0))return;
  const id=row.read;
  pendingReads.set(row.tag,id);
  chat.post('read',{threadId:row.tag,id}).then(()=>{
   row.saved=Math.max(row.saved||0,id);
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
  const {name,task}=current;
  log.dataset.choiceSkin=prefs.state.skin;
  const palette=prefs.colors(current.art);
  ['start','middle','end'].forEach((key,i)=>log.style.setProperty('--choice-'+key,palette[i]));
  get('chatName').textContent=name;
  get('threadTask').textContent=task?.title||s.empty;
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
  current?.button.setAttribute('aria-pressed','false');
  current=row;row.button.setAttribute('aria-pressed',String(!panel.hidden));
  header();
  log.replaceChildren(...row.items.map(entry=>entry.node).filter(node=>!node.hidden));
  log.scrollTop=log.scrollHeight;
  read();
 }
 function assign(tasks){
  const byCaptain=new Map();
  for(const task of tasks)byCaptain.set('Captain-'+parseInt(task.captainId),task);
  active=[...byCaptain.values()].map(task=>parseInt(task.captainId));
  for(const row of threads.values())row.task=byCaptain.get(row.tag);
  order(true);badges();
 }
 function ingest(message){
  const own=message.author==='You';
  const threadId=message.threadId||(own?(message.mentions?.length===1?message.mentions[0]:null):message.author);
  const row=threads.get(threadId);
  if(!row||(!own&&message.author!==row.tag))return;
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
  for(const row of threads.values()){
   if(agentRoutes!==undefined||agentSession!==undefined)
    row.activityScope=agentSession?.captain===row.tag?agentSession.binding:agentRoutes?.[row.tag]?.scope;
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
   for(const row of threads.values())for(const {node} of row.items)
    node.updateChoice?.(pendingChoices,choices);
  }
  const first=order();
  if(!initialized){select(threads.get(prefs.panel.thread)||first);initialized=true}
  if(current)progress.render(current);
  badges();read();
 }
 function show(){
  if(!current)return;
  current.button.setAttribute('aria-pressed',String(!panel.hidden));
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
  for(const row of threads.values())for(const {node,message} of row.items){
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
