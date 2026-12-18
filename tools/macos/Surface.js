// The web view uses screen coordinates. AppKit only exposes the visible rectangles.
(() => {
  const root=document.documentElement, by=id=>document.getElementById(id);
  const scene=by('desktopScene'), notch=by('notch'), rail=by('captainRail');
  const pet=by('pet'), island=pet.parentElement, drop=by('dropdown');
  const setup=by('connections'), peek=by('captainPeek'), usage=by('usageBubble');
  const region=by('meterRegion'), languages=by('languageMenu');
  scene.removeAttribute('data-photo');
  const post=message=>window.webkit.messageHandlers.toda.postMessage(message);
  const edge=()=>notch.dataset.dock||'top';
  const idle=document.createElement('img');
  idle.alt='';idle.id='todaIdle';pet.append(idle);
  function idleSkin(){
    idle.src=notchCaptains.image({captainId:'01-curious'},false,false);
  }
  idleSkin();

  let active=false, scheduled=false, previous='', previousPrefs='';
  function sync(){
    scheduled=false;
    root.dataset.edge=edge();
    if(!setup.open)root.removeAttribute('data-setup');
    const prompt=setup.open&&root.hasAttribute('data-setup');
    const panel=drop.getAttribute('aria-hidden')==='false';
    const bounds=[];
    function add(el,top=false){
      if(!el||el.hidden||!el.getClientRects().length)return;
      const r=el.getBoundingClientRect();
      if(r.width>0&&r.height>0)bounds.push([r.left,top?0:r.top,r.right,r.bottom]);
    }
    if(prompt)add(setup);
    else if(panel){
      add(drop,edge()==='top');
      add(languages);
    }else{
      add(rail);
      if(edge()==='top'||!rail.childElementCount){add(island);add(idle)}
      add(usage);add(peek);
    }
    if(!bounds.length)return;
    const state={bounds,wide:prompt||panel,edge:edge(),prompt};
    const encoded=JSON.stringify(state);
    if(encoded!==previous){previous=encoded;post(state)}
    // The server uses a random loopback port. Only carry appearance and navigation across launches.
    const prefs={};
    for(const key of ['toda.ui.v1','toda.panel.v1']){
      const value=localStorage.getItem(key);
      if(value&&value.length<=2048)prefs[key]=value;
    }
    const packed=JSON.stringify(prefs);
    if(packed!==previousPrefs){previousPrefs=packed;post({prefs})}
  }
  function schedule(){
    if(!scheduled){scheduled=true;queueMicrotask(sync)}
  }
  function show(){
    active=true;
    if(setup.open){
      root.setAttribute('data-setup','');
    }else{
      clearTimeout(closeTimer);
      notchCaptains.hide();
      menu(true,'tasks');
    }
    schedule();
  }
  function hide(force=false){
    if(!force&&document.activeElement?.matches('#chatInput:focus,textarea:focus')&&document.hasFocus())return;
    active=false;
    root.removeAttribute('data-setup');
    if(!languages.hidden)by('languagePicker').click();
    cancelHover();
    clearTimeout(closeTimer);
    sidePoint=null;
    notchCaptains.hide();
    menu(false);
    schedule();
  }
  function enter(x,y){
    if(setup.open||!drop.inert)return show();
    if(edge()==='top'){
      const r=rail.getBoundingClientRect(), m=region.getBoundingClientRect();
      // Keep the original per-captain tooltip and the token bubble.
      if(r.width&&x>=r.left&&x<r.right&&y<r.bottom)return;
      if(x>=m.left&&x<m.right&&y<m.bottom){showUsage();return}
    }
    show();
  }
  function screen(bar,gap,bottom){
    scene.style.setProperty('--bar-height',bar+'px');
    root.style.setProperty('--native-bottom',bottom+'px');
    root.style.setProperty('--native-bar',bar+'px');
    notch.toggleAttribute('data-joined',!gap);
    if(gap)notch.style.setProperty('--cutout',String(gap));
    paintMenu();schedule();
  }
  // A click opens Home even when the pointer is over the numeric part.
  by('meter').onclick=show;
  window.TodaSurface={show,hide,enter,screen};
  new MutationObserver(()=>{
    if(setup.open&&(active||!drop.inert))root.setAttribute('data-setup','');
    schedule();
  }).observe(setup,{attributeFilter:['open']});
  setup.addEventListener('close',()=>{if(active)show();else schedule()});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&setup.open){e.preventDefault();hide(true)}
  },true);
  document.addEventListener('pointerdown',e=>{
    if(setup.open&&!root.hasAttribute('data-setup')){e.preventDefault();show()}
  },true);
  const resize=new ResizeObserver(schedule);
  for(const el of [rail,island,drop,peek,usage,languages,setup])resize.observe(el);
  const changes=new MutationObserver(schedule);
  for(const el of [drop,peek,usage,languages,notch]){
    changes.observe(el,{attributeFilter:['aria-hidden','hidden','data-dock','class','inert','data-joined']});
  }
  changes.observe(rail,{childList:true});
  window.addEventListener('toda:preference',()=>{idleSkin();schedule()});
  for(const name of ['click','change','keydown','toda:dock','resize'])window.addEventListener(name,schedule);
  window.addEventListener('blur',()=>{if(!setup.open&&!drop.inert)hide(true)});
  window.addEventListener('transitionend',schedule);
  screen(...window.todaScreen);
})();
