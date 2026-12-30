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
 // A skin changes the artwork only. Keep all transport IDs intact, including
 // the gap in the Furfur cast and real conversations beyond its capacity.
 const shapes=[...prefs.fur.keys()];
 // Fill the gap in the numbered cast with its last shape. Further IDs cycle
 // through the full artwork set instead of all borrowing the same face.
 const extras=Object.keys(portraits).map(id=>parseInt(id)).filter(n=>!prefs.fur.has(n));
 const substitutes=new Map(extras.map((n,i)=>[n,shapes[(i+shapes.length-1)%shapes.length]]));
 const fallback=n=>substitutes.get(n)??n;
 let cast=new Map(),working=new Map();
 function matchCast(tasks,contacts){
  if(prefs.state.skin!=='furfur')return null;
  const active=[...tasks.keys()];
  const free=new Set([...shapes].reverse()),next=new Map();
  // Always allocate working captains first, independent of inbox activity.
  for(const group of [active,contacts]){
   const priority=group.slice(0,free.size);
   if(group===active)for(const n of group){
    // An address may be recycled in the same poll that frees a face.
    // Only an ongoing task can keep a previously shared face.
    if(cast.has(n)&&tasks.get(n).some(t=>working.get(t.id)===n)){
     const art=cast.get(n);
     next.set(n,art);
     free.delete(art);
    }
   }
   for(const n of priority)if(!next.has(n)&&free.delete(n))next.set(n,n);
   for(const n of priority)if(!next.has(n)&&free.delete(fallback(n)))next.set(n,fallback(n));
   const load=new Map(shapes.map(art=>[art,0]));
   for(const art of next.values())load.set(art,load.get(art)+1);
   for(const n of group){
    if(next.has(n))continue;
    // Once every face is working, share them in skin order. Keep each
    // transport tag intact so the corresponding tab still owns its route.
    const key=free.values().next().value??(group===active?
     shapes.reduce((a,b)=>load.get(b)<load.get(a)?b:a):fallback(n));
    next.set(n,key);
    load.set(key,load.get(key)+1);
    free.delete(key);
   }
  }
  // A working captain may still be wearing a substitute after a peer leaves.
  // Give its freed shape an idle slot without overwriting the working face.
  for(const key of free)next.set(next.has(key)?extras.find(n=>!next.has(n)):key,key);
  working.clear();
  for(const [n,list] of tasks)for(const task of list)working.set(task.id,n);
  cast=next;
  return cast;
 }
 const shape=n=>cast.get(n)??fallback(n);
 function image(t,large=false){
  if(gummy&&finishes.some(([id])=>id===t.finish))
   return 'assets/notch/gummy-captains/drafts/surface-v3/'+t.finish+(large?'':'@2x')+'.png';
  const skin=prefs.state.skin,n=parseInt(t.captainId);
  const art=skin==='furfur'&&prefs.fur.get(shape(n));
  const directory=art?'gummy-captains/furfur-motion-01/'+(art.id==='12-bubbles'?'nova':art.id):
   (skin==='christmas'?'captain-motion-christmas/':'captain-motion-01/')+t.captainId;
  const state=animation[String(t.status).toLowerCase()]||'running';
  return 'assets/notch/'+directory+'/'+(motion.matches||!t.status?'portrait.png':state+'.webp');
 }
 function setArtwork(img,src){
  if(img.getAttribute('src')===src)return;
  const split=src.lastIndexOf('/');
  const inset=window.TodaRailFrames?.[src.slice(0,split)]?.[src.slice(split+1)];
  if(inset)img.style.setProperty('--art-frame','inset('+inset.join('% ')+'%)');
  else img.style.removeProperty('--art-frame');
  img.src=src;
 }
 const stamp=v=>typeof v==='number'?v:Date.parse(v);
 const age=(t,precise=false)=>{
  const end=t.active===false?t.endedAt:Date.now();
  const seconds=Math.max(0,Math.floor((end-stamp(t.startedAt))/1000));
  const m=Math.floor(seconds/60);
  if(precise){
   const parts=[m%60,seconds%60];
   if(m>=60)parts.unshift(Math.floor(m/60));
   return parts.map(v=>String(v).padStart(2,'0')).join(':');
  }
  return m<60?m+'m':Math.floor(m/60)+'h '+m%60+'m';
 };
 const nodes=new Map(),heads=new Map();let active=null,timer,clock;
 function hide(){clearTimeout(timer);clearInterval(clock);nodes.get(active)?.removeAttribute('aria-describedby');active=null;peek.hidden=true;}
 function later(){clearTimeout(timer);timer=setTimeout(hide,100)}
 function tip(id){
  if(!canPreview())return;
  const t=heads.get(id),b=nodes.get(id);
  if(!t||!b)return hide();
  clearTimeout(timer);nodes.get(active)?.removeAttribute('aria-describedby');active=id;
  rail.dispatchEvent(new Event('captain:peek'));
  b.setAttribute('aria-describedby','captainPeek');
  const img=peek.querySelector('img');
  setArtwork(img,image(t,true));
  const name=peek.querySelector('#captainName');
  name.textContent=portraits[t.captainId] || '';
  name.hidden=!name.textContent;
  peek.querySelector('strong').textContent=t.title;
  peek.querySelector('.captain-tip span').textContent=t.status+' · '+(t.model||'—');
  const tick=()=>peek.querySelector('time').textContent=age(t);
  tick();clearInterval(clock);clock=setInterval(tick,1000);
  placeCaptainPeek(b);
 }
 peek.onpointerenter=()=>clearTimeout(timer);peek.onpointerleave=later;
 rail.onpointerleave=later;
 window.addEventListener('resize',()=>{if(active)placeCaptainPeek(nodes.get(active))});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')hide()});
 for(const id of ['pet','meter'])document.getElementById(id).addEventListener('pointerenter',hide);
 function create(id){
  const b=document.createElement('button');b.type='button';
  b.append(new Image(),document.createElement('span'));b.firstChild.alt='';b.lastChild.className='captain-extra';
  b.onpointerenter=e=>{if(e.pointerType==='mouse')tip(id)};
  b.onfocus=()=>tip(id);b.onblur=b.onpointerleave=later;
  nodes.set(id,b);return b;
 }
 let last=[];
 function render(visible){
  last=visible;
  heads.clear();
  for(const t of visible)heads.set(t.id,t);
  for(const [id,b] of nodes)if(!heads.has(id)){if(active===id)hide();b.remove();nodes.delete(id)}
  visible.forEach((t,i)=>{
   const b=nodes.get(t.id)||create(t.id);
   const n=parseInt(t.captainId);
   b.dataset.faceSide=prefs.faceSide(prefs.state.skin==='furfur'?shape(n):n);
   setArtwork(b.firstChild,image(t));
   const count=t.modifiedFileCount,badge=b.lastChild;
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
  const src=image(task||{captainId:person.id,finish:person.task?.finish});
  if(person&&src.startsWith('assets/notch/captain-motion-')&&src.endsWith('.webp')){
   // Map the portrait into the WebP frame without clipping the extra motion
   // margins. Origin (12,15), fit pivot (65,64), portrait centre (64,64).
   const skin=prefs.state.skin==='christmas'?'christmas':'classic';
   const fit=portraitFit[skin][parseInt(task.captainId)]||1;
   const unit=size/(128*fit),side=160*unit+'px';
   Object.assign(img.style,{position:'absolute',width:side,height:side,
    left:'calc(50% - '+(77-fit)*unit+'px)',top:'calc(50% - '+79*unit+'px)'});
  }
  if(person)img.src=src;
  else setArtwork(img,src);
  return img;
 }
 window.notchCaptains={roster,matchCast,avatar,render,hide,sorted,demo,image,age,displayName,mentionTag};
})();
