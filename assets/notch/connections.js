(() => {
 const preview=!window.notchChat,prefs=window.TodaPreferences;
 const t = (cn, en) => window.TodaI18n.locale.startsWith('zh') ? cn : en;
 const dialog = el('connections'), form = el('connectForm'), rows = el('agentChoices');
 const settings = el('openAgents'), scan = el('rescan'), save = el('saveSetup'), cancel = el('dismissSetup');
 const error = el('connectionError');
 const localTab=el('localAgents'),apiTab=el('apiAgents');
 let api=false;
 const labels = {},fields = {};
 let state, busy = false;
 const changes = !preview && 'BroadcastChannel' in window ? new BroadcastChannel('toda-agent-settings') : null;
 if (changes) changes.onmessage = ()=>window.dispatchEvent(new Event('toda:connections'));
 scan.hidden=preview;
 function localize(){
  Object.assign(labels,{
   cli:t('已检测到 CLI','CLI installed'), app:t('已检测到应用','App installed'),
   extension:t('已检测到扩展','Extension installed'), data:t('仅发现数据目录','Local data found'),
   missing:t('未检测到','Not detected'), unknown:t('无法确认','Could not check')
  });
  Object.assign(fields,{usage:TodaI18n.locale==='zh-Hans'?'用量统计':TodaI18n.strings.usage,
   progress:prefs.labels.progress});
  localTab.textContent=prefs.labels.agents;
  el('usageColumn').textContent = fields.usage;
  el('progressColumn').textContent=fields.progress;
  el('progressColumn').hidden=api;
  form.classList.toggle('api-view',api);
  el('permissionInfo').textContent = preview ? prefs.labels.preview : api ? window.TodaApiNote() : t(
   'Codex 任务清单只显示本机项目名、模型和运行时间。用量统计读取近 7 天的记录。开启聊天进度后，才会在本机分析新提问和回复。',
   'Codex tasks show only the local project name, model and running time. Usage reads 7 days of activity. Only chat updates analyze new prompts and replies locally.');
  const notice=el('planSharingInfo');
  notice.hidden=preview||!state?.remotePlans;
  notice.textContent=notice.hidden?'':window.TodaPlanNotice();
  el('cursorHelp').firstElementChild.textContent = t('Cursor 仅统计通过 Toda 运行的命令行任务。在项目目录执行，末尾追加任务内容。','Cursor only covers jobs run via Toda. Run from the project folder and append your prompt.');
  el('cursorCommand').textContent = t('复制启动命令','Copy command');
 }
 localize();
 window.addEventListener('toda:preference',e=>{if(e.detail==='language')localize()});
 const command = (navigator.platform.startsWith('Win') ? 'py -3' : 'python3')+' tools/notch_usage_capture.py cursor --run ';
 const copy = el('cursorCommand');
 copy.onclick = async () => {
  try {
   await navigator.clipboard.writeText(command);
   copy.textContent = t('已复制','Copied');
   setTimeout(()=>copy.textContent = t('复制启动命令','Copy command'),1800);
  } catch {
   copy.textContent = command;
  }
 };
 function setBusy(b) {
  busy = b;
  scan.disabled = save.disabled = b;
  cancel.disabled = b;
  rows.inert = localTab.disabled = apiTab.disabled = b;
  scan.textContent = b ? t('请稍候…','Working…') : t('重新检测','Rescan');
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
 function selection() {
  const selected = {};
  for (const kind of Object.keys(fields))
   selected[kind] = [...rows.querySelectorAll('input[name="'+kind+'"]:checked')].map(input=>input.value);
  selected.codexTasks = !!rows.querySelector('input[name="codexTasks"]:checked');
  return selected;
 }
 function updateCount() {
  const {usage,progress,codexTasks} = selection();
  const n = new Set([...usage,...progress,...(codexTasks?['codex']:[])]).size;
  el('connectionCount').textContent = prefs.labels.selected.replace('{n}',n);
  el('cursorHelp').hidden = preview || api || (!usage.includes('cursor') && !progress.includes('cursor'));
  save.textContent = state?.mode === 'settings' ? prefs.labels.save :
   n ? t('确认接入','Connect selected') : t('不接入并继续','Continue without agents');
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
  const fresh = data.mode === 'install', update = data.mode === 'update';
  const installed = a=>['cli','extension','app'].includes(a.detection);
  const found = data.agents.filter(installed).length;
  el('connectionTitle').textContent = fresh ? t('欢迎使用 Toda','Welcome to Toda') :
   update ? t('Toda 已更新','Toda has been updated') : prefs.labels.agents;
  el('connectionInfo').hidden = preview;
  el('connectionInfo').textContent = fresh ? t('选择要接入的智能体，确认后开始统计。','Choose what to connect. Tracking starts after confirmation.') :
   update ? t('已暂停采集。请确认本次更新后保留的权限。','Tracking paused. Review your previous choices to resume.') :
   t('分别管理用量统计和小队长的聊天进度。','Choose what each captain can track and share.');
  localTab.dataset.label = preview ? TodaI18n.strings.demo : t('本机已检测到 '+found+' 个','Detected on this device · '+found);
  cancel.textContent = fresh ? t('暂不接入','Skip for now') : update ? t('稍后确认','Review later') : prefs.labels.cancel;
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
   if(agent.id==='codex'&&!provider){
    const label=document.createElement('label'),toggle=document.createElement('input');
    label.className='codex-task-toggle';
    toggle.type='checkbox';toggle.name='codexTasks';toggle.value='codex';
    toggle.setAttribute('role','switch');
    const caption=prefs.labels.taskList;
    toggle.setAttribute('aria-label','Codex · '+caption);
    toggle.checked=draft?.codexTasks??data.codexTasks??
     (fresh?installed(agent):update&&(data.usage.includes('codex')||data.progress.includes('codex')));
    label.append(toggle,document.createElement('i'),document.createTextNode(caption));
    name.append(label);
   }
   row.append(name);
   for (const kind of provider?['usage']:['usage','progress']) {
    if(agent.sessionOnly&&kind==='usage'){row.append(document.createElement('span'));continue}
    const label = document.createElement('label'), input = document.createElement('input');
    input.type = 'checkbox'; input.value = agent.id; input.name = kind;
    input.setAttribute('role','switch');
    input.setAttribute('aria-label',title.textContent+' · '+fields[kind]);
    input.checked = draft ? draft[kind].includes(agent.id) :
     fresh ? kind === 'usage' && installed(agent) : !!data[kind]?.includes(agent.id);
    label.append(input,document.createElement('i'));
    row.append(label);
   }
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
   if (automatic && data.mode === 'settings') return;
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
  const chosen = skip ? {usage:[],progress:[],codexTasks:false} : selection();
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
 if(!preview)load(true);
})();
