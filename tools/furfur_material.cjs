// Deterministic short pile and glints for the Toda 124 × 124 geometric silhouettes.
const longPile = 5.75;
const tau=2*Math.PI;
const n=x=>+x.toFixed(2);
function randomSource(seed){
 return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
}

// Each closed contour is sampled by arc length. In the ring the normal
// of the second contour points into the hole, never across the bright body.
function perimeter(d,inner=false) {
 const commands=d.match(/[A-Za-z][^A-Za-z]*/g);
 const line=[];
 let total=0,area=0;
 const add=(x,y)=>{
  if(line.length){
   const prev=line.at(-1);
   total+=Math.hypot(x-prev.x,y-prev.y);
   area+=prev.x*y-prev.y*x;
  }
  line.push({x,y,s:total});
 };
 for(const segment of commands) {
  const [a,b,c,e,f,g]=segment.slice(1).trim().split(/\s+/).map(Number);
  if(segment[0]==='M'&&!line.length){add(a,b);continue}
  const {x,y}=line.at(-1);
  if(segment[0]==='Z'){
   if(x!==line[0].x||y!==line[0].y)add(line[0].x,line[0].y);
   break;
  }
  if(segment[0]==='L'){add(a,b);continue}
  if(segment[0]==='H'){add(a,y);continue}
  if(segment[0]==='V'){add(x,a);continue}
  if(!'QC'.includes(segment[0]))throw Error('Unsupported contour command '+segment);
  for(let k=1;k<=80;k++){
   const t=k/80, u=1-t;
   if(segment[0]==='Q')add(u*u*x+2*u*t*a+t*t*c,u*u*y+2*u*t*b+t*t*e);
   else add(u**3*x+3*u*u*t*a+3*u*t*t*c+t**3*f,u**3*y+3*u*u*t*b+3*u*t*t*e+t**3*g);
  }
 }
 const pos=s=>{
  s=(s%total+total)%total;
  let l=0,h=line.length-1;
  while(l+1<h){const m=(l+h)>>1;if(line[m].s<s)l=m;else h=m}
  const a=line[l],b=line[h],t=(s-a.s)/(b.s-a.s);
  return [a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t];
 };
 const flip=(area<0)!==inner;
 const xs=line.map(p=>p.x),ys=line.map(p=>p.y);
 const bounds=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
 return {total,bounds,inner,point(s){
  const [x,y]=pos(s),[ax,ay]=pos(s-.42),[bx,by]=pos(s+.42);
  return {x,y,angle:Math.atan2(ay-by,ax-bx)+Math.PI/2+(flip?Math.PI:0)};
 }};
}

function hair(x,y,angle,len,thick,bend) {
 const ux=Math.cos(angle),uy=Math.sin(angle),vx=-uy,vy=ux;
 const dx=len*ux,dy=len*uy;
 const xy=(a,b)=>n(x+a*dx+b*vx)+' '+n(y+a*dy+b*vy);
 return 'M'+xy(0,-thick/2)+'Q'+xy(.55,bend-thick*.42)+' '+xy(1,bend*1.4)+'Q'+xy(.55,bend+thick*.42)+' '+xy(0,thick/2)+'Z';
}
function grouped(paths,fill,opacity) {
 return paths.map((d,i)=>'<path fill="'+fill+'" opacity="'+n(opacity*(.64+i*.22))+'" d="'+d+'"/>').join('\n');
}

function bearLight(x,y) {
 const glow = (u,v,w,h) => Math.exp(-(((x-u)/w)**2+((y-v)/h)**2));
 const key = glow(28,25+.028*(x-32)**2,17,8);
 const cheek = glow(21+.022*(y-62)**2,59,8,21);
 const crown = glow(57,29,16,6);
 const ear = glow(89,21+.023*(x-93)**2,15,7);
 const bounce = glow(98,95-.65*(x-91),15,8);
 return .07 + key + .79*cheek + .40*crown + .70*ear + .24*bounce;
}

// Light falls on the same strands at both preview sizes. Keep the eyes clear.
function reflections({face=[65,63],lightAt=bearLight,glint='#FFF3DC'}={}) {
 const bands = Array(10).fill('');
 return {
  add(strand,x,y,angle,group) {
   const light = lightAt(x,y);
   const facing = .77 + .23*Math.cos(2*(angle-.92));
   const quiet = Math.min(1, Math.max(0,(Math.hypot(x-face[0],y-face[1])-14)/15));
   const level = Math.round(10*light*facing*quiet*[.53,.86,1.14][group]);
   if (level>0) bands[Math.min(level,10)-1]+=strand;
  },
  draw() {
   const marks = bands.map((d,i)=> d ? '<path fill="'+glint+'" opacity="'+n(.047*(i+1))+'" d="'+d+'"/>' : '').join('');
   return '<defs><g id="lit">'+marks+'</g><filter id="diffuse" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="1.35"/></filter></defs>'+
    '<use xlink:href="#lit" filter="url(#diffuse)"/><use xlink:href="#lit" opacity=".72"/>';
  }
 };
}

function surface(frost,length,reflection,{seed=0,face=[65,63],part=[60,44],shadow='#8B1047',glint='#fff6db'}={}) {
 const rand=randomSource(80323+seed);
 const light=['','',''],dark=['','',''];
 // Short curved marks travel away from the centre. A quieter patch keeps the eyes clear.
 const count=frost?7200:16400;
 for(let i=0;i<count;i++){
  const x=9+rand()*106,y=10+rand()*102;
  const a=Math.atan2(y-part[1],(x-part[0])*1.4)+.35*Math.cos(.11*x-.08*y)+.25*Math.sin(.14*y+.09*x)+.30*(rand()-.5);
  if(!frost && Math.hypot(x-face[0],y-(face[1]-6))<30 && rand()<.56)continue;
  const r=.12+rand()*.23;
  const mark=frost ? 'M'+n(x-r)+' '+n(y)+'a'+n(r)+' '+n(r)+' 0 1 0 '+n(2*r)+' 0a'+n(r)+' '+n(r)+' 0 1 0 '+n(-2*r)+' 0Z'
    : hair(x,y,a,length*(.28+.56*rand()),.11+.24*rand(),(rand()-.5)*.32);
  const bright=rand()<.57;
  (bright?light:dark)[i%3]+=mark;
  if(bright) reflection?.add(mark,x,y,a,i%3);
 }
 return '<g clip-path="url(#inside)">'+grouped(light,glint,frost ? .22 : .084)+grouped(dark,shadow,frost ? .15 : .057)+'</g>';
}

function coat(d,length,mini,reflection,style) {
 const rand=randomSource(1376+(style?.seed??0));
 const hairs=['','',''],shine=['','',''],shade=['','',''];
 function trace({total,point,inner}){
  // Neighbouring hairs travel in small locks. Shorter fur keeps negative space open.
  for(let s=0;s<total;s+=.32+rand()*.58) {
   const phase=s*tau/total;
   const lean=.28*Math.sin(6*phase)+.09*Math.cos(24*phase)+.35*(rand()-.5);
   const spread=.70+.24*rand()+.10*Math.cos(33*phase)+.07*Math.sin(51*phase);
   // At 22 pt cluster the tips into small waves; single hairs are sub-pixel.
   const locks=mini ? 1.04+.54*Math.cos(24*phase)+.17*Math.sin(31*phase) : 1;
   for(let j=0;j<12;j++){
    const offset=(rand()-.5)*1.48;
    const {x,y,angle}=point(s+offset);
    const a=angle+lean+.54*Math.cos(angle)+.29*(rand()-.5)-offset*.16;
    const inset=.15+rand()*2.35;
    const reach=length*spread*locks*(.35+.76*rand());
    const room=Math.min(x,124-x,y,124-y);
    const trim=style?.trim?.(x,y)??1;
    const len=style ? reach*trim*(inner ? .56 : 1)*Math.min(1,room/(mini ? 14 : 10)) : reach;
    const strand=hair(x-inset*Math.cos(a),y-inset*Math.sin(a),a,len+inset,.12+.23*rand(),.48*lean+.26*Math.cos(angle));
    hairs[j%3]+=strand;
    if(rand()<.55) {
     const bright=rand()<.68;
     (bright?shine:shade)[j%3]+=strand;
     if(bright) reflection?.add(strand,x,y,a,j%3);
    }
   }
  }
 }
 if(style)style.contours.forEach(trace);
 else trace(perimeter(d));
 // Paint the profile with the same gradient as the body, without a white outline.
 const rect=style?'width="124" height="124"':'x="9" y="11" width="106" height="101"';
 const paint=['field','bloom','accent'].map((id,i)=>'<rect '+rect+' fill="url(#'+id+')" opacity="'+[1,1,.8][i]+'"/>').join('');
 const tint=grouped(shine,style?.glint??'#FFF2CE',.107)+grouped(shade,style?.shadow??'#951045',.075);
 return '<defs><filter id="softHair" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation=".15"/></filter><mask id="rim" maskUnits="userSpaceOnUse" x="0" y="0" width="124" height="124">'+grouped(hairs,'white',.98)+'</mask></defs><g filter="url(#softHair)" opacity=".89" mask="url(#rim)">'+paint+tint+'</g>';
}

module.exports = { longPile, reflections, surface, coat, perimeter };
