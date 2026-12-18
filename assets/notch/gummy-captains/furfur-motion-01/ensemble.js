// Furfur • procedural vector silhouettes, curved fibres and independent expressions.
// 124-unit design on a fixed 144-unit stage. No image or network inputs.
window.FurfurMotion = (() => {
  'use strict';
  const cast=window.FurfurCast, nova=window.FurfurNova, states=nova.states;
  const TAU=2*Math.PI, rad=Math.PI/180, ink='#271d42', cream='#fffdf6';
  const {sin,cos,abs,max,min,exp,hypot}=Math;
  const mix=(a,b,t)=>a+(b-a)*t, wave=x=>(1-cos(TAU*x))/2;
  const clamp=x=>max(0,min(1,x));
  function ease(x){x=clamp(x);return x*x*(3-2*x)}
  const ramp=(x,a,b)=>ease((x-a)/(b-a));
  const pulse=(x,a,b,c,d)=>ramp(x,a,b)*(1-ramp(x,c,d));
  const blend=(a,b,k)=>'#'+[1,3,5].map(i=>Math.round(mix(parseInt(a.slice(i,i+2),16),
    parseInt(b.slice(i,i+2),16),k)).toString(16).padStart(2,'0')).join('');
  function seed(n){return ()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296)}
  const characters=new Map(cast.map(r=>[r.id,r]));
  // cycles, lean, startle, sleep depth, cue corner, home eye height, running action
  const rhythm={
    bear:      [5,1.06,1.05, .9,   1,16.8,'交替抖耳，蓄力后左右蹦跳。'],
    ring:      [4, .88, .91, .8,   1,16.8,'重心绕着圆孔转，滚向一侧再弹回来。'],
    worm:      [3, .82, .74,1.14, -1,14,  '探头向前伸，拱起背，尾巴慢慢跟上。'],
    pyramid:   [3, .64, .76, .74,  1,12,  '底边站稳，尖顶左右蓄力，再向上伸展。'],
    cylinder:  [6, .68,1.06, .83,  1,14,  '摆正身子，像盖章一样快速压下、弹起。'],
    watermelon:[4,1.18,1.12, .96,  1,15,  '沿着弧形底边摇摆，两头翘起，弯起笑眼弹一下。'],
    rainbow:   [4,1.0, .92, .95,  -1,16.8,'圆拱左倾弹两下，右倾弹两下。蜜桃粉沿着拱顶向右晕开，再慢慢流回来。'],
    bean:      [5,1.23,1.1, 1,     1,16.8,'先探头，再交替翘起两端，一蹦一蹦往前挪。'],
    peach:     [3, .76, .78,1.15,  1,14,  '两瓣慢半拍地弹起，落地后软软地颤两下。'],
    block:     [5, .77,1.14, .85,  1,15,  '上面的积木先缩下去，再弹出，底座跟着小跳。'],
    bubbles:   [3,1,1,1,1,18,'三颗绒球错开弹起，眼睛弯成月牙，再一起落地。'],
    heart:     [3, .9, .88,1.05,   1,13,  '一重一轻两次心跳，两边的心瓣跟着鼓起来。'],
    licorice:  [4, .9, .99, .84,  1,16.8,'卷线收紧，尾端跟着绕动，再松开回弹。']
  };
  for(const r of cast){
    r.kind=r.id.split('-')[1];
    [r.cycles,r.lean,r.startle,r.depth,r.side,r.eye,r.action]=rhythm[r.kind];
    r.nickname=({bean:'Peek',bubbles:'Nova'})[r.kind]||'';
  }

  // A single persistent field of strands and specular bands. Generate it only
  // on first use. Randomness never enters the animation clock.
  function velvet(r){
    const cv=document.createElement('canvas'), scale=4;
    cv.width=cv.height=160*scale;
    const c=cv.getContext('2d'),rand=seed(80323+parseInt(r.id)*71);
    c.scale(scale,scale);c.translate(18,18);
    const [x,y,x1,y1]=r.bounds,[u,v]=r.light,[a,b,d]=r.colors;
    c.save();c.translate(x,y);c.scale(x1-x,y1-y);
    const field=c.createLinearGradient(u,v,1-u,1-v);
    field.addColorStop(0,b);field.addColorStop(.28,b);field.addColorStop(1,d);
    const bloom=c.createRadialGradient(u,v,0,u,v,.76);
    bloom.addColorStop(0,a);bloom.addColorStop(.27,a+'cf');bloom.addColorStop(1,a+'00');
    const secondary=c.createRadialGradient(1-u,v,0,1-u,v,.62);
    secondary.addColorStop(0,b+'cc');secondary.addColorStop(1,b+'00');
    // Keep the arch's fibres and glints stationary while its colours travel.
    if(!r.wash)for(const g of [field,bloom,secondary]){c.fillStyle=g;c.fillRect(-1,-1,3,3)}
    c.restore();
    const lamps=r.lights.map(([x,y,w,h,angle,power,bend=0])=>{
      const cs=cos(angle*rad),sn=sin(angle*rad);
      return (X,Y)=>{
        const s=(X-x)*cs+(Y-y)*sn,t=(Y-y)*cs-(X-x)*sn-bend*s*s;
        return power*exp(-((s/w)**2+(t/h)**2));
      };
    });
    const [hx,hy]=r.part,[fx,fy]=r.face;
    const paths=Array.from({length:12},()=>new Path2D());
    for(let i=0;i<18000;i++){
      const x=5+rand()*114,y=6+rand()*111;
      const theta=Math.atan2(y-hy,1.4*(x-hx))+.35*cos(.11*x-.08*y)+.25*sin(.14*y+.09*x)+.30*(rand()-.5);
      const dist=hypot(x-fx,y-fy+6);
      if(dist<30 && rand()<.56)continue;
      const s=sin(theta),q=cos(theta),w=.12+.23*rand(),len=r.pile*(.28+.56*rand());
      const X=x+q*len,Y=y+s*len, bend=(rand()-.5)*.32;
      const strength=lamps.reduce((sum,f)=>sum+f(x,y),.07)*clamp((dist-12)/15);
      const band=rand()<.43?0:1+min(10,Math.round(strength*(4+7*rand())));
      strand(paths[band],x,y,X,Y,s*w,q*w,bend);
    }
    for(let i=0;i<paths.length;i++){
      c.fillStyle=i?r.fur[0]:r.fur[1];c.globalAlpha=i?.067+(i-1)*.039:.052;c.fill(paths[i]);
    }
    const pattern=c.createPattern(cv,'no-repeat');
    pattern.setTransform(new DOMMatrix([1/scale,0,0,1/scale,-18,-18]));
    return pattern;
  }
  function strand(path,x,y,X,Y,w,h,bend){
    const mx=x*.45+X*.55,my=y*.45+Y*.55;
    path.moveTo(x+w*.51,y-h*.51);
    path.quadraticCurveTo(mx+w*(.42-bend),my-h*(.42-bend),X-w*bend,Y+h*bend);
    path.quadraticCurveTo(mx-w*(.42+bend),my+h*(.42+bend),x-w*.51,y+h*.51);
  }
  // Sample the actual Beziers at equal arc length, including the inner rim.
  function contours(r,tiny,preview){
    const rand=seed(1376+parseInt(r.id)*71);
    return r.d.split(/(?=M)/).map((d,k)=>{
      const path=document.createElementNS('http://www.w3.org/2000/svg','path');
      path.setAttribute('d',d);
      const length=path.getTotalLength(),count=Math.ceil(length/(tiny||preview?1.08:.62));
      const points=Array.from({length:count},(_,i)=>path.getPointAtLength(length*i/count));
      return points.map(({x,y},i)=>{
        const prev=points[(i+count-1)%count],next=points[(i+1)%count],phase=i/count*TAU;
        const normal=Math.atan2(next.y-prev.y,next.x-prev.x)-Math.PI/2;
        const tilt=.28*sin(6*phase)+.09*cos(24*phase)+.35*(rand()-.5);
        const cut=r.notches.reduce((a,[u,v])=>min(a,.21+.79*min(1,hypot(u-x,v-y)/11)),1);
        const tuft=(.70+.24*rand()+.10*cos(33*phase)+.07*sin(51*phase))*(tiny?1.12+.45*cos(24*phase):1);
        const reach=r.pile*tuft*cut*(k?.55:1)*min(1,min(x,y,124-x,124-y)/10);
        const hairs=[];
        for(let j=0;j<(tiny?4:preview?5:10);j++){
          const offset=(rand()-.5)*1.48,a=normal+tilt+.54*cos(normal)+.29*(rand()-.5)-offset*.16;
          const q=cos(a),s=sin(a),width=tiny?.40+.28*rand():preview?.27+.28*rand():.14+.27*rand();
          const len=reach*(.35+.76*rand()),inset=.15+rand()*1.95;
          hairs.push([-q*inset-s*offset,-s*inset+q*offset,q*len-s*offset,s*len+q*offset,
            s*width,q*width,.48*tilt+.26*cos(a),rand()<.14]);
        }
        return {x,y,hairs,along:i/count};
      });
    });
  }
  const materials=new Map();
  function geometry(r,p,tiny,preview){
    if(!materials.has(r.id))materials.set(r.id,{paint:velvet(r),wash:r.wash&&washPattern(r)});
    const m=materials.get(r.id);
    const paths=m[tiny?'mini':preview?'preview':'large']??=contours(r,tiny,preview);
    const core=new Path2D(),rim=new Path2D(),lit=new Path2D();
    for(const loop of paths){
      let start=true;
      for(const pt of loop){
        const [x,y]=p.warp(pt.x,pt.y,pt.along);
        if(start){core.moveTo(x,y);start=false}else core.lineTo(x,y);
        const hairs=pt.hairs;
        for(let j=0;j<hairs.length;j++){
          const v=hairs[j];
          strand(rim,x+v[0],y+v[1],x+v[2],y+v[3],v[4],v[5],v[6]);
          if(!tiny&&v[7])strand(lit,x+v[0],y+v[1],x+v[2],y+v[3],v[4],v[5],v[6]);
        }
      }
      core.closePath();
    }
    return {core,rim,lit,paint:m.paint,wash:m.wash};
  }

  function pose(r,key,ms,sleepAmount){
    const st=states[key],kind=r.kind,u=st.once?clamp(ms/st.ms):(ms%st.ms)/st.ms;
    // Lead with the livelier characters and let the sleepy ones catch up.
    // Both endpoints and the state duration are unchanged.
    const t=key==='running'||u===1?u:u+.29*(r.startle-.94)*wave(u);
    const f=(...a)=>pulse(t,...a),breath=wave(t);
    const p={t,dx:0,dy:0,sx:1,sy:1,rot:0,lid:0,look:0,up:0,squeeze:0,wide:0,focus:0,marks:0,
      sleep:0,flush:0,glow:0,flex:0,tilt:0,ripple:0,phase:0,twist:0};
    if(key==='thinking'){
      const a=f(.01,.18,.32,.50),b=f(.38,.56,.77,.95),gaze=f(0,.115,.8,.96);
      p.rot=r.lean*(-.122*a+.112*b);
      p.look=4.4*r.side*gaze-2.1*a;p.up=-5.5*gaze+1.6*a;
      p.lid=f(.278,.306,.33,.37)+f(.788,.816,.83,.867);
      p.sy+=.057*a-.038*b;p.sx-=.025*a-.023*b;
      p.marks=gaze;p.tilt=(b-a)*.58;p.flex=.28*gaze;p.ripple=.48*gaze;p.phase=TAU*t;
    }else if(key==='failure'){
      const jolt=f(.012,.09,.122,.205),flop=f(.125,.23,.45,.78),bounce=f(.55,.72,.75,.866);
      const shiver=sin(TAU*(t-.18)*(7+r.startle))*f(.16,.232,.38,.552);
      p.dx=4.2*shiver*r.startle;p.dy=-4.8*jolt*r.startle;
      p.rot=r.startle*(-.083*jolt+.068*shiver+.071*bounce);
      p.sx+=(['rainbow','bean','worm','watermelon'].includes(kind)?.031:.081)*flop-.054*jolt;p.sy+=.075*jolt-.244*flop+.046*bounce;
      p.flush=f(.066,.21,.45,.9);p.marks=f(.08,.18,.61,.8);
      p.lid=f(.128,.2,.57,.8);p.up=-3.7*jolt+3.6*flop;
      p.squeeze=f(.126,.21,.57,.79);p.wide=jolt;p.focus=-.09*flop;
      p.flex=-.86*flop+.25*bounce;p.tilt=.42*shiver;p.ripple=.57*flop;p.phase=TAU*5*t;
      p.twist=-.61*flop;
    }else if(key==='waiting'){
      const tick=wave(4*t)**6,a=f(.04,.105,.36,.43),b=f(.51,.61,.78,.88);
      p.look=5.6*a-5.5*b;p.up=-1.8*a+1.3*b;p.lid=f(.389,.424,.43,.465)+f(.78,.81,.822,.86);
      p.rot=r.lean*(.058*a-.066*b);p.dx=1.9*(a-b);
      p.sy-=.045*tick+.015*breath;p.sx+=.019*tick;p.marks=f(0,.09,.88,1);
      p.tilt=.48*(a-b);p.flex=-.21*tick;p.ripple=.31*tick;p.phase=TAU*4*t;p.twist=.19*tick;
    }else if(key==='sleeping'||key==='waking'){
      const wake=key==='waking',rest=wake?1-ramp(t,.11,.48):sleepAmount;
      const slow=wake?0:breath*rest,wind=wake?f(.085,.205,.23,.342):0;
      const jump=wake?f(.24,.46,.48,.663):0;
      const land=wake?f(.579,.662,.69,.813)-.36*f(.705,.803,.844,.969):0;
      p.sleep=rest;p.sy+=r.depth*(-.211*rest+.084*slow)-.106*wind+.042*jump-.118*land;
      p.sx+=.049*rest-.039*slow+.046*wind-.056*jump+.046*land;
      p.dy=-(kind==='worm'?18:13.3)*jump;p.rot=r.lean*(-.054*rest+.032*slow+.082*jump);
      p.up=4.7*rest-2.4*slow-3.5*jump+1.7*land;p.look=-1.5*rest;
      p.lid=wake?(1-ramp(t,.13,.26))+.93*f(.26,.311,.324,.383)+.9*f(.59,.652,.68,.757):rest;
      p.wide=jump;p.glow=jump;
      p.marks=wake?f(.305,.45,.55,.73):f(0,.15,.82,1);
      p.flex=-.65*rest+.33*slow+.87*jump-.43*wind-.47*land;
      p.tilt=.22*(slow-rest)+.23*jump;p.ripple=jump*.59;p.phase=TAU*t;p.twist=.62*jump-.35*rest;
    }else if(kind==='worm'){
      // Follow at one stride per cycle, keeping the head and tail in the notch.
      // Front feet advance first, then plant while the back feet catch up.
      const u=(t*r.cycles)%1,front=ramp(u,.025,.41),rear=ramp(u,.48,.925);
      const lift=pulse(u,.02,.15,.21,.41);
      p.crawl=crawl(20*(front-u),20*(rear-u),1-front+rear,lift);
      p.look=3.8*lift+1.3*(front-rear);p.up=-1.4*lift;
      p.lid=pulse(u,.645,.696,.718,.775);p.tilt=1.45-.62*lift;
    }else if(kind==='rainbow'){
      const u=(2*t)%1,dir=t<.5?-1:1;
      const lean=pulse(u,0,.15,.83,1);
      const hop=(a,b)=>{const h=clamp((u-a)/(b-a));return 4*h*(1-h)};
      const first=hop(.135,.427),second=hop(.54,.827),air=first+second;
      const press=pulse(u,.018,.09,.102,.15)+pulse(u,.4,.467,.485,.551)+pulse(u,.80,.867,.885,.987);
      p.tilt=dir*lean;p.rot=dir*(.205*lean+.055*first+.04*second);
      p.dx=dir*(5*lean+3*air);p.dy=-1.5*lean-12*first-9*second;
      p.sy=1-.13*press+.014*air;p.sx=1+.055*press-.035*air;
      p.flex=.48*air-.55*press;p.look=dir*2.8*lean;p.up=-1.9*air+press;
      p.lid=pulse(u,.417,.46,.47,.516)+pulse(u,.825,.862,.875,.928);
      p.flow=breath;
    }else{
      const u=(t*r.cycles)%1,q=TAU*u, swing=sin(q),beat=wave(u);
      const bump=(...a)=>pulse(u,...a);
      const load=bump(.004,.115,.129,.229),air=bump(.135,.354,.411,.625);
      const land=bump(.52,.65,.685,.816),spring=bump(.69,.815,.84,.976);
      const squash=load+land-.37*spring, dir=cos(TAU*Math.floor(t*r.cycles)/r.cycles);
      p.sy+=.066*air-.135*squash;p.sx+=.071*squash-.046*air;
      p.dy=-12*air;p.rot=.067*swing;p.lid=bump(.057,.106,.12,.168)+bump(.57,.64,.67,.745);
      p.up=-2.6*air+1.9*squash;p.wide=.47*air;p.glow=.78*air;
      p.flex=air-.72*squash;p.phase=q;p.tilt=swing;
      switch(kind){
        case 'bear':
          p.dx=7.5*dir*air;p.rot=dir*(.088*air-.083*squash);p.dy=-8.3*air;
          p.sy-=.05*air;
          p.tilt=.68*sin(q*2)*beat+.29*dir*air;p.look=3.7*dir*air;
          p.lid=max(p.lid,bump(.25,.345,.435,.535));
          break;
        case 'ring':
          p.rot=.72*swing;p.dx=8*swing;p.dy=-9*beat;
          p.sy=1-.103*wave(2*u);p.sx=1+.042*wave(2*u);
          p.hole=sin(q)*.84;p.flex=beat;p.lid=bump(.45,.5,.51,.55);
          break;
        case 'pyramid':
          p.dy=-3*air;p.rot=.041*swing;p.tilt=sin(q)*1.21;
          p.sy=1-.127*wave(2*u)+.089*beat;p.sx=1-.053*beat+.056*wave(2*u);
          p.look=5*swing;p.up=-3.4*beat;p.glow=beat;
          break;
        case 'cylinder':
          p.rot=.175*air-.064*land;p.dy=-10.2*bump(.12,.30,.457,.568);
          p.sy=1+.052*air-.187*land-.059*load;p.sx=1+.071*land-.03*air;
          p.tilt=.24*swing;p.focus=.19*air;p.lid=land;p.glow=land;
          break;
        case 'watermelon':
          p.rot=.42*swing;p.dx=-7*swing;p.dy=-10*beat;
          p.sy=1+.06*beat-.077*wave(2*u);p.sx=1-.024*beat;
          p.look=4*swing;p.flex=beat;
          break;
        case 'bean':
          p.tilt=sin(q)*1.02;p.rot=.17*swing;p.dx=4*swing;p.dy=-11*air;
          p.look=5.1*swing;p.up=-3.6*air;p.flex=beat-.41*squash;
          break;
        case 'peach':
          p.tilt=sin(q*2-.45)*beat;p.flex=sin(q*2)*beat;p.rot=.12*swing;
          p.dy=-14*air-6*spring;p.sy-=.078*land;p.lid=bump(.05,.1,.12,.2)+bump(.535,.62,.735,.82);
          break;
        case 'block':
          p.flex=air-1.14*load-.56*land;p.dy=-6*bump(.25,.433,.47,.64);
          p.tilt=.43*swing;p.rot=0;p.look=4.5*swing;p.sy=1-.083*squash;
          break;
        case 'heart': {
          const beat1=bump(.02,.164,.209,.367),beat2=bump(.35,.472,.52,.74);
          const thump=beat1+.7*beat2;
          p.sx=1+.087*thump;p.sy=1+.084*thump-.07*bump(.24,.34,.365,.455);
          p.dy=-7*thump;p.rot=.065*swing;p.flex=thump;p.tilt=.26*swing;
          p.glow=thump;p.lid=.98*beat1+.78*beat2;
          break;
        }
        case 'licorice':
          p.twist=1.2*bump(.016,.282,.36,.57)-.68*bump(.4,.59,.68,.955);
          p.rot=-.49*p.twist;p.dx=3.1*swing;p.dy=-9*beat;p.sy=1-.09*squash;p.sx-=.034*beat;
          p.flex=.61*beat-.33*squash;p.look=2.8*swing;
          break;
      }
    }
    // Move the actor fractionally into the free space opposite its cue.
    p.dx-=r.side*p.marks*(key==='thinking'?4.5:3.2);
    p.dy+=p.marks*(key==='waking'?3:1.1);
    if(key==='waking'){
      p.dy+=({block:8,pyramid:4,bear:7,licorice:3,cylinder:2,heart:2}[kind]||0)*p.glow;
      p.dx-=({heart:4,bear:6,bean:3,cylinder:2}[kind]||0)*p.marks;
    }
    if(key==='waiting' && (kind==='cylinder'||kind==='bear'))p.dx-=4*p.marks;
    p.reach=kind==='ring'?.43:kind==='licorice'?.45:kind==='worm'?.56:1;
    p.look*=p.reach;p.up*=p.reach;
    p.warp=deformation(kind,p);
    return p;
  }

  // Only draw the outside arcs of the three touching segments. Their centres
  // follow the feet, so the back can rise without pulling the feet off the floor.
  function crawl(head,tail,arch,lift){
    const R=22.4,pi=Math.PI;
    const rear=[36+tail,76],back=[62+(head+tail)/2,74-19*arch],front=[88+head,74-7*lift];
    function joint([x,y],[X,Y]){
      const a=Math.atan2(Y-y,X-x),b=Math.acos(clamp(hypot(X-x,Y-y)/(2*R)));
      return [a-b,a+b];
    }
    const [a,b]=joint(rear,back),[c,d]=joint(back,front);
    // Traverse clockwise, starting at the back of the tail.
    const arcs=[[rear,pi,TAU+a],[back,pi+b,TAU+c],[front,pi+d,3*pi+c],
                [back,d,pi+a],[rear,b,pi]];
    const total=arcs.reduce((sum,[,start,end])=>sum+end-start,0);
    function at(u){
      let t=((u+1)%1)*total;
      for(const [[x,y],start,end] of arcs){
        if(t<=end-start)return [x+R*cos(start+t),y+R*sin(start+t)];
        t-=end-start;
      }
      return [rear[0]-R,rear[1]];
    }
    return (x,y,u)=>{
      if(u===undefined)return front;
      // Ease each join over a few design units to round the little valleys.
      const [X,Y]=at(u),[l,m]=at(u-.014),[r,s]=at(u+.014);
      return [(l+2*X+r)/4,(m+2*Y+s)/4];
    };
  }

  // Each motion deforms the continuous contour and its fur roots together.
  // Coordinates are local to the signed-off shape. Move the face by the same field.
  function deformation(k,p){
    const {flex:f,tilt:s,ripple:v,phase:q}=p;
    switch(k){
      case 'bear':return (x,y)=>{
        const ear=clamp((46-y)/22),side=clamp((abs(x-62)-9)/19);
        return [x+ear*(3*s+(x-62)*.064*f),y-ear*side*(4*f+(x<62?-5:5)*s)];
      };
      case 'ring':return (x,y)=>{
        const hole=1-ease((hypot(x-52,y-52)-20)/13);
        return [x+hole*(3.2*s+(x-52)*.08*f),y+hole*((y-52)*.135*f-3*(p.hole||0))];
      };
      case 'worm':return p.crawl||((x,y)=>{
        const d=9.7*v*sin(q*1.42-.046*(x-.41*(y-62)));
        return [x-.41*d,y-d+.068*s*(x-62)-f*4.5];
      });
      case 'pyramid':return (x,y)=>{
        const top=clamp((106-y)/85);
        return [x+top*top*12*s,y-4.2*f*top];
      };
      case 'cylinder':return (x,y)=>[x+s*(65-y)*.17,y-(x-62)*.032*f];
      case 'watermelon':return (x,y)=>[x-f*(x-62)*.042,y-((x-62)/52)**2*8*f+.105*s*(x-62)];
      case 'rainbow':return (x,y)=>{
        const crown=ease((97-y)/75);
        return [x+3*s*crown,y-4*f*crown];
      };
      case 'bean':return (x,y)=>{
        const x0=(x-62)/54;
        return [x-4*f*x0,y-8.8*s*x0-8.6*f*x0*x0];
      };
      case 'peach':return (x,y)=>{
        const lobe=clamp((93-y)/48)*sin((x-62)*.044);
        return [x+2*f*lobe,y-8*s*lobe-4*f*abs(lobe)];
      };
      case 'block':return (x,y)=>{
        const stem=clamp((56-y)/36);
        return [x+6*s*stem,y-10.6*f*stem];
      };
      case 'heart':return (x,y)=>{
        const side=sin((x-62)*.048)*clamp((74-y)/38);
        return [x+1.65*side*f,y-abs(side)*4*f+side*6*s];
      };
      case 'licorice':return (x,y)=>{
        const tail=clamp((x-82)/23)*clamp((y-48)/26);
        return [x+2*tail*p.twist,y+5.7*tail*p.twist+.048*s*(x-62)];
      };
    }
  }


  function stroke(c,color,w,draw){
    c.beginPath();c.strokeStyle=color;c.lineWidth=w;c.lineCap='round';c.lineJoin='round';
    draw();c.stroke();
  }
  function spot(c,color,x,y,r){
    if(r<=0)return;
    c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,TAU);c.fill();
  }
  function face(c,r,p,key,tiny,gaze){
    const [x,y,angle]=r.face,[X,Y]=p.warp(x,y),m=r.mood, color=r.dark?ink:cream;
    const fit=(['play','squint','calm'].includes(m)?.89:1)*(tiny?1.12:1);
    const activity=key==='running' ? min(1,wave(p.t*r.cycles)*4) :
      key==='sleeping' ? p.sleep : max(p.marks,p.sleep,p.glow);
    const laugh=m==='laugh',doze=m==='sleepy',serene=m==='calm';
    c.save();nova.placeEyes(c,X,Y,gaze,p.reach,p);
    c.rotate((angle+p.tilt*(serene?6:2))*rad);c.scale(fit,fit);
    for(const sign of [-1,1]){
      c.save();
      const right=sign>0,side=m==='curious'?(right?1.12:.82):1;
      const wink=m==='wink'&&right;
      const closed=laugh||doze||serene||wink;
      let home=0;
      if(key==='running')home=(laugh||wink) ? .94 : doze ? .27 : 0;
      if((key==='thinking'||key==='waiting') && (laugh||wink))home=.72;
      const lid=mix(closed?1:0,p.lid,activity*(1-home));
      const slant=({bold:4,focus:-10,gentle:8}[m]||0)*rad;
      c.translate(sign*8.25,0);c.rotate(sign*(slant+p.focus));
      c.scale(side,side);
      const squint=m==='squint'&&!right?1-max(p.sleep,p.lid,activity*.18):0;
      const resting=doze?.39:(laugh||wink)?-1.25:1;
      let bend=resting;
      if(key==='running')bend=mix(resting,(m==='focus'||m==='steady') ? .5 : -1.36,activity);
      if(key==='sleeping')bend=mix(resting,1,p.sleep)+.16*wave(p.t);
      if(key==='waking')bend=mix(resting,1,p.sleep);
      nova.drawEye(c,color,tiny,sign,r.eye,lid,bend,max(squint,p.squeeze),p.wide);
      c.restore();
    }
    c.restore();
  }
  function cue(c,r,p,key,colors){
    const {marks:m,t}=p;
    if(m<=0)return;
    const left=r.side<0, x=left?19:125;
    const wash=(xa,ya,xb,yb)=>{
      const g=c.createLinearGradient(xa,ya,xb,yb);
      colors.forEach((color,i)=>g.addColorStop(i/2,color));return g;
    };
    c.save();c.globalAlpha=m;
    c.translate(x,18);
    if(key==='waking'&&['bear','heart','bean','cylinder'].includes(r.kind)){
      c.translate(3,-1.7);c.scale(.88,.88);
    }
    if(key==='waiting'&&['bear','cylinder','heart','bean'].includes(r.kind)){
      c.translate(2,-1);c.scale(.93,.93);
    }
    if(key==='thinking'){
      for(let i=0;i<3;i++){
        const u=pulse(t,.085+i*.14,.19+i*.14,.73+i*.026,.825+i*.04);
        spot(c,colors[i],(i-1)*11.45,1.9*(i-1)**2-4*u,(4.25+.55*i)*u);
      }
    }else if(key==='failure'){
      c.translate(0,3-2*m);c.rotate(.17*sin(t*TAU*4));
      const scale=m*(.93+.2*pulse(t,.125,.193,.212,.29));c.scale(scale,scale);
      stroke(c,wash(-8,-9,7,9),7,()=>{c.moveTo(-6,-6);c.lineTo(6,6);c.moveTo(-6,6);c.lineTo(6,-6)});
    }else if(key==='waiting'){
      const n=t*4;
      c.translate(0,1+2*wave(2*t));c.scale(.74+.26*m,.74+.26*m);
      c.rotate((Math.floor(n)+ramp(n%1,.32,.72))*TAU/4-.72);
      stroke(c,wash(0,10,-7,-8),6.3,()=>c.arc(0,0,9.5,1.12,TAU-1.19));
      spot(c,colors[0],9.5,0,3.9+wave(n)**6);
    }else if(key==='sleeping'){
      for(let i=0;i<2;i++){
        const u=(t*1.5+.5*i)%1,scale=(.65+.55*u)*sin(Math.PI*u)**.64;
        c.save();c.translate(r.side*(-6+9*u),23-29*u);
        c.rotate(.14-.35*u);c.scale(scale,scale);
        stroke(c,wash(-5,-7,3,6),4.7,()=>{
          c.moveTo(-5,-6);c.bezierCurveTo(5,-7,9,-6,3,-1.7);
          c.lineTo(-3,1.7);c.bezierCurveTo(-9,6,-5,7,5,6);
        });c.restore();
      }
    }else if(key==='waking'){
      c.translate(-9*r.side,7);c.scale(r.side*.93,.93);c.rotate(.19*(t-.48));
      for(let i=0;i<3;i++){
        const k=pulse(t,.29+i*.032,.43+i*.032,.54+i*.018,.68+i*.025);
        if(!k)continue;
        const a=i*.95-1.42,dx=cos(a),dy=sin(a),base=9+2*k,tip=base+(i===1?11:6)*k;
        stroke(c,colors[i],7.5*Math.sqrt(k),()=>{c.moveTo(dx*base,dy*base);c.lineTo(dx*tip,dy*tip)});
      }
    }
    c.restore();
  }

  function curl(c,p,tiny){
    // Keep the tail attached to the right edge as the inner coil tightens.
    const k=p.twist,[x,y]=p.warp(100,75);
    stroke(c,tiny?'#dcbfffd9':'#dcbfff9e',tiny?6.7:5.2,()=>{
      c.moveTo(x,y);c.bezierCurveTo(83,98,50,98,35,80);
      c.bezierCurveTo(18+5*k,61,32,32+4*k,56,32+3*k);
      c.bezierCurveTo(76-3*k,32+3*k,86-4*k,48,76-3*k,57-2*k);
      c.quadraticCurveTo(69-5*k,63-3*k,59-4*k,58-5*k);
    });
  }
  // One low-frequency wash for every display size, under the fixed fibres.
  function washPattern(r){
    const cv=document.createElement('canvas'),n=124;
    cv.width=cv.height=n;
    const c=cv.getContext('2d'),pixels=c.createImageData(n,n),paint=window.FurfurWash(n,r.colors);
    let last,pattern;
    return phase=>{
      if(phase!==last){
        paint(phase,pixels.data);
        c.putImageData(pixels,0,0);
        pattern=c.createPattern(cv,'no-repeat');
        last=phase;
      }
      return pattern;
    };
  }
  function coat(c,r,p,tiny,preview){
    const g=geometry(r,p,tiny,preview);
    c.fillStyle=g.wash?g.wash(p.flow||0):g.paint;
    c.fill(g.rim);c.fill(g.core,'evenodd');
    c.save();
    // One colour pass over the union, including the fur. Never tint lobes separately.
    c.globalCompositeOperation='source-atop';
    if(!g.wash&&!tiny){c.fillStyle=r.fur[0];c.globalAlpha=.19;c.fill(g.lit)}
    if(p.flush||p.sleep||p.glow){
      const stops=tints(r,p);
      const grad=c.createLinearGradient(26,22,94,104);
      stops.forEach((s,i)=>grad.addColorStop(i/2,s));
      c.globalAlpha=weight(p);c.fillStyle=grad;c.fillRect(-18,-18,160,160);
    }
    if(g.wash){
      c.globalAlpha=1;c.fillStyle=g.paint;c.fillRect(-18,-18,160,160);
      if(!tiny){c.fillStyle=r.fur[0];c.globalAlpha=.19;c.fill(g.lit)}
    }
    c.restore();
    if(r.curl)curl(c,p,tiny);
  }
  function weight(p){return .49*p.flush+.36*p.sleep+.17*p.glow}
  function tints(r,p){
    if(r.wash&&p.flush)return [r.colors[0],r.colors[0],r.colors[1]];
    if(p.flush && ['ring','bean','worm'].includes(r.kind))return ['#fff079','#ffb239','#ff7543'];
    if(p.flush && ['bear','heart','watermelon','peach'].includes(r.kind))return ['#ff9d85','#f12d69','#ab1d91'];
    if(p.flush)return ['#ffd596','#ff7594','#e84992'];
    if(p.sleep)return ['#9286c8','#64559c','#47387c'];
    return [cream,r.colors[0],r.colors[1]];
  }
  function palette(r,p){
    const target=tints(r,p);
    return r.colors.map((v,i)=>blend(v,target[i],weight(p)));
  }
  function render(c,id,key,ms,opts={}){
    const r=characters.get(id);
    if(!r||!Object.hasOwn(states,key))throw Error('Unknown Furfur character or state');
    if(r.kind==='bubbles')return nova.render(c,key,ms,opts);
    const {size=c.canvas.width,pad=0,layer='all',small=size<=44,sleepAmount=1}=opts;
    const p=pose(r,key,ms,sleepAmount);
    c.save();c.setTransform(1,0,0,1,0,0);
    c.clearRect(0,0,c.canvas.width,c.canvas.height);
    c.translate(pad,pad);c.scale(size/144,size/144);
    if(layer!=='cues'){
      c.save();c.translate(72+p.dx,72+p.dy+(1-p.sy)*(r.bounds[3]-62));
      c.rotate(p.rot);c.scale(p.sx,p.sy);c.translate(-62,-62);
      if(layer!=='face')coat(c,r,p,small,opts.preview);
      if(layer!=='body')face(c,r,p,key,small,opts.gaze);
      c.restore();
    }
    if(layer==='all'||layer==='cues')cue(c,r,p,key,palette(r,p));
    c.restore();
  }
  return {cast,states,render};
})();
