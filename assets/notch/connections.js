(() => {
 const preview=!window.notchChat,prefs=window.TodaPreferences;
 const t = (cn, en, tw=cn) => window.TodaI18n.locale==='zh-Hant'?tw:window.TodaI18n.locale==='zh-Hans'?cn:en;
 const dialog = el('connections'), form = el('connectForm'), rows = el('agentChoices');
 const settings = el('openAgents'), scan = el('rescan'), save = el('saveSetup'), cancel = el('dismissSetup');
 const error = el('connectionError');
 const localTab=el('localAgents'),apiTab=el('apiAgents');
 let api=false;
 const labels = {}, switches = new Map();
 let state, busy = false;
 const changes = !preview && 'BroadcastChannel' in window ? new BroadcastChannel('toda-agent-settings') : null;
 if (changes) changes.onmessage = ()=>window.dispatchEvent(new Event('toda:connections'));
 scan.hidden=preview;
 function localize(){
  Object.assign(labels,{
   cli:t('已检测到 CLI','CLI installed','已偵測到 CLI'), app:t('已检测到应用','App installed','已偵測到應用程式'),
   extension:t('已检测到扩展','Extension installed','已偵測到擴充功能'), data:t('仅发现数据目录','Local data found','僅找到本機資料'),
   missing:t('未检测到','Not detected','未偵測到'), unknown:t('无法确认','Could not check','無法確認')
  });
  localTab.textContent=prefs.labels.agents;
  el('usageColumn').hidden=!api;
  el('usageColumn').textContent=usageLabel();
  el('permissionInfo').textContent = preview ? prefs.labels.preview : api ? window.TodaApiNote() : window.TodaConnectionCopy()[1];
  for(const caption of rows.querySelectorAll('.dialogue-consent span')){
   caption.textContent=window.TodaDialogueNotice();
  }
  const notice=el('planSharingInfo');
  notice.hidden=preview||!state?.remotePlans;
  notice.textContent=notice.hidden?'':window.TodaPlanNotice();
  el('cursorHelp').firstElementChild.textContent = t('Cursor 仅统计通过 Toda 运行的命令行任务。在项目目录执行，末尾追加任务内容。','Cursor only covers jobs run via Toda. Run from the project folder and append your prompt.','Cursor 僅統計透過 Toda 執行的命令列任務。在專案目錄執行，末尾附上任務內容。');
  el('cursorCommand').textContent = t('复制启动命令','Copy command','複製指令');
 }
 localize();
 window.addEventListener('toda:preference',e=>{if(e.detail==='language')localize()});
 const command = (navigator.platform.startsWith('Win') ? 'py -3' : 'python3')+' tools/notch_usage_capture.py cursor --run ';
 const copy = el('cursorCommand');
 copy.onclick = async () => {
  try {
   await navigator.clipboard.writeText(command);
   copy.textContent = t('已复制','Copied','已複製');
   setTimeout(()=>copy.textContent = t('复制启动命令','Copy command','複製指令'),1800);
  } catch {
   copy.textContent = command;
  }
 };
 function setBusy(b) {
  busy = b;
  scan.disabled = save.disabled = b;
  cancel.disabled = b;
  rows.inert = localTab.disabled = apiTab.disabled = b;
  scan.textContent = b ? t('请稍候…','Working…','請稍候…') : t('重新检测','Rescan','重新偵測');
 }
 async function request(payload) {
  if(preview){
   const agents=Object.entries({codex:'Codex (GPT)',cursor:'Cursor CLI',claude:'Claude Code',opencode:'OpenCode',
    cline:'Cline',workbuddy:'WorkBuddy',antigravity:'Antigravity CLI'}).map(([id,name])=>({id,name}));
   const providers=['Qwen','Kimi','DeepSeek','Grok','Kaon'].map(name=>({name:name==='Kaon'?'Kaon Router':name,id:name.toLowerCase()}));
   return {mode:'settings',agents,providers,...prefs.previewAgents(payload)};
  }
  const c = new AbortController();
  const timeout = setTimeout(()=>c.abort(),12000);
  try {
   const res = await fetch('/connections',{method:payload?'POST':'GET',
    headers:{'X-Toda-Usage':'1','Content-Type':'application/json'},cache:'no-store',
    signal:c.signal,redirect:'error',body:payload ? JSON.stringify(payload) : undefined});
   if (!res.ok) throw Error(String(res.status));
   return await res.json();
  } finally {clearTimeout(timeout)}
 }
 function usageLabel(){
  return TodaI18n.locale==='zh-Hans'?'用量统计':TodaI18n.strings.usage;
 }
 // Keep the existing permission contract. Each switch grants only what its source supports.
 function capabilities(agent,provider){
  if(provider)return ['usage'];
  if(agent.sessionOnly)return ['progress'];
  return agent.id==='codex'?['usage','codexTasks','progress','codexChat']:['usage','progress'];
 }
 function hasGrant(data,kind,id){
  return Array.isArray(data[kind])?data[kind].includes(id):data[kind]===true;
 }
 function selection() {
  const selected={usage:[],progress:[],codexTasks:false,codexChat:false};
  for(const [input,scope] of switches){
   for(const kind of scope){
    // Opening settings, saving another agent or rescanning must not broaden older grants.
    if(!(input.indeterminate?hasGrant(state,kind,input.value):input.checked))continue;
    if(Array.isArray(selected[kind]))selected[kind].push(input.value);
    else selected[kind]=true;
   }
  }
  if(state?.dialogueAgents){
   selected.dialogueSources=Array.from(rows.querySelectorAll('[name=dialogue]:checked'))
    .map(input=>input.value).filter(id=>selected.progress.includes(id));
  }
  return selected;
 }
 function updateCount() {
  const {usage,progress,codexTasks} = selection();
  const n = new Set([...usage,...progress,...(codexTasks?['codex']:[])]).size;
  el('connectionCount').textContent = prefs.labels.selected.replace('{n}',n);
  el('cursorHelp').hidden = preview || api || (!usage.includes('cursor') && !progress.includes('cursor'));
  save.textContent = state?.mode === 'settings' ? prefs.labels.save :
   n ? t('确认接入','Connect selected','確認接入') : t('不接入并继续','Continue without agents','略過並繼續');
 }
 function switchGroup(next){
  api=next;
  localTab.setAttribute('aria-pressed',String(!api));
  apiTab.setAttribute('aria-pressed',String(api));
  el('deviceLabel').textContent=api ? 'API · Toda' : localTab.dataset.label;
  for(const row of rows.children)row.hidden=row.hasAttribute('data-provider')!==api;
  rows.scrollTop=0;
  localize();
  updateCount();
 }
 localTab.onclick=()=>switchGroup(false);
 apiTab.onclick=()=>switchGroup(true);
 function draw(data, draft) {
  state = data;
  const fresh = data.mode === 'install';
  const installed = a=>['cli','extension','app'].includes(a.detection);
  const found = data.agents.filter(installed).length;
  el('connectionTitle').textContent = fresh ? t('欢迎使用 Toda','Welcome to Toda','歡迎使用 Toda') : prefs.labels.agents;
  const fields={usage:usageLabel(),progress:prefs.labels.progress,
   codexTasks:prefs.labels.taskList,codexChat:window.TodaCodexCopy()[0]};
  localTab.dataset.label = preview ? TodaI18n.strings.demo : t('本机已检测到 '+found+' 个','Detected on this device · '+found,'本機已偵測到 '+found+' 個');
  cancel.textContent = fresh ? t('暂不接入','Skip for now','暫不接入') : prefs.labels.cancel;
  switches.clear();
  rows.replaceChildren();
  const local=data.agents.slice().sort((a,b)=>Number(installed(b))-Number(installed(a)));
  for (const agent of local.concat(data.providers||[])) {
   const provider=!local.includes(agent);
   const row = document.createElement('div');
   row.className = 'connect-row';
   row.dataset.agent = agent.id;
   if(provider)row.dataset.provider=agent.id;
   else row.dataset.detection = agent.detection;
   const name = document.createElement('div'), title = document.createElement('strong'), hint = document.createElement('small');
   title.textContent = agent.id==='qwen'?t('千问','Qwen'):agent.name;
   hint.textContent = labels[agent.detection]||'';
   name.append(title);
   if(!provider)name.append(hint);
   const scope=capabilities(agent,provider),features=scope.map(k=>fields[k]);
   if(!provider&&['claude','grok-cli','antigravity','cursor'].includes(agent.id))
    features.push(fields.codexTasks,fields.codexChat);
   const description=features.join(' · ');
   const label=document.createElement('label'),input=document.createElement('input');
   if(!provider){
    const detail=document.createElement('span');
    detail.className='agent-scope';
    detail.textContent=description;
    name.append(detail);
   }
   input.type='checkbox';
   input.value=agent.id;
   input.name=provider?'usage':'agent';
   input.setAttribute('aria-label',title.textContent+' · '+description);
   const count=scope.filter(k=>hasGrant(draft||data,k,agent.id)).length;
   input.checked=count===scope.length;
   input.indeterminate=count>0&&count<scope.length;
   if(input.indeterminate){
    // A native mixed checkbox exposes partial access to assistive technologies.
    const partial=document.createElement('span');
    partial.className='partial-access';
    partial.id='partial-'+agent.id;
    partial.textContent=window.TodaConnectionCopy()[0];
    input.setAttribute('aria-describedby',partial.id);
    label.append(partial);
    input.addEventListener('change',()=>{
     partial.remove();
     input.removeAttribute('aria-describedby');
     input.setAttribute('role','switch');
    },{once:true});
   }else input.setAttribute('role','switch');
   label.append(input,document.createElement('i'));
   row.append(name,label);
   if(!provider && !preview && data.remotePlans && data.dialogueAgents?.includes(agent.id)){
    const grant=document.createElement('label'),toggle=document.createElement('input');
    grant.className='dialogue-consent';
    toggle.type='checkbox';toggle.name='dialogue';toggle.value=agent.id;
    toggle.checked=!!(draft||data).dialogueSources?.includes(agent.id);
    const sync=()=>{
     const on=input.checked&&!input.indeterminate;
     grant.hidden=toggle.disabled=!on;
     if(!on)toggle.checked=false;
    };
    input.addEventListener('change',sync);
    sync();
    const caption=document.createElement('span');
    caption.textContent=window.TodaDialogueNotice();
    grant.append(toggle,caption);
    row.append(grant);
   }
   switches.set(input,scope);
   rows.append(row);
  }
  switchGroup(api);
 }
 function showError(text) {
  error.hidden = false;
  error.textContent = text;
 }
 async function load(automatic=false, keepDraft=false) {
  if (busy) return;
  setBusy(true);
  error.hidden = true;
  try {
   const data = await request();
   if (automatic && data.mode !== 'install') return data.mode === 'settings';
   const draft = keepDraft && state?.revision === data.revision ? selection() : null;
   draw(data,draft);
  } catch {
   if (automatic) return;
   if (!state) {
    el('connectionTitle').textContent = t('智能体接入','Agent connections');
    cancel.textContent = t('关闭','Close');
   }
   showError(t('无法读取设置，请检查本机服务并重新检测。','Check the local service and rescan.'));
  } finally {setBusy(false); save.disabled = !state}
  if (!dialog.open) dialog.showModal();
  rows.scrollTop = 0;
 }
 async function apply(skip=false) {
  if (!state || busy) return;
  const chosen = skip ? {usage:[],progress:[],codexTasks:false,codexChat:false} : selection();
  setBusy(true);
  error.hidden = true;
  try {
   await request({...chosen, language:t('zh','en'),version:state.version,revision:state.revision});
   dialog.close();
   window.dispatchEvent(new Event('toda:connections'));
   changes?.postMessage('refresh');
  } catch (e) {
   if (e.message === '409') {
    setBusy(false);
    await load();
    showError(t('其他窗口或版本已更改设置，请重新确认。','Settings changed elsewhere. Review again.'));
   } else showError(t('保存失败，原设置仍然有效。请重试。','Could not save. Previous choices are unchanged.'));
  } finally {setBusy(false)}
 }
 rows.onchange = event=>{
  updateCount();
  event.target.closest('.connect-row')?.scrollIntoView({block:'nearest'});
 };
 form.onsubmit = e=>{e.preventDefault(); apply()};
 cancel.onclick = ()=>state?.mode === 'install' ? apply(true) : dialog.close();
 dialog.oncancel = e=>{if (busy) e.preventDefault()};
 settings.onclick = ()=>{api=false;load()};
 scan.onclick = ()=>load(false,true);
 if(!preview)window.todaConnectionsReady=load(true);
})();
