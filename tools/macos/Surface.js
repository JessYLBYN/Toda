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

  let active=false, scheduled=false, previous='', previousPrefs='', activity=null;
  function sync(){
    scheduled=false;
    root.dataset.edge=edge();
    if(!setup.open)root.removeAttribute('data-setup');
    const prompt=setup.open&&root.hasAttribute('data-setup');
    const panel=drop.getAttribute('aria-hidden')==='false';
    const flight=window.TodaDocking?.bounds;
    const split=activity&&edge()==='top'&&!flight;
    const bounds=[];
    function add(el,top=false){
      if(!el||el.hidden||!el.getClientRects().length)return;
      const r=el.getBoundingClientRect();
      if(r.width>0&&r.height>0)bounds.push([r.left,top?0:r.top,r.right,r.bottom]);
    }
    if(flight){
      const {x,y,w,h}=flight;
      bounds.push([x,y,x+w,y+h]);
    }else if(prompt)add(setup);
    else if(panel){
      add(drop,edge()==='top');
      add(languages);
    }else{
      add(rail);
      add(island);
      add(usage);
      add(peek);
    }
    if(!bounds.length)return;
    // Leave both visibility and mouse events to the system, even when the
    // expanded panel reaches into the menu bar.
    if(split&&(prompt||panel)){
      const [l,,r]=bounds[0],{left,right,bar}=activity;
      bounds[0][1]=bar;
      if(l<left)bounds.push([l,0,Math.min(r,left),bar]);
      if(r>right)bounds.push([Math.max(l,right),0,r,bar]);
    }
    const meterWidth=edge()==='top'?Math.ceil(region.getBoundingClientRect().width-
      parseFloat(getComputedStyle(by('meter')).paddingLeft)+13):0;
    const state={bounds,meterWidth,wide:prompt||panel||!!flight,edge:edge(),prompt,
      tracking:!!window.TodaDocking?.tracking,
      moving:!!flight,dragging:!!flight&&TodaDocking.dragging,turn:window.TodaDocking?.turn,
      lip:!panel&&!prompt&&!flight&&sideDock()};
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
    if(window.TodaDocking?.busy)return;
    active=true;
    if(setup.open){
      root.setAttribute('data-setup','');
    }else{
      clearTimeout(closeTimer);
      notchCaptains.hide();
      menu(true);
    }
    schedule();
  }
  function openHome(){
    if(window.TodaDocking?.busy)return;
    if(!setup.open)by('openHome').click();
    show();
  }
  function hide(force=false){
    if(window.TodaDocking?.busy)return;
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
    if(window.TodaDocking?.busy||window.TodaDocking?.tracking)return;
    if(setup.open||!drop.inert)return show();
    // Mouse polling can run after WebKit has already shown a tooltip.
    // Apply the same hit rules and never turn a tooltip into a panel.
    const hit=element=>containsPoint(element.getBoundingClientRect(),{x,y});
    if(hit(pet)&&(sideDock()||hasNotch()))return show();
    if(hit(island)&&!sideDock())return showUsage();
    if(hit(rail)&&peek.hidden){
      const button=[...rail.children].find(hit);
      button?.onpointerenter?.({pointerType:'mouse'});
    }
  }
  function screen(bar,gap,bottom,left,right){
    scene.style.setProperty('--bar-height',bar+'px');
    root.style.setProperty('--native-bottom',bottom+'px');
    root.style.setProperty('--native-bar',bar+'px');
    activity=left>=0&&right>left&&right<innerWidth?{left,right,bar}:null;
    notch.toggleAttribute('data-activity',!!activity);
    if(activity){
      gap=right-left;
      root.style.setProperty('--activity-left',left+'px');
      root.style.setProperty('--activity-right',right+'px');
    }
    notch.toggleAttribute('data-joined',!gap);
    if(gap)notch.style.setProperty('--cutout',String(gap));
    else notch.style.removeProperty('--cutout');
    paintMenu();schedule();
  }
  // On the Mac the non-activating window can lose web focus or receive a
  // stale pointerleave while being resized. Its screen-space tracker owns
  // top-panel dismissal. The other edges and Windows retain their handlers.
  const tracksTopPointer=()=>!window.todaWindows&&edge()==='top';
  window.TodaSurface={show,openHome,hide,enter,screen,tracksTopPointer};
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
  changes.observe(peek,{attributeFilter:['hidden','style']});
  changes.observe(rail,{childList:true});
  window.addEventListener('toda:preference',schedule);
  for(const name of ['click','change','keydown','toda:dock','toda:motion','resize'])window.addEventListener(name,schedule);
  window.addEventListener('blur',()=>{
    if(!tracksTopPointer()&&!setup.open&&!drop.inert)hide(true);
  });
  window.addEventListener('transitionend',schedule);
  screen(...window.todaScreen);
  // Use the host's explicit launch path so a stationary pointer outside
  // the panel cannot immediately dismiss it. Normal hover still restores the last page.
  window.todaConnectionsReady?.then(saved=>{
    if(saved&&drop.inert&&!setup.open)post({launchHome:true});
  });
})();
