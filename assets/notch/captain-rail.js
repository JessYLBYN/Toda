(() => {
 const rail=document.getElementById('captainRail'),peek=document.getElementById('captainPeek');
 const motion=matchMedia('(prefers-reduced-motion: reduce)');
 const animation={thinking:'thinking',running:'running',executing:'running',waiting:'waiting',sleeping:'sleeping',waking:'waking',failure:'failure'};
 const prefs=window.TodaPreferences;
 let gummy=new URLSearchParams(location.search).get('captainStyle')==='gummy';
 window.addEventListener('toda:preference',e=>{if(e.detail==='skin')gummy=false});
 // Keep the transport's Captain-N identifiers independent of the displayed skin.
 const portraits = window.portraitNames;
 const names = new Map(), tags = new Map();
 for (const [id,name] of Object.entries(portraits)) {
  const tag = 'Captain-'+Number(id.slice(0,2));
  names.set(tag,name);
  tags.set(name.toLowerCase(),tag);
 }
 const displayName = tag=>names.get(tag) || tag;
 const mentionTag = name=>tags.get(name.toLowerCase()) || (/^captain-[1-9]\d?$/i.test(name) ? 'Captain-'+name.slice(8) : null);
 const finishes=[['sour','酸砂'],['frost','磨砂'],['clear','晶透']];
 // A portrait ID need not exist in the smaller Furfur cast. Keep the original
 // task/thread IDs and reserve exact matches before assigning spare artwork.
 const substitutes=new Map();
 function matchStrip(visible){
  const numbers=new Set(visible.map(t=>parseInt(t.captainId)));
  const free=new Set(prefs.fur.keys());
  for(const n of numbers)free.delete(n);
  for(const [n,key] of substitutes){
   if(!numbers.has(n)||!free.delete(key))substitutes.delete(n);
  }
  for(const n of numbers){
   if(prefs.fur.has(n)||substitutes.has(n))continue;
   const key=free.values().next().value;
   substitutes.set(n,key);
   free.delete(key);
  }
 }
 function image(t,large=false,strip=true){
  if(gummy&&finishes.some(([id])=>id===t.finish))
   return 'assets/notch/gummy-captains/drafts/surface-v3/'+t.finish+(large?'':'@2x')+'.png';
  const skin=prefs.state.skin,n=parseInt(t.captainId);
  const key=strip&&substitutes.has(n)?substitutes.get(n):n;
  const art=skin==='furfur'&&prefs.fur.get(key);
  const directory=art?'gummy-captains/furfur-motion-01/'+(art.id==='12-bubbles'?'nova':art.id):
   (skin==='christmas'?'captain-motion-christmas/':'captain-motion-01/')+t.captainId;
  const state=animation[String(t.status).toLowerCase()]||'running';
  return 'assets/notch/'+directory+'/'+(motion.matches||!t.status?'portrait.png':state+'.webp');
 }
 const stamp=v=>typeof v==='number'?v:Date.parse(v);
 const age=t=>{
  const m=Math.max(0,Math.floor((Date.now()-stamp(t.startedAt))/60000));
  return m<60?m+'m':Math.floor(m/60)+'h '+m%60+'m';
 };
 const nodes=new Map(),heads=new Map();let active=null,timer,clock;
 function hide(){clearTimeout(timer);clearInterval(clock);nodes.get(active)?.removeAttribute('aria-describedby');active=null;peek.hidden=true;}
 function later(){clearTimeout(timer);timer=setTimeout(hide,100)}
 function tip(id){
  if(rail.parentElement.dataset.dock)return;
  const t=heads.get(id),b=nodes.get(id);
  if(!t||!b)return hide();
  clearTimeout(timer);nodes.get(active)?.removeAttribute('aria-describedby');active=id;
  rail.dispatchEvent(new Event('captain:peek'));
  b.setAttribute('aria-describedby','captainPeek');
  const img=peek.querySelector('img');
  if(img.getAttribute('src')!==image(t,true))img.src=image(t,true);
  const name=peek.querySelector('#captainName');
  name.textContent=portraits[t.captainId] || '';
  name.hidden=!name.textContent;
  peek.querySelector('strong').textContent=t.title;
  peek.querySelector('.captain-tip span').textContent=t.status+' · '+(t.model||'—');
  const tick=()=>peek.querySelector('time').textContent=age(t);
  tick();clearInterval(clock);clock=setInterval(tick,1000);
  peek.hidden=false;
  peek.style.left=(rail.offsetLeft+b.offsetLeft+b.offsetWidth/2-24)+'px';
 }
 peek.onpointerenter=()=>clearTimeout(timer);peek.onpointerleave=later;
 rail.onpointerleave=later;
 document.addEventListener('keydown',e=>{if(e.key==='Escape')hide()});
 for(const id of ['pet','meter'])document.getElementById(id).addEventListener('pointerenter',hide);
 function create(id){
  const b=document.createElement('button');b.type='button';
  b.append(new Image(),document.createElement('span'));b.firstChild.alt='';b.lastChild.className='captain-extra';
  b.onpointerenter=b.onfocus=b.onclick=()=>tip(id);b.onblur=later;
  nodes.set(id,b);return b;
 }
 function fileCount(task){
  if(Array.isArray(task.modifiedFiles))return new Set(task.modifiedFiles.filter(p=>typeof p==='string'&&p.trim())).size;
  return Number.isSafeInteger(task.modifiedFileCount)&&task.modifiedFileCount>0?task.modifiedFileCount:0;
 }
 let last=[];
 function render(visible){
  last=visible;
  matchStrip(visible);
  heads.clear();
  for(const t of visible)heads.set(t.id,t);
  for(const [id,b] of nodes)if(!heads.has(id)){if(active===id)hide();b.remove();nodes.delete(id)}
  visible.forEach((t,i)=>{
   const b=nodes.get(t.id)||create(t.id);
   const n=parseInt(t.captainId);
   b.dataset.faceSide=prefs.faceSide(substitutes.get(n)??n);
   if(b.firstChild.getAttribute('src')!==image(t))b.firstChild.src=image(t);
   const count=fileCount(t),badge=b.lastChild;
   badge.hidden=count<2;badge.textContent=count<2?'':String(count);
   badge.style.setProperty('--badge-size',Math.max(12,4+badge.textContent.length*5)+'px');
   b.setAttribute('aria-label',[portraits[t.captainId],t.agentId,t.title].filter(Boolean).join(' · ')+(count>1?'，正在修改 '+count+' 个文件':''));
   if(rail.children[i]!==b)rail.insertBefore(b,rail.children[i]||null);
  });
  if(active)tip(active);
 }
 motion.addEventListener('change',()=>render(last));
 function sorted(snapshot){
  return snapshot.filter(t=>t&&t.agentId&&t.id&&Number.isFinite(stamp(t.startedAt))&&
   /^[0-9]{2}-[a-z]+$/.test(t.captainId)&&t.active!==false&&!['completed','cancelled','ended','done'].includes(String(t.status).toLowerCase()))
   .sort((a,b)=>stamp(a.startedAt)-stamp(b.startedAt)||String(a.id).localeCompare(String(b.id)));
 }
 const ids=['01-curious','03-brave','09-exact','22-bashful','15-loyal','16-sunny','21-slowburn','29-defiant','28-wistful','11-gentle','07-careful'];
 function demo(){
  const crowded=new URLSearchParams(location.search).get('captains')==='many';
  const stages=['查看任务','调整界面','检查显示','确认效果'].map(label=>({label}));
  return ids.slice(0,gummy?3:crowded?11:1).map((captainId,i)=>({
   id:'task-'+i,agentId:'Agent '+(i<3?1:i-1),captain:Number(captainId.slice(0,2)),captainId,
   startedAt:Date.now()-(crowded?12-i:0)*60000,title:['桌宠','头像预览','检查素材'][i]||'任务 '+(i+1),
   ...(gummy?{finish:finishes[i][0],title:finishes[i][1]}:{}),
   modifiedFileCount:!gummy&&crowded?[3,1,0,2][i%4]:0,
   progress:{step:[1,2,4][i%3],stages},
   status:['Thinking','Running','Waiting'][i%3],description:i?'处理当前任务':'打开桌宠文件',model:'gpt-6.2-sol'
  }));
 }
 const roster=Object.entries(portraits).map(([id,name])=>{
  return {id,name,tag:'Captain-'+parseInt(id)};
 });
 // build_cast_motion.cjs fits the entire six-state set in 3.5% steps if a
 // gesture would run off the frame. These are the non-default WebP exports.
 const portraitFit={
  classic:{19:.965},
  christmas:{2:.965,3:.965,5:.93,15:.965,16:.965,18:.965,20:.965,25:.965,26:.965,30:.965}
 };
 function avatar(task,size,person){
  const img=new Image();
  img.width=img.height=size;img.alt='';
  const src=image(task||{captainId:person.id,finish:person.task?.finish},false,!person);
  if(person&&src.startsWith('assets/notch/captain-motion-')&&src.endsWith('.webp')){
   // Map the portrait into the WebP frame without clipping the extra motion
   // margins. Origin (12,15), fit pivot (65,64), portrait centre (64,64).
   const skin=prefs.state.skin==='christmas'?'christmas':'classic';
   const fit=portraitFit[skin][parseInt(task.captainId)]||1;
   const unit=size/(128*fit),side=160*unit+'px';
   Object.assign(img.style,{position:'absolute',width:side,height:side,
    left:'calc(50% - '+(77-fit)*unit+'px)',top:'calc(50% - '+79*unit+'px)'});
  }
  img.src=src;
  return img;
 }
 window.notchCaptains={roster,avatar,render,hide,sorted,demo,image,age,displayName,mentionTag};
})();
