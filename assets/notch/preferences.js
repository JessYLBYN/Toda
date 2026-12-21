// Keep display preferences separate from permissions granted to local agents.
(() => {
 const get=id=>document.getElementById(id),page=get('preferences'),gear=get('openSettings');
 const params=new URLSearchParams(location.search),i18n=window.TodaI18n;
 const desktop=!!window.deskIcons;
 const rightPreview=desktop&&document.body.hasAttribute('data-preview-right');
 const key=rightPreview?'toda.preview-right.ui.v1':'toda.ui.v1';
 function readSettings(){
  try{return JSON.parse(localStorage.getItem(key)??(rightPreview?localStorage.getItem('toda.ui.v1'):null))}catch{}
 }
 const skins={furfur:'Furfur',classic:'Tough Guy'};
 // One portrait card. The old "christmas" skin and preview URLs still select its hat.
 function appearance(saved){
  const skin=saved?.skin;
  return {
   skin:skin==='christmas'?'classic':Object.hasOwn(skins,skin)?skin:desktop?'furfur':'classic',
   christmas:skin==='christmas'||saved?.christmas===true
  };
 }
 const saved=readSettings(),preview=params.get('captainStyle');
 let stored=appearance(saved);
 const selected=preview?appearance({skin:preview}):stored;
 const artwork=({skin,christmas})=>skin==='classic'&&christmas?'christmas':skin;
 const state={
  skin:artwork(selected),
  position:rightPreview?'right':['top','right','bottom','left'].includes(saved?.position)?saved.position:'top',
  language:i18n.supported(params.get('lang'))||i18n.supported(saved?.language)||'system',
  confirm:saved?.confirm!==false,quiet:saved?.quiet!==false,
 };
 const fur=new Map(FurfurCast.map(c=>[parseInt(c.id),c]));
 // Furfur's design centre is x=62 and the eyes sit 8.25 units either
 // side of the face centre. Only turn artwork with both eyes on one side.
 function faceSide(n){
  const art=state.skin==='furfur'&&fur.get(n);
  if(!art)return '';
  const dx=art.face[0]-62;
  return Math.abs(dx)<=8.25?'':dx<0?'left':'right';
 }
 const portraits=Object.keys(portraitNames);
 const catalog=i18n.preferences;
 function colors(n){
  if(state.skin==='furfur'&&fur.has(n))return fur.get(n).colors;
  const color=portraitColors[portraits[n-1]];
  return state.skin==='christmas'?['#CE3847',color,color]:[color,color,color];
 }
 const picker=get('languagePicker'),status=get('preferenceStatus');
 const showStatus=text=>{status.textContent=text;status.hidden=!text};
 const prefs=window.TodaPreferences={state,colors,fur,faceSide,showStatus,get labels(){return catalog[i18n.locale]}};
 // Remember only navigation. A preview tour and temporary popovers do not own it.
 const panelKey='toda.panel.v1';
 const tablist=get('settingsTabs'),tabs=[...tablist.children];
 let last;
 try{last=JSON.parse(localStorage.getItem(panelKey))}catch{}
 const startInChat=document.body.hasAttribute('data-open-chat')||params.has('chat');
 const layoutPreview=document.body.hasAttribute('data-open-layout');
 // Migrate the previous three-tab layout. Only remember the captain ID, never chat text.
 prefs.panel={
  view:last?.view==='chat'||last?.tab==='chatTab'||(!last&&startInChat)?'chat':'home',
  tab:last?.tab==='usageTab'?'usageTab':'listTab',
  completedOpen:last?.completedOpen===true,
  thread:typeof last?.thread==='string'?last.thread:null,
  settings:layoutPreview||last?.settings===true||(!last&&document.body.hasAttribute('data-open-settings')),
  settingsTab:layoutPreview?'orderTab':tabs.find(t=>t.id===last?.settingsTab)?.id||tabs[0].id
 };
 prefs.rememberPanel=next=>{
  prefs.panel=next;
  try{localStorage.setItem(panelKey,JSON.stringify(next))}catch{} // In-memory fallback.
 };
 // File previews can try the controls but never grant access to the local service.
 const demoKey='toda.preview-agents.v1';
 const ids=['codex','cursor','claude','opencode','cline'];
 let demo={usage:ids,progress:ids,codexTasks:true,codexChat:true};
 try{
  const stored=JSON.parse(localStorage.getItem(demoKey));
  if(Array.isArray(stored?.usage)&&Array.isArray(stored?.progress))demo=stored;
 }catch{}
 prefs.previewAgents=(selection)=>{
  if(selection){
   demo={usage:selection.usage,progress:selection.progress,codexTasks:!!selection.codexTasks,codexChat:!!selection.codexChat};
   try{localStorage.setItem(demoKey,JSON.stringify(demo))}catch{}
  }
  return demo;
 };
 function apply(change,persist=true){
  if(!change||change==='language'){
   i18n.use(state.language);
   const words=prefs.labels;
   get('orderPanel').dir=body.dir=tablist.dir=['ar','fa','he'].includes(i18n.locale)?'rtl':'ltr';
   positionTab();
   gear.title=words.settings;gear.setAttribute('aria-label',words.settings);
   for(const span of page.querySelectorAll('[data-pref-label]'))span.textContent=words[span.dataset.prefLabel];
   options[0].textContent=words.system;
   const selected=codes.indexOf(state.language);
   options.forEach((option,i)=>option.setAttribute('aria-selected',String(i===selected)));
   get('languageValue').textContent=options[selected].textContent;
   picker.value=state.language;
   get('notifyPermission').textContent=words.authorize;
  }
  if(change){
   if(persist){
    try{
     // A skin change in another window must preserve this preview's placement.
     const latest=readSettings();
     const choice=change==='skin'||!latest?.skin?currentSkin():appearance(latest);
     localStorage.setItem(key,JSON.stringify({...state,...latest,[change]:state[change],...choice}));
     if(change==='skin'||!latest?.skin)stored=choice;
    }catch{showStatus(i18n.locale.startsWith('zh')?'当前浏览器只允许在本页保留设置。':'Settings are available for this page only.')}
   }
   window.dispatchEvent(new CustomEvent('toda:preference',{detail:change}));
  }
 }
 const menu=get('languageMenu'),body=get('generalPanel');
 const codes=['system',...i18n.locales];
 let active=0,search='',lastKey=0;
 const options=codes.map((code,i)=>{
  const option=document.createElement('div');
  option.setAttribute('role','option');option.id='language-'+code;
  if(i){
   const name=document.createElement('bdi');
   name.lang=code;name.textContent=catalog[code].name;option.append(name);
  }
  option.onpointermove=event=>{if(event.pointerType==='mouse')highlight(i,false)};
  option.onclick=()=>choose(i);
  menu.append(option);
  return option;
 });
 function highlight(i,reveal=true){
  options[active].classList.remove('active');
  active=Math.max(0,Math.min(i,options.length-1));
  const option=options[active];
  option.classList.add('active');
  picker.setAttribute('aria-activedescendant',option.id);
  if(!reveal)return;
  const top=option.offsetTop-5,bottom=option.offsetTop+option.offsetHeight+5;
  if(top<menu.scrollTop)menu.scrollTop=top;
  else if(bottom>menu.scrollTop+menu.clientHeight)menu.scrollTop=bottom-menu.clientHeight;
 }
 function positionMenu(){
  if(menu.hidden)return;
  const box=page.getBoundingClientRect(),anchor=picker.getBoundingClientRect();
  // The local preview scales its entire desktop using CSS zoom.
  const scale=box.width/page.offsetWidth;
  const above=anchor.top-box.top-10,below=Math.min(box.bottom,innerHeight)-anchor.bottom-10;
  const flip=below<210*scale&&above>below;
  menu.dir=body.dir;
  menu.style.setProperty('--menu-room',Math.floor((flip?above:below)/scale)+'px');
  menu.style.left=(body.dir==='rtl'?(anchor.left-box.left)/scale:(anchor.right-box.left)/scale-menu.offsetWidth)+'px';
  menu.style.top=(flip?(anchor.top-box.top)/scale-menu.offsetHeight-4:(anchor.bottom-box.top)/scale+4)+'px';
 }
 function openMenu(){
  menu.hidden=false;picker.setAttribute('aria-expanded','true');
  positionMenu();
  const i=codes.indexOf(state.language);
  menu.scrollTop=options[i].offsetTop-menu.clientHeight/2;
  highlight(i);
 }
 function closeMenu(){
  menu.hidden=true;picker.setAttribute('aria-expanded','false');
  picker.removeAttribute('aria-activedescendant');search='';
 }
 function choose(i){
  closeMenu();
  if(state.language!==codes[i]){state.language=codes[i];apply('language')}
  picker.focus({preventScroll:true});
 }
 picker.onclick=()=>{picker.focus({preventScroll:true});menu.hidden?openMenu():closeMenu()};
 menu.onmousedown=e=>e.preventDefault();
 picker.onkeydown=e=>{
  if(e.key==='Tab'){closeMenu();return}
  if(e.ctrlKey||e.metaKey||e.isComposing)return;
  if(e.key==='Enter'||e.key===' '){
   e.preventDefault();menu.hidden?openMenu():choose(active);return;
  }
  const delta={ArrowDown:1,ArrowUp:-1,Home:-codes.length,End:codes.length,PageUp:-8,PageDown:8};
  if(Object.hasOwn(delta,e.key)){
   e.preventDefault();
   if(menu.hidden)openMenu();
   highlight(active+delta[e.key]);return;
  }
  if(e.key.length!==1||e.altKey)return;
  e.preventDefault();
  if(menu.hidden)openMenu();
  search=(e.timeStamp-lastKey<750?search:'')+e.key.toLowerCase();
  lastKey=e.timeStamp;
  const index=options.findIndex(option=>option.textContent.toLowerCase().startsWith(search));
  if(index>=0)highlight(index);
 };
 function dismissOutside(e){
  if(!menu.hidden&&!picker.contains(e.target)&&!menu.contains(e.target))closeMenu();
 }
 document.addEventListener('pointerdown',dismissOutside,true);
 document.addEventListener('focusin',dismissOutside);
 window.addEventListener('resize',positionMenu);
 body.addEventListener('scroll',closeMenu);
 for(const kind of ['confirm','quiet']){
  const input=get(kind+'Alerts');
  input.checked=state[kind];
  input.onchange=()=>{state[kind]=input.checked;apply(kind)};
 }
 const gallery=window.TodaSkinGallery(get('skinGallery'),prefs);
 function sample(skin,n){
  if(skin!=='furfur'){
   const c=TodaPortraits.still(skin,n,55);c.removeAttribute('style');return c;
  }
  const c=document.createElement('canvas');c.width=c.height=120;
  FurfurMotion.render(c.getContext('2d'),fur.get(n).id,'running',0);
  return c;
 }
 const placement=window.TodaPlacement(get('orderPanel'),prefs,sample,edge=>{
  state.position=edge;apply('position');
 });
 prefs.previewTasks=placement.update;
 prefs.dockTo=placement.dockTo;
 const skinInputs=new Map(),hat=get('christmasHat'),hatOption=get('christmasOption');
 function currentSkin(){
  return {skin:state.skin==='furfur'?'furfur':'classic',christmas:hat.checked};
 }
 function paintSamples(){
  if(page.hidden||get('skinPanel').hidden)return;
  for(const [skin,input] of skinInputs){
   const art=input.nextElementSibling,style=artwork({skin,christmas:hat.checked});
   if(art.dataset.skin===style)continue;
   art.dataset.skin=style;
   art.replaceChildren(...(skin==='furfur'?[1,8,3]:[3,1,11]).map(n=>sample(style,n)));
  }
 }
 function selectSkin(choice,persist=true){
  const previous=state.skin;
  state.skin=artwork(choice);
  skinInputs.get(choice.skin).checked=true;
  hat.checked=choice.christmas;
  hatOption.hidden=choice.skin!=='classic';
  paintSamples();
  if(persist||previous!==state.skin)apply('skin',persist);
  gallery.sync();
 }
 hat.onchange=()=>selectSkin(currentSkin());
 for(const [skin,name] of Object.entries(skins)){
  const label=document.createElement('label'),input=document.createElement('input'),title=document.createElement('span');
  const art=document.createElement('span');art.className='skin-sample';art.setAttribute('aria-hidden','true');
  input.type='radio';input.name='skin';input.value=skin;
  skinInputs.set(skin,input);
  input.onchange=()=>selectSkin({skin,christmas:hat.checked});
  title.translate=false;title.textContent=name;
  label.append(input,art,title);get('skinOptions').append(label);
 }
 selectSkin(selected,false);
 // Separate preview windows share the selection. Repaint without writing it back.
 function syncSettings(){
  const latest=readSettings(),next=appearance(latest);
  if(!rightPreview&&['top','right','bottom','left'].includes(latest?.position)&&latest.position!==state.position){
   state.position=latest.position;
   placement.syncEdge();
  }
  if(!latest?.skin||next.skin===stored.skin&&next.christmas===stored.christmas)return;
  stored=next;
  selectSkin(next,false);
 }
 window.addEventListener('storage',event=>{if(event.key===key)syncSettings()});
 window.addEventListener('focus',syncSettings);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncSettings()});
 function positionTab(){
  const index=tabs.findIndex(tab=>tab.id===prefs.panel.settingsTab);
  const slot=tablist.dir==='rtl'?tabs.length-1-index:index;
  tablist.style.setProperty('--slide',slot*100+'%');
 }
 function displayTab(){
  closeMenu();
  for(const tab of tabs){
   const selected=tab.id===prefs.panel.settingsTab;
   tab.setAttribute('aria-selected',String(selected));
   tab.tabIndex=selected?0:-1;
   get(tab.getAttribute('aria-controls')).hidden=!selected;
  }
  positionTab();
  paintSamples();
  gallery.sync();placement.sync();
 }
 for(const [i,tab] of tabs.entries()){
  tab.onclick=()=>{
   if(tab.id!==prefs.panel.settingsTab)prefs.rememberPanel({...prefs.panel,settingsTab:tab.id});
   displayTab();
  };
  tab.onkeydown=e=>{
   const dir=tablist.dir==='rtl'?-1:1;
   const next={Home:0,End:tabs.length-1,ArrowLeft:i-dir,ArrowRight:i+dir}[e.key];
   if(next===undefined)return;
   e.preventDefault();
   const target=tabs[(next+tabs.length)%tabs.length];
   target.focus();target.click();
  };
 }
 apply();
 prefs.displaySettings=open=>{
  gear.setAttribute('aria-expanded',String(open));
  if(open&&page.hidden){body.scrollTop=0;showStatus('')}
  page.hidden=!open;
  displayTab();
 };
 document.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||menu.hidden||get('connections').open)return;
  event.preventDefault();
  closeMenu();
 });
 const dropdown=get('dropdown');
 new MutationObserver(()=>{
  if(dropdown.inert&&!menu.hidden)closeMenu();
 }).observe(dropdown,{attributes:true,attributeFilter:['inert']});
})();
