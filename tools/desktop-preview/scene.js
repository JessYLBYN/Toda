// Offline adapters for the original task menu. One clock per task across all views.
(() => {
 const {cast,states,render}=FurfurMotion;
 const byNumber=new Map(cast.map(r=>[parseInt(r.id),r]));
 const art=n=>byNumber.get(n);
 const portraitNames=new Map(Object.entries(window.portraitNames).map(([id,name])=>[parseInt(id),name]));
 const names=n=>art(n).nickname||portraitNames.get(n);
 const roster=cast.map(({id})=>({id,name:names(parseInt(id)),tag:'Captain-'+parseInt(id)}));
 const prefs=window.TodaPreferences;
 const rail=el('captainRail'),peek=el('captainPeek'),notch=el('notch');

 peek.innerHTML='<canvas width="192" height="192"></canvas><div class="demo-tip"><div class="caption"><div class="peek-line"><strong id="peekTitle"></strong><time></time></div><span id="peekDetails"></span></div><button type="button" id="complete" title="模拟完成这项任务" aria-label="模拟完成这项任务">✓</button></div>';
 const work=[
  ['Codex','优化首页动效','GPT-5.2','running',1139,'正在调试首屏卡片的入场动画。',0],
  ['Cursor','适配深色模式','Sonnet 4.5','running',802,'已完成顶部导航，正在核对图标对比度。',3],
  ['Claude Code','同步会话记录','Opus 4.5','running',538,'已完成增量同步，正在验证断线重连。',0],
  ['OpenCode','检查按钮文案','Gemini 3 Pro','waiting',308,'中英文文案已整理好，等你确认。',0],
  ['Cline','分析构建日志','GPT-5.1','thinking',93,'正在定位首次加载耗时最长的步骤。',0]
 ];
 const projectDemo=document.body.hasAttribute('data-project');
 if(projectDemo){
  work[0][1]='从零上线桌面工时助手';
  work[0][5]='为独立开发者找回切换项目时漏记的工时。';
 }
 // Example plans belong to the tasks, so changing the cast only changes their appearance.
 const plans=[
  [8,
   ['筛选首页卡片 安排入场动画','确认首页有哪些卡片需要加入入场动画。'],
   ['按阅读顺序 排列卡片入场','按阅读顺序安排卡片出现的先后。'],
   ['测量首页卡片 入场总耗时','测量从第一张卡片出现到最后一张显示完整需要多久。'],
   ['首页卡片 从下方向上浮','让卡片从最终位置下方轻轻浮起。'],
   ['让首页卡片 到位前减速','让卡片在快到位时逐渐减速，避免突然停下。'],
   ['让首页卡片 逐张淡入','为首页卡片接入逐张浮现的入场动画。'],
   ['回放检查 末张卡片延迟','回放整段动画，确认最后一张卡片出现得偏晚。'],
   ['缩短首页卡片 入场间隔','把卡片依次出现的间隔从 80 毫秒缩短到 40 毫秒。'],
   ['窄屏下检查 卡片是否截断','在窄屏上确认最后一张卡片能完整显示。'],
   ['多卡片入场 排查画面掉帧','查看多张卡片同时运动时，画面是否流畅。'],
   ['减少动态时 验证卡片显示','检查开启“减少动态效果”后，卡片能否直接显示。'],
   ['对比录屏 核对入场节奏','对照调整前后的录屏，检查节奏是否更轻快。'],
   ['整理首页动画 供用户预览','整理可供确认的预览和本次改动说明。']],
  [3,['为深色模式 选择文字配色','确定深色背景与文字颜色。'],['切到深色时 调整导航底色','调整顶部导航的底色。'],['在深色背景 检查图标反差','逐个核对图标在深色背景上的对比度。'],['切换外观 检查导航显示','检查切换外观时的显示效果。']],
  [4,['同步前读取 本机会话索引','读取本地会话索引。'],['按消息编号 去除重复记录','按消息编号去重。'],['只同步上次 更新后的消息','只同步上次更新后的消息。'],['网络恢复后 核对缺失消息','验证网络恢复后能否补齐缺失的消息。']],
  [2,['对照中英文 整理按钮文案','整理中英文按钮文案。'],['等你确认 双语按钮用词','确认中文和英文按钮的最终措辞。'],['按确认结果 更新双语按钮','替换两种语言下的按钮文案。']],
  [1,['查构建日志 定位加载瓶颈','查找首次加载耗时最长的步骤。'],['对比各步骤 首次构建耗时','对比各个步骤的构建耗时。'],['按耗时整理 构建提速建议','列出可以缩短构建时间的调整。']]
 ].map(([step,...rows])=>({step,stages:rows.map(([label,detail])=>({label,detail}))}));
 const initial=[8,12,3,1,2],groups=[initial,[9,10,11,13,14],[5,6,7,8,12]];
 const agentIds=['codex','cursor','claude','opencode','cline'];
 const sharesProgress=i=>prefs.previewAgents().progress.includes(agentIds[i]);
 const labels={thinking:'思考中',running:'执行中',waiting:'等待确认',sleeping:'休眠中',waking:'唤醒中',failure:'执行失败'};
 const stateName=t=>TodaI18n.strings[t.status==='running'?'runningState':t.status]||labels[t.status];
 const number=t=>parseInt(t.captainId),tag=t=>'Captain-'+number(t);
 const displayName=s=>s==='You'?'我':s.startsWith('Captain-')&&art(+s.slice(8))?names(+s.slice(8)):s;
 const stamp=()=>Date.now();
 function duration(t){
  const s=Math.max(0,Math.floor(((t.endedAt??stamp())-t.startedAt)/1000)),two=v=>String(v).padStart(2,'0');
  return (s>=3600?two(Math.floor(s/3600))+':':'')+two(Math.floor(s/60)%60)+':'+two(s%60);
 }
 const crowded=document.body.hasAttribute('data-many-captains')||new URLSearchParams(location.search).get('captains')==='many';
 function tasks(group){
  const rows=work.map(([agentId,title,model,status,age,description,modifiedFileCount],i)=>({
    id:'demo-'+i,agentId,title,model,status,captainId:art(group[i]).id,description,modifiedFileCount,
    progress:sharesProgress(i)?plans[i]:null,
    startedAt:stamp()-age*1000,origin:performance.now()-[4900,550,10,1820,430][i]
  }));
  if(crowded){
   const spare=cast.filter(c=>!group.includes(parseInt(c.id)));
   ['检查无障碍标签','核对翻译','整理测试报告'].forEach((title,i)=>{
    rows.push({...rows[i],id:'demo-'+i+'-extra',captainId:spare[i].id,title,description:'',
     startedAt:stamp()-(60-i*15)*1000,modifiedFileCount:0,progress:null});
   });
  }
  return rows;
 }
 let list=tasks(initial),buttons=new Map(),active=null,delay,groupIndex=0,lastFrame=-100,exiting=null;
 const sorted=rows=>rows.filter(t=>t.active!==false&&!['completed','cancelled','ended','done'].includes(String(t.status).toLowerCase()))
  .sort((a,b)=>a.startedAt-b.startedAt||String(a.id).localeCompare(String(b.id)));
 const messages=[
  {author:tag(list[2]),kind:'status',text:list[2].description},
  {author:tag(list[1]),kind:'status',text:list[1].description},
  {author:tag(list[3]),requiresConfirmation:true,text:'中文按钮用「开始使用」，可以吗？',
   choice:{key:'demo-zh',questions:[{question:'中文按钮用「开始使用」，可以吗？',options:[{label:'开始使用'},{label:'继续'}]}]}},
  {author:tag(list[3]),requiresConfirmation:true,text:'英文版用哪个按钮文案？',
   choice:{key:'demo-en',questions:[{question:'英文版用哪个按钮文案？',options:[
    {label:'Get started',description:'引导新用户完成首次设置。'},{label:'Continue',description:'继续上次未完成的设置。'}]}]}},
  {author:tag(list[0]),kind:'status',text:projectDemo?'开始设计桌面工时助手':'开始优化首页动效'},
  {author:'You',threadId:tag(list[0]),text:projectDemo?
    '给独立开发者做一款桌面工时助手。先调研漏记场景，确定技术路线和核心卖点，再打通计时、提醒和补记，最后开发、验证、上线。':
    '节奏再轻快一点，最后一张别等太久。'},
 ].filter(m=>m.kind!=='status'||sharesProgress(list.findIndex(t=>tag(t)===m.author)));
 const canvas=(size,pixels=size*2)=>{
   const c=document.createElement('canvas');c.width=c.height=pixels;c.style.width=c.style.height=size+'px';
   c.setAttribute('aria-hidden','true');return c;
 };
 function draw(c,t,now){
  const key=t.status,time=reduceMotion.matches?states[key].poster*states[key].ms:Math.max(0,now-t.origin);
  if(prefs.state.skin!=='furfur')return TodaPortraits.draw(c,prefs.state.skin,number(t),key,time);
  render(c.getContext('2d'),t.captainId,key,time,{small:c.width<=44,preview:c.width<=72});
 }
 function avatar(t,n,person){
  if(!t){
   if(prefs.state.skin!=='furfur')return TodaPortraits.still(prefs.state.skin,parseInt(person.id),n);
   // Keep a full-detail still. Only the chat rail's CSS adds the gray overlay.
   const still=canvas(n);
   render(still.getContext('2d'),person.id,'running',0);
   return still;
  }
  // Round the transparent gutter, never the art. Whole CSS pixels prevent
  // the browser from resampling a 105-pixel bitmap into a 106-pixel box.
  const portrait=person&&prefs.state.skin!=='furfur';
  const pad=portrait?Math.ceil(n*16/128):0;
  const c=canvas(n+2*pad);
  if(portrait){c.dataset.portraitPad=pad;c.style.position='absolute'}
  c.dataset.task=t.id;c.title=names(number(t))+' · '+t.title;
  draw(c,t,performance.now());return c;
 }
 function hide(){
  clearTimeout(delay);
  if(active){
   const b=buttons.get(active.id);
   b?.removeAttribute('data-peek');b?.removeAttribute('aria-describedby');
   if(b)b.querySelector('canvas').style.removeProperty('transform');
  }
  active=null;peek.hidden=true;
 }
 function later(){clearTimeout(delay);delay=setTimeout(hide,125)}
 function place(){
  if(!active)return;
  const b=buttons.get(active.id),box=b.getBoundingClientRect(),anchor=notch.getBoundingClientRect();
  if(notch.dataset.dock)return placeCaptainPeek(b);
  peek.style.top='';
  const half=b.querySelector('canvas').offsetWidth*1.5+3;
  const x=box.left+box.width/2,center=Math.min(Math.max(x,half),Math.max(half,innerWidth-half-peek.offsetWidth-8));
  b.style.setProperty('--offset',center-x+'px');
  peek.style.left=(center+half-anchor.left)+'px';
 }
 function show(t){
  if(!canPreview())return;
  clearTimeout(delay);
  if(active===t)return;
  hide();
  const b=buttons.get(t.id);
  if(!b)return;
  rail.dispatchEvent(new Event('captain:peek'));
  active=t;
  el('peekTitle').textContent=t.title;
  el('peekDetails').textContent=[t.agentId,t.model,stateName(t)].join('  ·  ');
  peek.querySelector('time').textContent=duration(t);
  peek.hidden=false;b.dataset.peek='';b.setAttribute('aria-describedby','captainPeek');
  place();paint(performance.now());
 }
 function railCanvas(){
  // The edge controls the displayed size. Keep the bitmap resolution independent.
  const c=canvas(22);
  c.style.width=c.style.height='';
  return c;
 }
 function makeButton(t){
  const b=document.createElement('button'),c=railCanvas();
  b.type='button';b.append(c);b.dataset.task=t.id;
  const current=()=>list.find(item=>item.id===b.dataset.task);
  b.onpointerenter=e=>{if(e.pointerType==='mouse')show(current())};
  b.onfocus=()=>show(current());b.onblur=b.onpointerleave=later;
  b.onkeydown=e=>{if(e.key==='Enter'&&!notch.dataset.dock&&active===current()){e.preventDefault();finish(active)}};
  return b;
 }
 function renderRail(visible,rows){
  list=rows;
  for(const [id,b] of buttons)if(!visible.some(t=>t.id===id)){
   if(active?.id===id)hide();
   b.remove();buttons.delete(id);
  }
  visible.forEach((t,i)=>{
   let b=buttons.get(t.id);
   if(!b){b=makeButton(t);buttons.set(t.id,b)}
   else if(b.dataset.skin!==prefs.state.skin||b.dataset.captain!==t.captainId){
    // A previous portrait sheet may still be loading. Its callback must not
    // paint over the new selection, particularly with reduced motion.
    b.querySelector('canvas').replaceWith(railCanvas());
   }
   b.dataset.skin=prefs.state.skin;
   b.dataset.faceSide=prefs.faceSide(number(t));
   let badge=b.querySelector('.captain-extra');
   if(t.modifiedFileCount>1){
    if(!badge){badge=document.createElement('span');badge.className='captain-extra';b.append(badge)}
    badge.textContent=t.modifiedFileCount;
    badge.style.setProperty('--badge-size',Math.max(12,4+badge.textContent.length*5)+'px');
   }else badge?.remove();
   b.dataset.captain=t.captainId;b.setAttribute('aria-label',[names(number(t)),t.agentId,t.title,stateName(t)].join(' · '));
   if(rail.children[i]!==b)rail.insertBefore(b,rail.children[i]||null);
  });
  paint(performance.now());
 }
 let completed=[];
 function publish(){
  window.dispatchEvent(new CustomEvent('notch:tasks',{detail:list.concat(completed)}));desk.refreshFolder?.();
 }
 function updates(){
  if(active)peek.querySelector('time').textContent=duration(active);
 }
 function paint(now){
  for(const t of list){
   const c=buttons.get(t.id)?.querySelector('canvas');if(!c)continue;
   const size=c.offsetWidth||22;
   const enlarged=!notch.dataset.dock&&(active===t||c.getBoundingClientRect().width>size+1);
   const n=size*(enlarged?6:2);
   if(c.width!==n)c.width=c.height=n;
   draw(c,t,now);
  }
  if(active&&notch.dataset.dock)draw(peek.querySelector('canvas'),active,now);
  if(!el('dropdown').inert){
   for(const c of el('dropdown').querySelectorAll('canvas[data-task]')){
    if(c.offsetWidth){const t=list.find(t=>t.id===c.dataset.task);if(t)draw(c,t,now)}
   }
  }
  if(exiting)draw(exiting.c,exiting.t,now);
  desk.paintFolder?.(now);
 }
 function tick(now){
  if(!reduceMotion.matches&&now-lastFrame>=1000/30-1){lastFrame=now;paint(now)}
  requestAnimationFrame(tick);
 }
 // Detach the exact current drawing. The motion and opacity use one exit clock.
 function finish(t=active){
  if(!t||!list.includes(t)||exiting)return;
  completed.unshift({...t,active:false,status:'Completed',endedAt:stamp()});
  list=list.filter(x=>x!==t);
  el('announce').textContent=t.title+'已完成';
  const b=buttons.get(t.id);
  // A shared captain stays on the edge until the last task finishes.
  if(!b||list.some(x=>x.captainId===t.captainId)){
   if(active===t)hide();
   publish();return;
  }
  const c=b.querySelector('canvas'),start=(notch.dataset.dock&&t===active?peek.querySelector('canvas'):c).getBoundingClientRect();
  const end=rail.getBoundingClientRect(),left=start.left+start.width/2,top=start.top+start.height/2;
  hide();c.className='depart';c.style.cssText='left:'+start.left+'px;top:'+start.top+'px;width:'+start.width+'px;height:'+start.height+'px';
  el('desktopScene').append(c);
  exiting={c,t};
  publish();
  const dx=end.left+8-left,dy=end.bottom-top;
  const a=c.animate([
   {transform:'translate(0,0) scale(1)',opacity:1},
   {transform:'translate('+dx*.25+'px,'+(dy*.2+4)+'px) scale(.85,.66)',opacity:.83,offset:.33},
   {transform:'translate('+dx+'px,'+dy+'px) scale(.08)',opacity:0}
  ],{duration:reduceMotion.matches?1:580,easing:'cubic-bezier(.35,0,.33,1)',fill:'forwards'});
  a.onfinish=()=>{c.remove();exiting=null};
 }
 function setGroup(i){
  hide();completed=[];groupIndex=i%groups.length;list=tasks(groups[groupIndex]);publish();
 }
 function choose(n){
  hide();let t=list.find(t=>number(t)===n);
  if(t&&!buttons.has(t.id)){
   [list[0].captainId,t.captainId]=[t.captainId,list[0].captainId];
   t=list[0];publish();
  }
  if(!t){
    if(list.length<work.length){
      const missing=tasks(initial).find(v=>!list.some(t=>t.id===v.id));list.push(missing);t=missing;
    }else t=list[0];
    t.captainId=art(n).id;t.origin=performance.now();publish();
  }
  return t;
 }
 rail.onpointerleave=later;
 peek.onpointerenter=()=>clearTimeout(delay);peek.onpointerleave=later;
 el('complete').onclick=()=>finish();
 for(const id of ['pet','meter'])el(id).addEventListener('pointerenter',hide);
 document.addEventListener('keydown',e=>{if(e.key==='Escape')hide()});
 window.addEventListener('resize',place);
 reduceMotion.addEventListener('change',()=>paint(performance.now()));
 window.addEventListener('toda:dock',()=>paint(performance.now()));
 // Simulated day totals, input/output, agents, models and hours reconcile exactly.
 const dayKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
 function startUsage(){
  const sources=work.map(([name],i)=>({id:agentIds[i],name,state:'ready'}));
  function record(i){
   const date=new Date();date.setDate(date.getDate()-6+i);
   const agents={},models=[],hours=Array(24).fill(0);
   let input=0,output=0;
   sources.forEach(({id},j)=>{
    const total=Math.round([712650,437125,262801,178483,93417][j]*[.68,1.4,.74,.91,1.21,.85,1][i]);
    const out=Math.round(total*(.110+j*.027));
    agents[id]={input:total-out,output:out,total};input+=total-out;output+=out;
    models.push({name:work[j][2],total});
   });
   const weights=hours.map((_,h)=>i===6&&h>date.getHours()?0:h<7||h>22?.01:1+Math.sin(h*4+i)*.5+(h===10||h===15?1.2:0));
   const sum=weights.reduce((a,b)=>a+b,0);
   weights.forEach((w,h)=>hours[h]=Math.floor(w*(input+output)/sum));
   hours[0]+=input+output-hours.reduce((a,b)=>a+b,0);
   return {date:dayKey(date),input,output,total:input+output,agents,models,hours};
  }
  let days=Array.from({length:7},(_,i)=>record(i)),seq=0;
  function sync(){
   const enabled=prefs.previewAgents().usage;
   const visible=sources.filter(s=>enabled.includes(s.id));
   const filtered=days.map(day=>{
    if(visible.length===sources.length)return day;
    const agents={},models=[];let input=0,output=0;
    for(const s of visible){
     const record=agents[s.id]=day.agents[s.id];
     input+=record.input;output+=record.output;models.push(day.models[sources.indexOf(s)]);
    }
    const total=input+output,hours=day.hours.map(h=>Math.floor(h*total/day.total));
    hours[0]+=total-hours.reduce((a,b)=>a+b,0);
    return {...day,input,output,total,hours,agents,models};
   });
   const idle=[{id:'workbuddy',name:'WorkBuddy',state:'idle'},{id:'antigravity',name:'Antigravity CLI',state:'idle'}];
   // Simulated output follows the same hourly distribution as the sample totals.
   // The app uses individual timestamped records from UsageCollector instead.
   const asOf=stamp(),start=new Date(asOf-86400000),hour=start.getHours();
   const prior=filtered.find(d=>d.date===dayKey(start)),today=filtered.at(-1);
   let output24h=today.output;
   if(prior?.total && prior!==today){
    const tail=prior.hours.slice(hour+1).reduce((a,b)=>a+b,0)+prior.hours[hour]*(1-start.getMinutes()/60);
    output24h+=Math.round(prior.output*tail/prior.total);
   }
   desk.updateUsage({sources:visible.concat(idle.filter(s=>enabled.includes(s.id))),days:filtered,
    output24h:visible.length?output24h:null,asOf});
  }
  window.addEventListener('toda:connections',()=>{
   for(const t of list){
    const i=Number(t.id.split('-')[1]);
    t.progress=sharesProgress(i)&&!t.id.endsWith('-extra')?plans[i]:null;
   }
   publish();sync();
  });
  sync();
  setInterval(()=>{
    const now=new Date();if(dayKey(now)!==days[6].date)days=Array.from({length:7},(_,i)=>record(i));
    const live=list.filter(t=>t.status==='running'||t.status==='thinking');
    if(!live.length||document.hidden)return;
    const i=Number(live[seq++%live.length].id.split('-')[1]),day=days[6],agent=day.agents[agentIds[i]];
    const amount=[63,118,37,286,51,92][seq%6],out=Math.floor(amount*.37);
    for(const node of [day,agent]){node.input+=amount-out;node.output+=out;node.total+=amount}
    day.models[i].total+=amount;day.hours[now.getHours()]+=amount;sync();
  },3400);
 }
 window.desk={messages,stateName,startUsage,show,hide,finish,choose,names,canvas,art,paint,
  get list(){return list},get active(){return active},reset:()=>setGroup(0),cycle:()=>setGroup(groupIndex+1)};
 window.notchCaptains={roster,demo:()=>list,sorted,displayName,render:renderRail,hide,avatar,age:duration,
  mentionTag:name=>{const t=list.find(t=>names(number(t))===name);return t?tag(t):null}};
 setInterval(updates,500);requestAnimationFrame(tick);
})();
