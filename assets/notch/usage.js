// The meter and Home summary track today. Charts follow the selected local day.
(() => {
 const t = (cn,en) => TodaI18n.locale.startsWith('zh') ? cn : en;
 const fmt = n => Number.isSafeInteger(n) ? n.toLocaleString('en-US') : '—';
 const compact = new Intl.NumberFormat('en-US',{notation:'compact', maximumFractionDigits:1});
 const shortDate = date => date?.slice(5).replace('-','/') || '';
 const prefs=window.TodaPreferences;
 const state = el('usageState');
 const days = el('usageDays');
 const previewMeter = el('orderMeter');
 let snapshot = null, selected = null, stale = false;
 function localizeUsage(){
  const s=prefs.labels;
  el('inputLabel').textContent=s.input;
  el('outputLabel').textContent=s.output;
  el('hourLabel').textContent=s.hourly;
  el('modelLabel').textContent=s.models;
  days.setAttribute('aria-label',t('最近七天','Last seven days'));
 }
 localizeUsage();
 window.addEventListener('toda:preference',e=>{
  if(e.detail!=='language')return;
  localizeUsage();reportMode(!reports.hidden);draw();
 });

 function create(tag, text, className) {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  if (className) element.className = className;
  return element;
 }
 function meterDigits(target, total, animate) {
  const value = Number.isSafeInteger(total) ? String(total) : '';
  const length = Math.max(8,value.length);
  const digitNodes = target.getElementsByClassName('digit');
  if (digitNodes.length !== length) {
   target.replaceChildren();
   target.style.setProperty('--places',length);
   for (let i=0; i<length; i++) {
    if (i && (length-i)%3 === 0) target.append(create('span',null,'digit-gap'));
    const digit = create('span',null,'digit unused');
    digit.append(half('upper','0'),half('lower','0'));
    target.append(digit);
   }
   // Retain the trailing space of the original meter without implying an estimate.
   target.append(create('span',null,'meter-plus'));
   animate = false;
  }
  const padded = value.padStart(length,value ? '0' : '–');
  Array.from(digitNodes).forEach((digit,i) => {
   const [upper,lower] = digit.children;
   const prev = upper.dataset.value, next = padded[i];
   digit.classList.toggle('unused',i < length-value.length);
   upper.dataset.value = lower.dataset.value = next;
   if (!animate || reduceMotion.matches || prev === next) return;
   const base = half('lower',prev), back = half('lower',next), front = half('upper',prev);
   digit.append(base,back,front);
   const flip = (leaf,from,to,delay) => leaf.animate(
    [{transform:'rotateX('+from+'deg)'},{transform:'rotateX('+to+'deg)'}],
    {duration:180,delay,fill:'both',easing:'ease-in-out'}
   );
   flip(front,0,-90,0).onfinish = () => front.remove();
   flip(back,90,0,180).onfinish = () => {back.remove();base.remove()};
  });
 }
 function renderUsage(day, animate=false) {
  const total = day?.total;
  const label = prefs.labels.today;
  const period = label + ({en:' · recorded tokens','zh-Hans':'已记录 Token','zh-Hant':'已記錄 Token'}[TodaI18n.locale]||' · Token');
  meterDigits(meter,total,animate);
  if(previewMeter) meterDigits(previewMeter,total,animate && !!previewMeter.getClientRects().length);
  el('meterPeriod').textContent = period;
  el('outputCount').textContent = fmt(total);
  meter.setAttribute('aria-label',period+' '+fmt(total));
  const count = el('summaryCount');
  const value = fmt(total);
  count.style.setProperty('--length',value.length);
  count.replaceChildren(...Array.from(value,c=>create('span',c,c === ',' ? 'summary-comma' : 'summary-tile')));
  el('summaryPeriod').textContent = period;
  for(const key of ['input','output']){
   const field=el(key+'Value');
   field.textContent=fmt(day?.[key]);
   field.style.setProperty('--length',field.textContent.length);
  }
 }
 // Also used by the preview's digit animation regression test.
 window.renderUsage = renderUsage;

 function renderHours(day) {
  const hours = day?.hours || Array(24).fill(null);
  const peak = Math.max(...hours);
  const hourLabel = i => String(i).padStart(2,'0');
  el('hourPeak').textContent = peak ? prefs.labels.peak+' '+hourLabel(hours.indexOf(peak)) + ':00 · ' + fmt(peak) : '—';
  el('hourChart').replaceChildren(...hours.map((count,i) => {
   const column = create('div',null,'hour');
   const bar = create('div',null,count ? 'hour-bar' : 'hour-bar unknown');
   const height = count ? Math.ceil(count / peak * 8) : 0;
   for (let j=0; j<height; j++) bar.append(create('i'));
   column.append(bar,create('span',hourLabel(i)));
   column.title = hourLabel(i)+':00 · '+fmt(count);
   column.setAttribute('role','listitem');
   column.setAttribute('aria-label',column.title);
   return column;
  }));
 }

 function renderBreakdown(day) {
  const agents = day?.agents || {}, sources = snapshot?.sources || [];
  const reasons = {
   permission:t('没有读取权限','Permission denied'), database:t('数据库不可读','Database unavailable'),
   format:t('用量格式不兼容','Unsupported format'), io:t('文件读取失败','File read failed'),
   missing_path:t('检查配置目录','Check data path'), zstd:t('缺少 zstd','Missing zstd'),
  };
  const states = {
   ready:t('当日无记录','No entries'), idle:t('暂无用量记录','No usage'),
   partial:t('记录不全','Partial'), error:t('读取异常','Read error'),
   missing:t('未发现记录','No local log'), cursor:t('需采集 CLI 输出','Needs CLI output'),
  };
  el('agentLabel').textContent = prefs.labels.byAgent + (sources.length ? ' · ' + Object.keys(agents).length + '/' + sources.length : '');
  el('agentUsage').replaceChildren(...sources.map(source => {
   const usage = agents[source.id];
   const item = create('li',null,usage ? '' : 'muted');
   item.dataset.source = source.id;
   const problem = reasons[source.issues?.[0]];
   const detail = usage ? fmt(usage.total) + (source.state === 'partial' ? ' *' : '') :
    problem || states[source.state === 'capture' ? source.id : source.state];
   const label=source.id==='qwen'?t('千问 API',source.name):source.name;
   item.append(create('span',label),create('strong',detail));
   item.title = usage ? t('输入 ','Input ')+fmt(usage.input)+t(' · 输出 ',' · Output ')+fmt(usage.output) : detail;
   if (usage && problem) item.title += ' · '+problem;
   return item;
  }));
  if (!sources.length) el('agentUsage').append(create('li',t('在设置中接入智能体','Connect agents in Settings'),'muted'));
  const models = day?.models || [];
  el('modelUsage').replaceChildren(...models.map(model => {
   const item = create('li');
   const share = model.total/day.total*100;
   const bar = create('i');
   bar.style.setProperty('--share',share+'%');
   const name = model.name === '—' ? t('未记录模型','Unknown model') : model.name;
   item.title = name + ' · ' + fmt(model.total);
   const percentage = share < .1 ? '<0.1' : Number(share.toFixed(1));
   item.append(create('span',name),create('strong',fmt(model.total)+' · '+percentage+'%'),bar);
   return item;
  }));
  if (!models.length) el('modelUsage').append(create('li',t('当日暂无用量记录','No recorded usage'),'muted'));
 }

 function renderStatus() {
  state.toggleAttribute('data-stale',stale);
  let message = '';
  if (stale) {
   message = snapshot ? t('更新失败，保留上次记录','Update failed. Showing previous records.') :
    t('未连接本机服务，请运行 python3 tools/notch_usage.py','Run python3 tools/notch_usage.py to load usage');
  } else if (snapshot?.sources.length === 0) {
   message = t('用量统计已暂停，请在设置中选择智能体。','Tracking paused. Select agents in Settings.');
  } else if (snapshot?.sources.some(s=>s.state === 'partial' || s.state === 'error')) {
   message = t('部分记录读取异常','Some records unavailable');
  }
  state.hidden = !message;
  state.textContent = message;
 }

 function draw(animate=false) {
  const list = snapshot?.days || [];
  const current = list[list.length-1];
  // Browsing history only updates the breakdown. The notch and Home stay on today.
  const day = list.find(d=>d.date === selected) || current;
  if(day===current)selected=null;
  const totals=el('dayTotals');
  totals.hidden=!selected;
  totals.replaceChildren();
  if(selected)totals.append(
   create('span',shortDate(selected)+' · '+fmt(day.total)+' Token'),
   create('span',prefs.labels.input+' '+fmt(day.input)),
   create('span',prefs.labels.output+' '+fmt(day.output)));
  list.forEach((d,index) => {
   let button = days.children[index];
   if (!button) {
    button = create('button');
    button.type = 'button';
    button.onclick = () => {
     selected = button.dataset.date;
     draw();
    };
    days.append(button);
   }
   button.dataset.date = d.date;
   button.title = d.date+' · '+fmt(d.total);
   button.setAttribute('aria-label',button.title);
   button.setAttribute('aria-pressed',String(d === day));
   button.replaceChildren(d === current ? prefs.labels.today : shortDate(d.date),
    create('strong',d.total == null ? '—' : compact.format(d.total)));
  });
  renderUsage(current,animate);
  renderHours(day);
  renderBreakdown(day);
  renderStatus();
 }
 const reportToggle = el('reportToggle'), reports = el('usageReports');
 const accountLabels = {codex:'Codex'};
 const reportLabels = {
  missing_cli:t('未发现官方 CLI','Official CLI not found'),
  login:t('请检查登录状态和账号权限','Check sign-in and permissions'),
  unsupported:t('当前版本或返回格式不兼容','Unsupported version or response'),
  empty:t('近七天尚无日报','No reports for these days'),
  admin_required:t('需配置组织管理员凭据和成员邮箱','Set admin credentials and a member email'),
  model_required:t('需指定方舟模型并登录 arkcli','Choose an Ark model and sign in to arkcli'),
  incomplete:t('分页不完整，未计入','Incomplete pagination'),
  timeout:t('查询超时','Request timed out'),
  unavailable:t('查询失败，请检查网络和登录状态','Check the connection and sign-in'),
 };
 const providers = Object.keys(accountLabels);
 el('reportHeading').textContent = t('账号日报 · Token','Account reports · Tokens');
 el('reportScope').textContent = t('按服务商返回的日期展示，可能存在时差和延迟。日报不计入顶部统计。','Provider dates and reporting delays vary. These numbers are separate from the meter.');
 function reportMode(open) {
  reports.hidden = !open;
  el('usagePanel').toggleAttribute('data-report',open);
  reportToggle.setAttribute('aria-expanded',String(open));
  reportToggle.textContent = open ? t('返回用量明细','Back to activity') : t('查询账号日报','Check accounts');
  reportToggle.title = open ? reportToggle.textContent :
   t('使用已登录的 Codex 查询账号日报','Check the signed-in Codex account');
 }
 function showReports({dates, reports, asOf}) {
  const table = create('table'), head = table.createTHead().insertRow();
  head.append(create('th',t('日期','Date')),...providers.map(id=>create('th',accountLabels[id])));
  const body = table.createTBody();
  for (const day of dates.slice().reverse()) {
   const row = body.insertRow();
   row.append(create('th',day));
   for (const id of providers) {
    const value = reports[id].days[day];
    row.append(create('td',fmt(value),value == null ? 'empty' : ''));
   }
  }
  const list = create('ul');
  for (const id of providers) {
   const {state,days} = reports[id];
   const latest = dates.filter(day=>day in days).pop();
   const message = state === 'ok' ? t('最新日报 ','Latest report ')+latest : reportLabels[state];
   const item = create('li');
   item.append(create('strong',accountLabels[id]),message || reportLabels.unavailable);
   list.append(item);
  }
  el('reportResult').replaceChildren(table,list);
  el('reportState').textContent = new Date(asOf).toLocaleTimeString() + t(' 查询 · 横线表示未返回数据',' · Dashes mean no reported data');
 }
 let loadingReports = false;
 reportToggle.onclick = async () => {
  if (!reports.hidden) return reportMode(false);
  if (selected) {selected = null; draw()}
  reportMode(true);
  if (loadingReports) return;
  loadingReports = true;
  const rev = snapshot?.revision;
  el('reportState').textContent = t('正在查询服务商…','Checking providers…');
  const controller = new AbortController();
  const timeout = setTimeout(()=>controller.abort(),32000);
  try {
   const response = await fetch('/usage/accounts',{method:'POST',headers:{'X-Toda-Usage':'1'},
    redirect:'error',cache:'no-store',signal:controller.signal});
   if (!response.ok) throw Error('unavailable');
   const result = await response.json();
   if (snapshot?.revision === rev) showReports(result);
  } catch {
   el('reportResult').replaceChildren();
   el('reportState').textContent = reportLabels.unavailable;
  } finally {
   clearTimeout(timeout);
   loadingReports = false;
  }
 };
 function syncUsagePanel() {
  const switched = el('usagePanel').hidden;
  if (switched && !reports.hidden) reportMode(false);
  if (!selected) return;
  if (switched) selected = null;
  draw();
 }
 const observer = new MutationObserver(syncUsagePanel);
 observer.observe(el('usagePanel'),{attributes:true,attributeFilter:['hidden']});

 let timer, sequence=0;
 async function refresh() {
  const ticket = ++sequence;
  clearTimeout(timer);
  const controller = new AbortController();
  const timeout = setTimeout(()=>controller.abort(),12000);
  try {
   const response = await fetch('/usage.json',{cache:'no-store',signal:controller.signal,redirect:'error'});
   if (!response.ok) throw Error('unavailable');
   const data = await response.json();
   if (ticket !== sequence) return;
   if (!data.days?.length || !Array.isArray(data.sources)) throw Error('invalid usage');
   if (snapshot?.revision !== data.revision || !data.sources.some(s=>s.id === 'codex')) {
    reportMode(false);
    el('reportResult').replaceChildren();
    el('reportState').textContent = '';
   }
   reportToggle.hidden = !data.sources.some(s=>s.id === 'codex');
   const animate = !!snapshot;
   snapshot = data;
   stale = false;
   draw(animate);
  } catch {
   if (ticket !== sequence) return;
   stale = true;
   renderStatus();
  } finally {
   clearTimeout(timeout);
   if (ticket === sequence) timer = setTimeout(refresh,15000);
  }
 }
 const local = location.protocol === 'http:' && ['127.0.0.1','localhost'].includes(location.hostname);
 reportToggle.hidden = true;
 reportMode(false);
 stale = !local;
 draw();
 if (local) {
  window.addEventListener('toda:model-usage',refresh);
  window.addEventListener('toda:connections',()=>{
   selected = snapshot = null;
   reportMode(false);
   reportToggle.hidden = true;
   el('reportResult').replaceChildren();
   draw();
   refresh();
  });
  refresh();
 }
})();
