(() => {
 const get = id => document.getElementById(id), prefs=window.TodaPreferences;
 const tabs=[get('listTab'),get('usageTab')],home=get('openHome'),gear=get('openSettings');
 function display({view,tab,settings}){
  const showHome=!settings&&view==='home';
  home.setAttribute('aria-pressed',String(showHome));
  get('homePanel').hidden=!showHome;
  get('chatPanel').hidden=settings||view!=='chat';
  for(const item of tabs){
   const active=item.id===tab;
   item.setAttribute('aria-selected',String(active));
   item.tabIndex=active?0:-1;
   get(item.getAttribute('aria-controls')).hidden=!active;
  }
  prefs.displaySettings(settings);
 }
 function navigate(changes){
  const next={...prefs.panel,settings:false,...changes};
  if(!window.desk?.tour)prefs.rememberPanel(next);
  display(next);
 }
 const restoreTab=()=>display(prefs.panel);
 restoreTab();
 if(window.desk)window.desk.restoreTab=restoreTab;
 home.onclick=()=>navigate({view:'home'});
 gear.onclick=()=>navigate({settings:true});
 for(const [index,tab] of tabs.entries()){
  tab.onclick=()=>navigate({view:'home',tab:tab.id});
  tab.onkeydown=event=>{
   const target={ArrowLeft:1-index,ArrowRight:1-index,Home:0,End:1}[event.key];
   if(target===undefined)return;
   event.preventDefault();
   tabs[target].focus();tabs[target].click();
  };
 }

 const currentTasks=get('currentTasks'),completedToggle=get('completedToggle'),completedTasks=get('completedTasks');
 const captains=window.notchCaptains;
 const {strings:s}=window.TodaI18n;
 const labelFor=(zh,en)=>window.TodaI18n.locale.startsWith('zh')?zh:en;
 const authorName=tag=>tag==='You'?s.you:captains.displayName(tag);
 const chat=window.notchChat;
 const demo=!chat||new URLSearchParams(location.search).get('captains')==='many';
 function localize(){
  const labels=prefs.labels;
  home.title=labels.home;home.setAttribute('aria-label',labels.home);
  get('sideRail').setAttribute('aria-label',[labels.home,s.chat,labels.settings].join(' · '));
  get('listTab').querySelector('span').textContent=labels.taskList;
  get('usageTab').querySelector('span').textContent=labels.usageDetails;
  get('homeTabs').dir=['ar','fa','he'].includes(TodaI18n.locale)?'rtl':'ltr';
  completedToggle.dir=get('homeTabs').dir;
  get('completedLabel').textContent=labels.completed;
  get('emptyTasks').textContent=labels.noTasks;
  get('sendButton').title=s.send;
  get('attachButton').title=s.attach;
  get('chatPanel').querySelector('.drop-hint').textContent=s.dropAttach;
  get('messages').dataset.empty=s.noMessages;
  get('enableNotify').title=prefs.labels.authorize;
  for(const [id,key] of Object.entries({attachButton:'attach',sendButton:'send',clearReply:'cancelReply',draftFiles:'draftFiles',pet:'taskMenu'}))
   get(id).setAttribute('aria-label',s[key]);
  get('enableNotify').setAttribute('aria-label',prefs.labels.authorize);
 }
 localize();
 function showCompleted(open){
  completedToggle.setAttribute('aria-expanded',String(open));
  completedTasks.hidden=!open;
 }
 completedToggle.onclick=()=>{
  const completedOpen=completedTasks.hidden;
  showCompleted(completedOpen);
  if(!window.desk?.tour)prefs.rememberPanel({...prefs.panel,completedOpen});
 };
 const isCompleted=task=>task.active===false&&/^(completed|done)$/i.test(task.status);
 function taskRow(task) {
  const row = document.createElement('div');
  const ended=task.active===false;
  if(ended)row.dataset.history='';
  row.className = 'running-task';
  row.setAttribute('role', 'listitem');
  row.innerHTML = `
   <span class="task-avatar" role="img" translate="no"></span>
   <div class="task-description"><div class="task-heading"><strong></strong></div><p></p></div>
   <div class="task-runtime"><strong></strong><p></p></div>
  `;
  const captain = row.querySelector('.task-avatar');
  const name = task.captainId?captains.displayName('Captain-'+parseInt(task.captainId,10)):task.agentId;
  if(task.captainId)captain.append(captains.avatar(ended?null:task,40,ended?{id:task.captainId}:null));
  else {
   // Backfilled sessions may have run entirely outside Toda.
   captain.innerHTML='<svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="28" height="24" rx="7"/><path d="m9 12 4 4-4 4m7 0h6"/></svg>';
  }
  captain.setAttribute('aria-label', name);
  captain.title = name;
  const title = row.querySelector('.task-description strong');
  title.textContent = title.title = task.title || task.agentId;
  if(!isCompleted(task)){
   const state=document.createElement('span');
   state.textContent=(ended&&prefs.labels[task.status.toLowerCase()])||threads.stateName(task);
   title.after(state);
  }
  const description = row.querySelector('.task-description p');
  description.textContent = description.title = ended?
   (task.agentId==='codex'?'Codex':task.agentId)+' · '+historyDate.format(task.endedAt):task.description || task.agentId;
  row.querySelector('.task-runtime strong').textContent = task.status==='Inactive'?'—':captains.age(task,true);
  const model = row.querySelector('.task-runtime p');
  model.textContent = model.title = task.model || '—';
  return row;
 }
 let liveTasks=[],recentTasks=[],historyDate;
 function renderHistory(){
  historyDate=new Intl.DateTimeFormat(TodaI18n.locale,{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
  const completed=[],other=[];
  for(const task of recentTasks)(isCompleted(task)?completed:other).push(taskRow(task));
  completedTasks.replaceChildren(...completed);
  get('otherTasks').replaceChildren(...other);
  get('completedCount').textContent=completed.length.toLocaleString(TodaI18n.locale);
  completedToggle.hidden=!completed.length;
  showCompleted(!!completed.length&&prefs.panel.completedOpen);
  get('emptyTasks').hidden=!!(liveTasks.length||recentTasks.length);
 }
 // A task can run for hours without a new snapshot. Refresh just its clock,
 // leaving the animated artwork and the user's scroll position intact.
 let runtimeTimer;
 function syncRuntimes(){
  clearTimeout(runtimeTimer);
  if(!liveTasks.length||get('dropdown').inert||get('homePanel').hidden||get('listPanel').hidden)return;
  liveTasks.forEach((task,i)=>{
   const clock=currentTasks.children[i].querySelector('.task-runtime strong');
   const value=captains.age(task,true);
   if(clock.textContent!==value)clock.textContent=value;
  });
  runtimeTimer=setTimeout(syncRuntimes,1000);
 }
 const runtimeObserver=new MutationObserver(syncRuntimes);
 for(const id of ['dropdown','homePanel','listPanel'])
  runtimeObserver.observe(get(id),{attributeFilter:['hidden','inert']});
 const rail=get('captainRail'),railLimit=5;
 const more=document.createElement('button'),count=document.createElement('span');
 more.type='button';more.className='captain-more';
 more.setAttribute('aria-controls','listPanel');
 more.onpointerenter=more.onfocus=captains.hide;
 count.className='captain-overflow';count.dir='ltr';
 more.append(count);
 function fileCount(task){
  if(Array.isArray(task.modifiedFiles))return new Set(task.modifiedFiles.filter(p=>typeof p==='string'&&p.trim())).size;
  return Number.isSafeInteger(task.modifiedFileCount)&&task.modifiedFileCount>0?task.modifiedFileCount:0;
 }
 function captainSummary(group){
  // Keep raw tasks intact. Deduplicate paths within a task, then sum each
  // task's count, including tasks outside the first five rows on Home.
  const {modifiedFiles,...head}=group[0];
  head.modifiedFileCount=group.reduce((sum,task)=>sum+fileCount(task),0);
  return head;
 }
 function setTasks(snapshot){
  if(!Array.isArray(snapshot))return;
  const tasks=captains.sorted(snapshot);
  liveTasks=tasks;
  // Resolve the skin for all active conversations before painting the strip.
  const crew=threads.assign(tasks);
  // Only the desktop strip and its placement preview are limited.
  const visible=crew.slice(0,railLimit).map(captainSummary),remaining=crew.length-visible.length;
  captains.render(visible,tasks);
  if(remaining){
   count.textContent='+'+remaining;
   count.dataset.digits=String(remaining).length;
   more.setAttribute('aria-label',prefs.labels.taskList+' · '+count.textContent);
   if(more!==rail.lastElementChild)rail.append(more);
  }else more.remove();
  prefs.previewTasks(visible);
  currentTasks.replaceChildren(...tasks.map(taskRow));
  renderHistory();
  syncRuntimes();
 }
 const log = get('messages');
 const input = get('chatInput');
 const replyContext = get('replyContext');
 const rendered = new Map();
 const form = get('chatForm');
 let refresh, draftId = null, sending = false, session=null, mailboxes=[], routes={}, disconnected=false;
 function showConnection(row){
  if(!chat||!row)return;
  const copy=window.TodaRouteCopy();
  // A shared transport tag alone cannot address a particular task.
  const attached=session?.captain===row.tag&&(!row.shared||session.binding===row.task.id);
  const routed=routes[row.tag];
  const route=!demo&&!session&&!disconnected&&(!row.shared||routed?.scope===row.task.id)&&routed;
  const mailbox=!row.shared&&!session&&!routed&&mailboxes.includes(row.tag);
  const codex=window.TodaCodexCopy();
  row.sendRoute=route&&['queue','live','resume','busy'].includes(route.mode)?route.mode:null;
  row.binding=demo?null:attached&&session.online&&!disconnected?session.binding:
   row.sendRoute?route.binding:mailbox?'mailbox':null;
  const readOnly=row.task?.agentId==='codex'?
   [prefs.labels.settings,prefs.labels.generalTab,prefs.labels.agents,'Codex'].join(' → '):copy[0];
  const note=demo?s.demo:disconnected&&!mailbox?copy[0]:attached?session.online?'':session.name+' · '+copy[0]:
   route?.name?window.TodaAgentRouteCopy(route):
   route?.mode==='resume'?window.TodaAgentRouteCopy({...route,name:'Codex'}):
   route?'Codex · '+codex[route.mode==='queue'?1:route.mode==='live'?3:4]:mailbox?copy[1]:readOnly;
  const changed=row.draftBinding&&row.binding&&row.draftBinding!==row.binding;
  form.dataset.changed=changed?'true':'false';
  const manual=attached&&session.handoff&&!demo&&row.binding;
  get('handoffActions').hidden=!manual;
  get('handoffText').hidden=!manual;
  get('handoffText').placeholder=s.message+' · '+row.name;
  get('handoffText').setAttribute('aria-label',s.message+' · '+row.name);
  if(manual){
   form.dataset.handoff=session.handoff;
   form.dataset.binding=session.binding;
   const [copyButton,confirmButton,replyButton]=window.TodaHandoffLabels();
   get('copyHandoff').textContent=copyButton;
   get('confirmHandoff').textContent=confirmButton;
   get('recordHandoff').textContent=replyButton;
  }else{
   delete form.dataset.handoff;
   delete form.dataset.binding;
  }
  status('chatConnection',changed?labelFor('任务已更换，请核对并编辑草稿再发送。','Task changed. Review and edit your draft before sending.'):manual?session.name+' · '+copy[1]:note);
  form.dataset.route=manual?'handoff':row.binding?(mailbox?'mailbox':row.sendRoute||'agent'):'unbound';
  updateSendButton();
 }
 let reply = null;
 let draft = [];
 function updateSendButton(){
  get('sendButton').disabled=sending || form.dataset.changed==='true' || form.dataset.route==='unbound' || (!input.value.trim()&&!draft.length);
 }
 function status(id, text = '') {
  get(id).textContent = text;
  get(id).hidden = !text;
 }
 function draftChanged() {
  draftId = null;
  const row=threads.current;
  if(row){
   row.draftBinding=input.value.trim()||draft.length?row.binding:null;
   if(form.dataset.changed==='true')showConnection(row);
  }
  status('chatStatus');
  updateSendButton();
 }
 function checkFiles(files) {
  if (files.length <= 8 && files.reduce((sum, file) => sum + file.size, 0) <= 10 * 1024 * 1024) return true;
  status('chatStatus', labelFor('每条最多 8 个附件，合计不超过 10 MiB。','Up to 8 files and 10 MiB total per message.'));
  return false;
 }
 const quoteText = message => authorName(message.author) + ' · ' + (message.text.trim() || (message.files||[]).map(f => f.name).join(', ')).slice(0,300);
 function preview(file) {
  const kind = file.type.split('/')[0];
  if (!['image','video'].includes(kind)) return null;
  const media = document.createElement(kind === 'image' ? 'img' : 'video');
  media.src = file.url;
  if (kind === 'image') media.alt = file.name;
  else media.preload = 'metadata';
  return media;
 }
 function drawDraft() {
  const tray = get('draftFiles');
  tray.replaceChildren();
  for (const file of draft) {
   const chip = document.createElement('div');
   chip.className = 'file-chip';
   const media = preview(file);
   const name = document.createElement('span');
   name.textContent = name.title = file.name;
   const remove = document.createElement('button');
   remove.type = 'button'; remove.textContent = '×';
   remove.setAttribute('aria-label',s.remove.replace('{name}',file.name));
   remove.onclick = () => {
    if (sending) return;
    draft = draft.filter(entry => entry !== file);
    URL.revokeObjectURL(file.url);
    draftChanged();
    drawDraft();
   };
   if (media) chip.append(media);
   chip.append(name,remove);
   tray.append(chip);
  }
 }
 function attach(files) {
  if (sending || !files.length || !checkFiles([...draft, ...files])) return;
  for (const file of files) draft.push({file, name:file.name, type:file.type, size:file.size, url:URL.createObjectURL(file)});
  draftChanged();
  drawDraft();
  input.focus();
 }
 const picker = get('chatFiles');
 get('attachButton').onclick = () => picker.click();
 picker.onchange = () => {attach(picker.files);picker.value = ''};
 const panel = get('chatPanel');
 replyContext.firstElementChild.translate=false;
 for (const type of ['dragenter','dragover','drop']) {
  window.addEventListener(type,event => {
   if (!event.dataTransfer.types.includes('Files')) return;
   event.preventDefault();
   const inside = panel.contains(event.target) && !panel.hidden;
   panel.classList.toggle('dragging',inside && type !== 'drop');
   event.dataTransfer.dropEffect = inside ? 'copy' : 'none';
   if (inside && type === 'drop') attach(event.dataTransfer.files);
  });
 }
 panel.ondragleave = event => {
  if (!panel.contains(event.relatedTarget)) panel.classList.remove('dragging');
 };

 function setReply(message) {
  if (sending) return;
  draftChanged();
  reply = message;
  replyContext.hidden = !message;
  replyContext.firstElementChild.textContent = message ? quoteText(message) : '';
  if (message) input.focus();
 }

 // Preview only raster images and videos. Other types remain opaque downloads.
 const mediaType = /^(image\/(png|jpeg|gif|webp|avif|bmp)|video\/(mp4|webm|quicktime|ogg))$/i;
 const lazyMedia = new IntersectionObserver(entries => {
  for (const {target, isIntersecting} of entries) {
   if (!isIntersecting) continue;
   lazyMedia.unobserve(target);
   target.loadPreview();
  }
 }, {root:log, rootMargin:'150px'});

 function addFile(item, file) {
  const link = document.createElement('a');
  link.className = 'sent-file';
  link.download = link.textContent = file.name;
  function show(url) {
   const media = preview({...file, url});
   if (media?.tagName === 'VIDEO') {
    media.controls = true;
    media.style.maxWidth = '100%';
    media.style.maxHeight = '130px';
    link.before(media);
   } else if (media) link.prepend(media);
  }
  item.append(link);
  if (!chat) {
   link.href = file.url;
   show(file.url);
   return;
  }
  link.href = '#';
  link.onclick = async event => {
   event.preventDefault();
   try {
    const url = URL.createObjectURL(await chat.download(file));
    const save = document.createElement('a');
    save.href = url;
    save.download = file.name;
    save.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
   } catch {
    status('chatStatus', labelFor('附件下载失败，请重试。','Download failed. Try again.'));
   }
  };
  if (!mediaType.test(file.type)) return;
  const itemId=Number(item.dataset.id);
  link.loadPreview = async () => {
   try {
    const content = await chat.download(file);
    if (!rendered.has(itemId)) return;
    link.previewURL = URL.createObjectURL(content.slice(0, content.size, file.type));
    show(link.previewURL);
   } catch { /* The link still allows a manual download or retry. */ }
  };
  lazyMedia.observe(link);
 }

 function setReaction(button, active) {
  button.setAttribute('aria-pressed', String(active));
  button.textContent = button.dataset.emoji + (active ? ' 1' : '');
 }

 function renderMessage(message) {
  const item = document.createElement('article');
  if (message.id) {
   item.dataset.id = message.id;
   rendered.set(message.id, item);
  }
  if(message.activity&&!message.requiresConfirmation&&!message.choice&&message.author!=='You'){
   item.hidden=true;
   return item;
  }
  item.className = message.author === 'You' ? 'message own' : 'message';
  const author = document.createElement('div');
  author.className = 'author';
  author.textContent = authorName(message.author);
  author.translate = false;
  item.append(author);
  if (message.reply) {
   const quote = document.createElement('blockquote');
   quote.translate=false;
   quote.textContent = quoteText(message.reply);
   item.append(quote);
  }
  const body = document.createElement('p');
  body.dir='auto';
  body.textContent = message.text;
  if(message.requiresConfirmation&&message.text==='Waiting for confirmation')
   body.textContent=labelFor('有一项操作需要你确认。','Please confirm the pending action.');
  if(message.kind==='status'){
   const state=message.text.toLowerCase();
   const key=({running:'runningState',executing:'runningState'})[state]||state;
   if(['thinking','runningState','waiting','sleeping','waking','failure'].includes(key))body.textContent=s[key];
   if(state==='ended')body.textContent=labelFor('任务已结束','Task ended');
   item.classList.add('status-update');
   item.append(body);
   return item;
  }
  const actions = document.createElement('div');
  actions.className = 'message-actions';
  const replyButton = document.createElement('button');
  replyButton.type = 'button';
  replyButton.textContent = s.reply;
  replyButton.onclick = () => setReply(message);
  actions.append(replyButton);
  for (const [emoji, label] of [['👍',s.like], ['❤️',s.heart], ['🎉',s.celebrate]]) {
   const reaction = document.createElement('button');
   reaction.type = 'button';
   reaction.dataset.emoji = emoji;
   reaction.setAttribute('aria-label', label);
   setReaction(reaction, false);
   reaction.onclick = async () => {
    const active = reaction.getAttribute('aria-pressed') !== 'true';
    if (!chat) return setReaction(reaction, active);
    reaction.disabled = true;
    try {
     await chat.post('reaction', {id:message.id, emoji, active});
     setReaction(reaction, active);
     refresh();
    } catch {
     status('chatStatus', labelFor('表情同步失败，请重试。','Reaction failed. Try again.'));
    } finally {reaction.disabled = false}
   };
   actions.append(reaction);
  }
  let start;
  item.addEventListener('pointerdown', event => {
   if (event.button !== 0 || event.target.closest('button,a,video,input')) return;
   start = {id:event.pointerId, x:event.clientX, y:event.clientY};
   item.setPointerCapture(event.pointerId);
  });
  item.addEventListener('pointerup', event => {
   if (!start || start.id !== event.pointerId) return;
   if (event.clientX - start.x > 45 && Math.abs(event.clientY - start.y) < 32) setReply(message);
   start = null;
  });
  item.addEventListener('pointercancel', () => {start = null});
  if (message.text) item.append(body);
  if(message.resolvedModel){
   const info=document.createElement('small');
   info.className='model-usage';
   const tokens=message.tokens==null?'—':message.tokens.toLocaleString();
   info.textContent=[message.resolvedModel,'tokens' in message?tokens+' Token':'',
    message.limited?labelFor('已达输出上限','Output limit reached'):''].filter(Boolean).join(' · ');
   item.append(info);
  }
  if (message.choice) window.TodaChoices(item,message,chat,()=>refresh());
  for (const file of message.files || []) addFile(item, file);
  item.append(actions);
  return item;
 }

 function switchDraft(next,previous){
  if(previous)previous.draft={text:input.value,files:draft,reply,id:draftId,error:get('chatStatus').textContent};
  const saved=next.draft||{};
  next.draft=null;
  input.value=saved.text||'';
  draft=saved.files||[];
  reply=saved.reply||null;
  replyContext.hidden=!reply;
  replyContext.firstElementChild.textContent=reply?quoteText(reply):'';
  draftId=saved.id||null;
  showConnection(next);
  setSending(!!next.sending);
  status('chatStatus',saved.error);
  drawDraft();
 }
 const threads=window.TodaThreads({captains,chat,open:switchDraft,render:renderMessage,
  visit:thread=>navigate({view:'chat',thread})});
 const initialTasks=demo?captains.demo():[];
 setTasks(initialTasks);
 let previous=new Map(captains.sorted(initialTasks).map(t=>[t.id,{...t}]));
 window.addEventListener('toda:preference',({detail})=>{
  if(detail==='language'){localize();drawDraft();showConnection(threads.current)}
  if(detail==='language'||detail==='skin')setTasks(liveTasks);
 });
 window.addEventListener('notch:tasks',({detail})=>{
  if(!Array.isArray(detail))return;
  if(!chat)recentTasks=detail.filter(t=>t.active===false&&Number.isFinite(t.endedAt)&&t.endedAt>Date.now()-86400000);
  setTasks(detail);
  if(chat)return; // The local service publishes these changes into the inbox.
  const next=new Map(captains.sorted(detail).map(t=>[t.id,{...t}]));
  const changes=[];
  for(const [id,t] of previous){
   if(next.get(id)?.captainId===t.captainId)continue;
   changes.push({author:'Captain-'+parseInt(t.captainId),taskId:t.id,kind:'status',text:t.title+' · '+labelFor('已结束','Ended')});
  }
  for(const [id,t] of next){
   const before=previous.get(id);
   if(before?.captainId===t.captainId&&before.status===t.status&&
    !!before.requiresConfirmation===!!t.requiresConfirmation&&before.confirmationText===t.confirmationText)continue;
   changes.push({author:'Captain-'+parseInt(t.captainId),taskId:t.id,kind:t.requiresConfirmation?'message':'status',
    requiresConfirmation:!!t.requiresConfirmation,text:t.confirmationText||t.title+' · '+(window.desk?.stateName(t)||t.status)});
  }
  previous=next;
  threads.update(changes);
 });
 if(!chat){
  if(window.desk){
   window.desk.chat=message=>threads.update([message]);
   threads.update(window.desk.messages);
  }else{
   status('chatConnection',labelFor('演示模式，消息仅在当前页面可见。','Demo only. Messages stay on this page.'));
   threads.update([{author:'Captain-1',text:labelFor('我正在检查桌宠在不同窗口下的显示效果。','I’m checking how the desktop pet looks in different windows.')}]);
  }
 }else{
  const bell=get('enableNotify');
  setSending(true);
  status('chatConnection', labelFor('正在连接本机聊天服务…','Connecting to local chat…'));
  const permission=get('notifyPermission');
  permission.hidden=false;
  function feedback(value){
   const text=({authorized:s.notifyOK,denied:s.notifyDenied})[value]||s.notifyError;
   if(!get('preferences').hidden)prefs.showStatus(text);
   else status('notifyStatus',text);
  }
  function syncPermission(){
   permission.disabled=bell.disabled=!prefs.state.confirm || permission.hasAttribute('aria-busy');
  }
  syncPermission();
  window.addEventListener('toda:preference',e=>{if(e.detail==='confirm')syncPermission()});
  permission.onclick=()=>bell.click();
  bell.onclick = async () => {
   permission.setAttribute('aria-busy','true');syncPermission();
   try {feedback((await chat.post('enable',{})).status)} catch {feedback('error')}
   finally {permission.removeAttribute('aria-busy');syncPermission()}
  };
  let taskRevision = null, reactions = {}, firstBinding;
  function receive(batch, history) {
   const binding=batch.agentSession?.binding||null;
   if(firstBinding===undefined)firstBinding=binding;
   // A restarted listener may own a different session on the same port.
   if(firstBinding!==binding){
    session=null;mailboxes=[];routes={};disconnected=true;
    showConnection(threads.current);
    status('chatConnection',labelFor('会话已更换，请保留草稿并重新打开。','Session changed. Save your draft and reopen.'));
    return;
   }
   session=batch.agentSession||null;
   mailboxes=batch.localSenders||[];
   disconnected=false;
   routes=batch.agentRoutes||{};
   if(!demo){
    const updated=Array.isArray(batch.recentTasks);
    if(updated)recentTasks=batch.recentTasks;
    if(batch.taskRevision!=null&&batch.taskRevision!==taskRevision){
     setTasks(batch.tasks);
     taskRevision=batch.taskRevision;
    }else if(updated)renderHistory();
   }
   showConnection(threads.current);
   bell.hidden = false;
   for (const [id, item] of rendered) {
    if (id >= batch.oldest) break;
    for (const link of item.querySelectorAll('.sent-file')) {
     lazyMedia.unobserve(link);
     if (link.previewURL) URL.revokeObjectURL(link.previewURL);
    }
    item.remove();
    rendered.delete(id);
   }
   const incoming=batch.messages.filter(message=>!rendered.has(message.id));
   threads.update(incoming,{...batch,history,notify:id=>{
    chat.post('notify',{id}).catch(()=>feedback('error'));
   }});
   if(draftId&&incoming.some(m=>m.clientId===draftId))clearDraft();
   const current = batch.reactions || {};
   for (const id of new Set([...Object.keys(reactions), ...Object.keys(current)])) {
    const item = rendered.get(Number(id));
    if (!item) continue;
    for (const button of item.querySelectorAll('[data-emoji]')) {
     const active = (current[id] || []).includes(button.dataset.emoji);
     if (!button.disabled && button.getAttribute('aria-pressed') !== String(active)) setReaction(button, active);
    }
   }
   reactions = current;
  }
  window.addEventListener('toda:connections',()=>refresh?.());
  refresh = chat.subscribe(receive, () => {
   disconnected=true;
   showConnection(threads.current);
  });
 }
 input.addEventListener('input',draftChanged);
 get('clearReply').onclick = () => setReply(null);

 function clearDraft() {
  if (chat) for (const file of draft) URL.revokeObjectURL(file.url);
  draft = [];
  drawDraft();
  input.value = '';
  reply = null;
  replyContext.hidden = true;
  replyContext.firstElementChild.textContent = '';
  draftChanged();
 }
 function setSending(value) {
  sending = value;
  input.readOnly = value;
  form.setAttribute('aria-busy', String(value));
  for (const button of form.querySelectorAll('button:not(#enableNotify)')) button.disabled = value;
  updateSendButton();
 }
 const transferText=get('handoffText');
 let transferId;
 transferText.oninput=()=>{transferId=null;status('chatStatus')};
 get('copyHandoff').onclick=async()=>{
  if(!form.dataset.handoff||!transferText.value.trim())return;
  try{
   await navigator.clipboard.writeText(transferText.value);
   status('chatStatus','✓ '+window.TodaHandoffLabels()[0]);
  }catch{
   transferText.select();
   status('chatStatus',navigator.platform.startsWith('Mac')?'⌘ C':'Ctrl + C');
  }
 };
 async function recordHandoff(own){
  const target=threads.current,text=transferText.value;
  if(!form.dataset.handoff||!target?.binding||sending||!text.trim())return;
  if(draft.length||reply||[...text].length>8000){
   status('chatStatus',labelFor('仅支持 8,000 字以内的纯文本。','Plain text only, up to 8,000 characters.'));
   return;
  }
  const clientId=transferId??=crypto.randomUUID();
  transferText.readOnly=target.sending=true;
  setSending(true);
  try{
   await chat.post('handoff',{binding:target.binding,clientId,threadId:target.tag,author:own?'You':target.tag,text});
   if(transferId===clientId){transferText.value="";transferId=null;status("chatStatus")}
   refresh();
  }catch{
   if(target===threads.current)status('chatStatus',window.TodaRouteCopy()[0]);
  }finally{
   transferText.readOnly=target.sending=false;
   if(target===threads.current)setSending(false);
  }
 }
 get('confirmHandoff').onclick=()=>recordHandoff(true);
 get('recordHandoff').onclick=()=>recordHandoff(false);
 form.onsubmit = async event => {
  event.preventDefault();
  const text = input.value.trim();
  const target=threads.current;
  if (!target || sending || (!text && !draft.length)) return;
  if ([...text].length > 8000) {
   status('chatStatus', labelFor('每条消息最多 8,000 个字符。','Messages can contain up to 8,000 characters.'));
   return;
  }
  if (!chat) {
   threads.update([{author:'You',threadId:target.tag,taskId:target.task?.id,text,reply,files:draft}]);
   clearDraft();
   log.scrollTop = log.scrollHeight;
   return;
  }
  if(!target.binding||demo||session?.handoff||form.dataset.changed==='true')return;
  const clientId = draftId ??= crypto.randomUUID();
  const message = {clientId,author:'You',threadId:target.tag,text,mentions:[target.tag],replyTo:reply?.id,binding:target.binding};
  if(target.sendRoute)message.route=target.sendRoute;
  target.sending=true;
  setSending(true);
  status('chatStatus', labelFor('正在发送…','Sending…'));
  try {
   await chat.send(message, draft.map(entry => entry.file));
   if (draftId === clientId) clearDraft();
   else if(target.draft?.id===clientId){
    for(const file of target.draft.files)URL.revokeObjectURL(file.url);
    target.draft=null;
    target.draftBinding=null;
   }
  } catch (error) {
   if (draftId === clientId || target.draft?.id===clientId) {
    const reason = {
     reply_expired:labelFor('原消息已过期，请取消引用后重试。','The original message expired. Remove the quote and retry.'),
     invalid_file:labelFor('无法读取附件，请重新选择。','File unreadable. Select it again.'),
     file_limit:labelFor('附件超出限制，请移除后再试。','Attachment limit reached. Remove a file and retry.'),
     invalid_message:labelFor('请检查消息和收件人。','Check your message and recipient.'),
     choice_pending:labelFor('请先回答上方的问题。','Please answer the question above first.'),
     agent_busy:labelFor('尚未发送，原会话忙碌。草稿已保留。','Not sent. The original chat is busy. Draft kept.'),
     agent_offline:window.TodaRouteCopy()[0],
     wrong_thread:labelFor('这个小队长还没有接管会话。','This captain has no connected session.'),
     text_only:labelFor('当前接管仅支持文字和选项。','Only text and choices are supported in this session.'),
     codex_offline:labelFor('Codex 已断开，草稿已保留。','Codex disconnected. Your draft was saved.'),
     codex_rejected:labelFor('Codex 未接收这条消息，草稿已保留。','Codex did not accept this message. Draft kept.'),
    }[error.message];
    const errorText=reason || labelFor('发送未确认，草稿已保留。请重试。','Send unconfirmed. Draft kept. Try again.');
    if(target===threads.current)status('chatStatus',errorText);
    else target.draft.error=errorText;
   }
  } finally {
   target.sending=false;
   if(target===threads.current)setSending(false);
   refresh();
  }
 };
})();
