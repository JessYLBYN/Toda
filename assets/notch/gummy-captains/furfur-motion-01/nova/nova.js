// Nova • 12-bubbles. No assets or frame sequences are loaded by this renderer.
window.FurfurNova = (() => {
  'use strict';
  const TAU = 2*Math.PI, S = 144, ink = '#271d42';
  // The fill and the little accents always share the same three stops.
  const base=['#79fadc','#66c7fe','#bb68ff'];
  const blush=['#ffd481','#ff7b89','#ef4ca0'];
  const dusk='#6e5fbb';
  const states = {
    thinking:{label:'思考',ms:2800,poster:.61},
    failure: {label:'失败',ms:2100,poster:.36},
    waiting: {label:'等待',ms:3700,poster:.52},
    running: {label:'执行',ms:6900,poster:.154},
    sleeping:{label:'休眠',ms:3800,poster:.52},
    waking:  {label:'唤醒',ms:1800,poster:.52,once:true}
  };
  const mix=(a,b,t)=>a+(b-a)*t;
  function blend(a,b,k){
    if(!k)return a;
    return '#'+[1,3,5].map(i=>Math.round(mix(parseInt(a.slice(i,i+2),16),
      parseInt(b.slice(i,i+2),16),k)).toString(16).padStart(2,'0')).join('');
  }
  function palette(p) {
    return base.map((color,i)=>blend(blend(color,blush[i],p.flush),dusk,p.sleep*.38));
  }
  function ease(x){x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)}
  const ramp=(t,a,b)=>ease((t-a)/(b-a));
  const pulse=(t,a,b,c,d)=>ramp(t,a,b)*(1-ramp(t,c,d));
  const wave=t=>(1-Math.cos(TAU*t))/2;
  function random(seed){
    return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  }

  // Each pair of exterior cubics is from the signed-off 124-unit silhouette.
  // The new hidden arcs complete three intersecting volumes when still joined.
  const bubbles=[
    {x:63,y:44,start:[34,48],arcs:[
      [33,28,47,14,64,15],[83,15,94,29,92,49],
      [90,64,78,74,62,74],[47,74,35,62,34,48]]},
    {x:39,y:77,start:[62,99],arcs:[
      [46,112,23,107,14,94],[2,76,10,54,34,48],
      [51,44,66,56,69,70],[72,82,69,93,62,99]]},
    {x:85,y:77,start:[92,49],arcs:[
      [114,52,122,78,109,95],[99,109,78,112,62,99],
      [52,88,51,72,59,60],[67,48,81,46,92,49]]}
  ];

  function surface(){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=124*5;
    const c=canvas.getContext('2d');
    c.scale(5,5);
    return c;
  }
  function circle(c,x,y,r,color){
    c.beginPath(); c.arc(x,y,r,0,TAU); c.fillStyle=color; c.fill();
  }
  function radial(c,x,y,r,inner,outer){
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,inner);g.addColorStop(1,outer);return g;
  }
  function paint(c,[top,mid,end]){
    c.save();
    c.translate(8.5,14.95);c.scale(106.8,92.4);
    const field=c.createLinearGradient(.19,.25,.81,.75);
    field.addColorStop(0,mid);field.addColorStop(.28,mid);field.addColorStop(1,end);
    const bloom=radial(c,.19,.25,.76,top,top+'00');
    bloom.addColorStop(.27,top+'cf');
    for(const g of [field,bloom,radial(c,.81,.25,.62,mid+'cc',mid+'00')]){
      c.fillStyle=g;c.fillRect(-.2,-.2,1.4,1.4);
    }
    c.restore();
  }
  // Curved tapered fibers, seeded once in material coordinates. No per-frame noise.
  function hair(path,x,y,a,len,w,bend) {
    const u=Math.cos(a),v=Math.sin(a),hx=x+u*len*.55,hy=y+v*len*.55;
    path.moveTo(x+w*v*.5,y-w*u*.5);
    path.quadraticCurveTo(hx-(bend-w*.42)*v,hy+(bend-w*.42)*u,x+len*u-bend*1.4*v,y+len*v+bend*1.4*u);
    path.quadraticCurveTo(hx-(bend+w*.42)*v,hy+(bend+w*.42)*u,x-w*v*.5,y+w*u*.5);
    path.closePath();
  }
  function glint(x,y){
    const beam=(u,v,r,h,a)=>Math.exp(-(((x-u)*Math.cos(a)+(y-v)*Math.sin(a))**2/r**2+((y-v)*Math.cos(a)-(x-u)*Math.sin(a))**2/h**2));
    return beam(52,24,21,9,-.5)+.51*beam(80,30,14,7,.87)+.91*beam(23,62,20,9,-.79)+.63*beam(102,63,17,8,.82)+.28*beam(85,102,15,7,-.12);
  }
  function velvet(colors){
    const c=surface(),rnd=random(81175);
    paint(c,colors);
    for(let i=0;i<17000;i++){
      const x=6+112*rnd(),y=9+104*rnd();
      const a=Math.atan2(y-43,(x-61)*1.4)+.35*Math.cos(.11*x-.08*y)+.25*Math.sin(.14*y+.09*x)+.30*(rnd()-.5);
      if(Math.hypot(x-62,y-63)<30&&rnd()<.56) continue;
      const strand=new Path2D();
      hair(strand,x,y,a,5.75*(.28+.56*rnd()),.11+.24*rnd(),(rnd()-.5)*.32);
      const bright=rnd()<.57;
      c.fillStyle=bright?'#ecfaff':'#313380';
      c.globalAlpha=bright ? .065+.37*glint(x,y)*(.43+.57*rnd()):.05;
      c.fill(strand);
    }
    return c.canvas;
  }
  function point(start,arc,t){
    const b=1-t;
    return start.map((x,i)=>b**3*x+3*t*b*b*arc[i]+3*t*t*b*arc[2+i]+t**3*arc[4+i]);
  }
  function groom(lobe,k,texture){
    const rim=surface(),skin=surface(),sheen=surface(),curve=new Path2D(),rnd=random(2228+k*427);
    let start=lobe.start;
    curve.moveTo(...start);
    for(const arc of lobe.arcs){
      curve.bezierCurveTo(...arc);
      const count=92;
      for(let j=0;j<count;j++){
        const t=j/count, [px,py]=point(start,arc,t);
        const [qx,qy]=point(start,arc,t+.002);
        const normal=Math.atan2(qy-py,qx-px)-Math.PI/2;
        const tuft=new Path2D(),lit=new Path2D();
        const p=(j/count+arc[4])*.5;
        const lean=.28*Math.cos(5*normal)+.22*Math.sin(11*normal)+.34*(rnd()-.5);
        const length=5.75*(.75+.24*rnd()+.12*Math.cos(19*normal+p));
        for(let i=0;i<12;i++){
          const d=rnd()*1.35-.675,a=normal+lean+.40*Math.cos(normal)+.36*(rnd()-.5)-.16*d;
          const inset=.7+rnd()*1.7;
          const x=px-Math.cos(a)*inset-Math.sin(normal)*d;
          const y=py-Math.sin(a)*inset+Math.cos(normal)*d;
          const strand=new Path2D();
          hair(strand,x,y,a,length*(.32+.76*rnd())+inset,.13+.25*rnd(),.48*lean+.22*Math.cos(normal));
          tuft.addPath(strand);
          if(rnd()<.42)lit.addPath(strand);
        }
        rim.fillStyle='#fff';rim.fill(tuft);
        sheen.fillStyle='#ecfaff';sheen.globalAlpha=.07+.22*glint(px,py);sheen.fill(lit);
      }
      start=arc.slice(4);
    }
    curve.closePath();
    skin.clip(curve);
    skin.drawImage(texture,0,0,124,124);
    rim.globalCompositeOperation='source-in';
    rim.drawImage(texture,0,0,124,124);
    rim.globalCompositeOperation='source-atop';
    rim.drawImage(sheen.canvas,0,0,124,124);
    return {rim:rim.canvas,skin:skin.canvas,curve};
  }

  // Timings follow Nova's original six-state player. Waking samples both
  // endpoints; the five loops sample [0, duration) and wrap without a hold.
  function pose(key,ms,sleepAmount) {
    const state=states[key];
    const t=state.once?Math.min(1,ms/state.ms):(ms%state.ms)/state.ms;
    const beat=wave(t), hold=(...p)=>pulse(t,...p);
    const p={t,x:0,y:0,sx:1,sy:1,turn:0,look:0,up:0,lid:0,curve:0,tilt:0,
      squeeze:0,wide:0,split:0,babies:0,sleep:0,flush:0,shine:0,marks:0,
      balls:bubbles.map(({x,y})=>({x,y,w:1,h:1,spin:0}))};
    const [cap,left,right]=p.balls;
    if(key==='thinking'){
      const first=hold(.015,.19,.33,.5), next=hold(.38,.56,.76,.94);
      const peek=hold(0,.12,.79,.94);
      p.look=5.1*peek; p.up=-7*peek+1.4*first;
      p.turn=-.124*first+.124*next; p.x=-4*first+4*next;
      p.lid=hold(.284,.315,.326,.372)+hold(.81,.84,.85,.89);
      p.tilt=.22*first; p.sy=1+.046*first-.05*next;
      cap.x+=-4*first+5*next; cap.y-=3.8*peek;
      p.marks=peek;
    }
    if(key==='failure'){
      const jolt=hold(.015,.106,.13,.202), flop=hold(.122,.23,.45,.78);
      const recover=hold(.49,.65,.67,.84);
      const shiver=Math.sin(TAU*(t-.18)*8.6)*hold(.14,.23,.35,.56);
      p.flush=.91*hold(.066,.21,.45,.9);
      p.x=-3.6*jolt+4.9*shiver; p.y=-6*jolt;
      p.turn=-.083*jolt+.062*shiver+.07*recover;
      p.sx=1-.08*jolt+.098*flop; p.sy=1+.08*jolt-.235*flop+.04*recover;
      cap.y+=9*flop;cap.x+=3.1*shiver;left.x+=3*flop;right.x-=3*flop;
      p.up=-5*jolt+5*flop; p.lid=hold(.128,.2,.57,.8);
      p.squeeze=hold(.126,.21,.57,.79); p.wide=jolt;
      p.tilt=-.09*flop;
      p.marks=hold(.08,.18,.61,.8);
    }
    if(key==='waiting'){
      const tick=wave(4*t)**6, a=hold(.04,.105,.36,.43), b=hold(.51,.61,.78,.88);
      p.look=6*a-5*b;p.up=-3*a+1.3*b;
      p.lid=hold(.389,.424,.43,.465)+hold(.78,.81,.822,.86);
      p.turn=.05*a-.055*b; p.x=2*a-2*b;
      p.sy=1-.036*tick-.015*beat; p.sx=1+.017*tick;
      cap.y+=1.6*tick; right.y-=2.8*tick; p.marks=hold(0,.09,.88,1);
    }
    if(key==='running'){
      // Three staggered take-offs in 6.9 s. The lead pair of eyes boards
      // the upper ball before separation and comes home only after contact.
      const step=t*3, u=step%1, dir=[0,-1,1][Math.floor(step)];
      const bump=(...args)=>pulse(u,...args);
      const prep=bump(.01,.1,.108,.18), land=bump(.62,.694,.713,.795);
      const spring=bump(.71,.795,.806,.917), rebound=bump(.82,.9,.91,.986);
      const load=prep+.93*land+.24*rebound;
      const split=bump(.115,.31,.51,.692);
      const faceRide=bump(.074,.224,.595,.759);
      const airborne=bump(.185,.342,.485,.63);
      p.split=split;p.babies=bump(.244,.327,.504,.592);
      p.sy=1-.158*load+.064*spring; p.sx=1+.071*load-.03*spring;
      p.y=-3.5*spring; p.turn=.048*dir*load;
      cap.y+=-22.8*split+4*load+2.8*airborne*wave(3.1*u-.45);
      cap.x+=split*(5.3*dir+3.2*Math.sin(TAU*(u-.25)*2));
      cap.w=1-.24*split+.084*load;cap.h=1-.24*split-.10*load;
      cap.spin=split*(dir*.15-.13*Math.sin(TAU*u*2));
      for(const [i,ball] of [left,right].entries()){
        const sign=i?1:-1;
        const v=u-sign*(dir===1?-.031:.031);
        const spread=pulse(v,.144,.318,.51,.653);
        const hop=wave((u-.22)*2.7+(i?0:.5));
        ball.x+=sign*(12.1*spread-1.9*load);
        ball.y+=spread*(8.8-12.1*hop+dir*sign*1.5)+1.8*load;
        ball.w=1-.279*spread+.025*load;
        ball.h=1-.272*spread+.064*spread*(hop-.5)-.09*load;
        ball.spin=-sign*spread*(.22+.25*hop);
      }
      p.ride=faceRide; p.look=dir*2.2*airborne;
      p.lid=bump(.035,.09,.11,.157)+bump(.62,.685,.723,.777)+.95*bump(.346,.405,.48,.55);
      p.curve=-1.36;
      p.shine=airborne*.7;
    }
    if(key==='sleeping'||key==='waking'){
      const wake=key==='waking', rest=wake?1-ramp(t,.11,.48):sleepAmount;
      const breath=wake?0:beat;
      const wind=wake?hold(.085,.205,.23,.342):0;
      const jump=wake?hold(.24,.46,.48,.663):0;
      const settle=wake?hold(.579,.662,.69,.813)-.36*hold(.705,.803,.844,.969):0;
      p.sleep=rest; p.sy=1-.197*rest+.1*breath-.105*wind+.052*jump-.123*settle;
      p.sx=1+.052*rest-.044*breath+.043*wind-.058*jump+.052*settle;
      p.y=-13.3*jump; p.turn=-.058*rest+.028*breath+.084*jump;
      p.look=-1.6*rest;p.up=6.4*rest-2.4*breath-4*jump+1.4*settle;
      cap.y+=5.9*rest-3*breath+3.7*wind;
      left.y-=4.2*jump;right.y-=2.1*jump;
      p.lid=wake?(1-ramp(t,.13,.26))+.93*hold(.26,.311,.324,.383)+.89*hold(.59,.652,.68,.757):rest;
      p.curve=1+.16*breath-2*jump; p.wide=jump;
      p.shine=jump;
      p.marks=wake?hold(.305,.45,.55,.73):hold(0,.15,.82,1);
    }
    if(!state.once && key!=='sleeping'){
      p.sy+=.007*wave(2*t);p.sx-=.004*wave(2*t);
    }
    return p;
  }
  function local(b,k) {
    return new DOMMatrix().translate(b.x,b.y).rotate(b.spin*360/TAU)
      .scale(b.w,b.h).translate(-bubbles[k].x,-bubbles[k].y);
  }
  function stroke(c,color,w,fn){
    c.lineWidth=w;c.lineCap='round';c.lineJoin='round';c.strokeStyle=color;
    c.beginPath();fn();c.stroke();
  }
  function line(c,x,y,tx,ty,w,color){
    stroke(c,color,w,()=>{c.moveTo(x,y);c.lineTo(tx,ty)});
  }
  // All Furfur faces use exactly one rounded stroke per eye. The two curves
  // bend inward together when startled and arch upward during a leap.
  function drawEye(c,color,small,sign,height,lid,curve,squeeze,wide){
    const open=small?8.1:7.3;
    const w=mix(open,small?5.3:4.45,Math.max(lid,squeeze));
    const h=(height-open)*.5*(1-ramp(lid,0,.76))*(1+.36*wide);
    const dx=4.65*ramp(lid,.55,1),bend=curve*dx;
    c.save();c.scale(-sign,1);
    stroke(c,color,w,()=>{
      c.moveTo(mix(-dx,-4.1,squeeze),mix(-h-bend*.36,-4.8,squeeze));
      c.quadraticCurveTo(10.6*squeeze,bend*(1-squeeze),mix(dx,-4.1,squeeze),mix(h-bend*.36,4.8,squeeze));
    });
    c.restore();
  }
  // The gallery supplies a target in canvas pixels. Undo the current body
  // transform so even a rolling or separated face looks toward that point.
  function placeEyes(c,x,y,gaze,reach,p){
    let dx=p?.look??0,dy=p?.up??0;
    const weight=(gaze?.weight??0)*(1-(p?.sleep??0))*(1-(p?.squeeze??0));
    if(weight>0){
      const target=c.getTransform().inverse().transformPoint(gaze);
      const u=target.x-x,v=target.y-y;
      const gain=reach/Math.max(26,Math.hypot(u,v));
      dx=mix(dx,7.4*u*gain,weight);
      dy=mix(dy,5.5*v*gain,weight);
    }
    c.translate(x+dx,y+dy);
  }
  function eyes(c,p,small,gaze){
    const ride=p.ride||0, cap=p.balls[0];
    c.save();
    placeEyes(c,mix(62,cap.x,ride),mix(69,cap.y,ride),gaze,1-.35*ride,p);
    c.rotate(-Math.PI/30+ride*cap.spin);
    const scale=(small?1.12:1)*(1-.26*ride);
    c.scale(scale,scale);
    for(const sign of [-1,1]){
      c.save();c.translate(sign*8.25,0);c.rotate(sign*p.tilt);
      drawEye(c,ink,small,sign,18,p.lid,p.curve,p.squeeze,p.wide);
      c.restore();
    }
    c.restore();
    if(p.babies>0){
      // Two extra pairs of eyes appear only on the separated lower lobes.
      for(let k=1;k<3;k++){
        const b=p.balls[k];c.save();placeEyes(c,b.x,b.y,gaze,.52);c.rotate(b.spin);
        const size=.62+.38*p.babies;
        c.scale(size,size); c.globalAlpha=p.babies;
        for(const x of [-6,6]) stroke(c,ink,3.4,()=>{c.moveTo(x-2.95,0);c.quadraticCurveTo(x,-4.7,x+2.95,0)});
        c.restore();
      }
    }
  }

  function cues(c,key,p){
    const {t,marks:m}=p;
    if(!m)return;
    const colors=palette(p);
    const wash=(x,y,u,v)=>{
      const grad=c.createLinearGradient(x,y,u,v);
      colors.forEach((color,i)=>grad.addColorStop(i/2,color));
      return grad;
    };
    c.save();
    c.globalAlpha=m;
    if(key==='thinking'){
      for(let j=0;j<3;j++){
        const u=pulse(t,.085+j*.14,.19+j*.14,.73+j*.026,.825+j*.04);
        if(!u)continue;
        const x=112+j*11.5,y=18-3*j+2.6*j*j-2*u;
        circle(c,x,y,(4.3+.65*j)*u,colors[j]);
      }
    } else if(key==='failure'){
      c.translate(124,27-4*m);
      const s=m*(.93+.2*pulse(t,.125,.193,.212,.29));
      c.scale(s,s); c.rotate(.15*Math.sin(t*TAU*4));
      stroke(c,wash(-8,-9,7,9),7,()=>{
        c.moveTo(-6,-6);c.lineTo(6,6);c.moveTo(-6,6);c.lineTo(6,-6);
      });
    } else if(key==='waiting'){
      c.translate(122,22+2*wave(2*t));c.scale(.72+.28*m,.72+.28*m);
      // A single bead and a short open arc turn together with the four nods.
      const beat=4*t, step=ramp(beat%1,.32,.72);
      c.rotate((Math.floor(beat)+step)*TAU/4-.72);
      stroke(c,wash(0,10,-7,-8),6.4,()=>c.arc(0,0,9.6,1.12,TAU-1.19));
      circle(c,9.6,0,3.9+wave(beat)**6,colors[0]);
    } else if(key==='sleeping'){
      for(let i=0;i<2;i++){
        const u=(t*1.5+.5*i)%1, scale=(.66+.57*u)*Math.sin(Math.PI*u)**.64;
        c.save(); c.translate(115+11*u,45-33*u);
        c.rotate(.14-.35*u); c.scale(scale,scale);
        stroke(c,wash(-5,-7,3,6),4.8,()=>{
          c.moveTo(-5,-6);c.bezierCurveTo(5,-7,9,-6,3,-1.7);
          c.lineTo(-3,1.7);c.bezierCurveTo(-9,6,-5,7,5,6);
        });
        c.restore();
      }
    } else if(key==='waking'){
      c.translate(115,28);c.rotate(.19*(t-.48));
      for(let i=0;i<3;i++){
        const k=pulse(t,.29+i*.032,.43+i*.032,.54+i*.018,.68+i*.025);
        if(!k)continue;
        const a=i*.95-1.42, u=Math.cos(a),v=Math.sin(a);
        const r=9+2*k, tip=r+(i===1?11:6)*k;
        line(c,u*r,v*r,u*tip,v*tip,7.5*Math.sqrt(k),colors[i]);
      }
    }
    c.restore();
  }

  let textures, joined, flushed;
  // Overlapping parts define geometry, never the number of colour passes.
  // Paint the joined core through one nonzero clip. Only an intentional
  // release transfers the material to the individual moving bubbles.
  function body(c,p) {
    if(!textures){
      joined=velvet(base);
      textures=bubbles.map((lobe,k)=>groom(lobe,k,joined));
    }
    const transforms=p.balls.map(local), outline=new Path2D();
    const free=ramp(p.split,.58,.94);
    for(const [k,tf] of transforms.entries()){
      outline.addPath(textures[k].curve,tf);
      c.save();c.transform(tf.a,tf.b,tf.c,tf.d,tf.e,tf.f);
      c.drawImage(textures[k].rim,0,0,124,124);
      c.restore();
    }
    // The fringes make contact before the solid cores. Keep the same colour
    // across the gap while those hairs overlap, then let them travel freely.
    if(p.split>0 && free<1){
      c.save();c.globalCompositeOperation='source-atop';
      c.globalAlpha=ramp(p.split,0,.34)*(1-free);
      c.drawImage(joined,0,0,124,124);
      c.restore();
    }
    if(free>0){
      for(const k of [1,2,0]){
        const tf=transforms[k];
        c.save();c.transform(tf.a,tf.b,tf.c,tf.d,tf.e,tf.f);
        c.drawImage(textures[k].skin,0,0,124,124);
        c.restore();
      }
    }
    if(free<1){
      c.save();c.clip(outline,'nonzero');c.globalAlpha=1-free;
      c.drawImage(joined,0,0,124,124);
      c.restore();
    }
  }
  function render(c,key,ms,{size=c.canvas.width,pad=0,layer='all',small=size<=44,sleepAmount=1,gaze}={}){
    const p=pose(key,ms,sleepAmount);
    c.save();
    c.setTransform(1,0,0,1,0,0);
    c.clearRect(0,0,c.canvas.width,c.canvas.height);
    c.translate(pad,pad);c.scale(size/S,size/S);
    if(layer!=='cues'){
      c.save();
      c.translate(72+p.x,119+p.y);
      c.rotate(p.turn);c.scale(p.sx,p.sy);c.translate(-62,-108);
      if(layer!=='face'){
        c.imageSmoothingEnabled=true;
        c.imageSmoothingQuality=size<=66?'high':'medium';
        body(c,p);
        c.save(); c.globalCompositeOperation='source-atop';
        if(p.flush){
          flushed??=velvet(blush);
          c.globalAlpha=p.flush;
          c.drawImage(flushed,0,0,124,124);
        }
        if(p.sleep){
          c.fillStyle=dusk;c.globalAlpha=.38*p.sleep;c.fillRect(-10,-16,150,155);
        }
        if(p.split){
          for(const [k,color] of ['#6ddaff','#54ffc7','#d179ff'].entries()){
            const b=p.balls[k];c.globalAlpha=.59*p.split;
            c.fillStyle=radial(c,b.x,b.y,38,color,color+'00');c.fillRect(b.x-38,b.y-38,76,76);
          }
        }
        if(p.shine){
          c.globalAlpha=.4*p.shine;
          c.fillStyle=radial(c,44,24,80,base[0],base[0]+'00');c.fillRect(-10,-16,150,155);
        }
        c.restore();
      }
      if(layer!=='body')eyes(c,p,small,gaze);
      c.restore();
    }
    if(layer==='all'||layer==='cues')cues(c,key,p);
    c.restore();
  }
  return {states,render,drawEye,placeEyes};
})();

