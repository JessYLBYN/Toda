// Shared by the live preview and the fixed-timestep GIF export.
function motionRig(parts) {
 const states=['思考','失败','等待','执行','休眠','唤醒'];
 const durations=[3,2,2.8,2.6,3.6,2.2], total=durations.reduce((a,b)=>a+b,0);
 const clamp=n=>Math.max(0,Math.min(1,n)), ease=n=>(n=clamp(n),n*n*(3-2*n));
 const ramp=(t,a,b)=>ease((t-a)/(b-a));
 const pulse=(t,a,b,c,d)=>ramp(t,a,b)*(1-ramp(t,c,d));
 const tau=Math.PI*2, num=n=>Number(n.toFixed(3));
 const zero=()=>({x:0,y:0,rot:0,squash:0,look:0,up:0,closed:0,squeeze:0,
  brow:0,mouth:0,frown:0,dots:0,cross:0,clock:0,angle:0,dash:0,z:0,sun:0});
 function pose(i,t){
  const p=zero(), sin=Math.sin;
  if(i===0){
   const think=pulse(t,.14,.74,2.32,2.92);
   p.look=4.5*pulse(t,0,.32,2.38,2.78);p.up=-2*think;
   p.rot=-8*think;p.brow=-4*think;p.y=-1.1*think;
   p.dots=pulse(t,.56,.76,2.23,2.53);p.closed=pulse(t,2.52,2.59,2.61,2.72);
  }else if(i===1){
   const hit=pulse(t,.05,.2,.91,1.67),k=Math.max(0,t-.13);
   p.x=5.5*sin(k*28)*Math.exp(-4.8*k);p.rot=-5*sin(k*24)*Math.exp(-4*k);
   p.squash=.075*hit;p.squeeze=hit;p.mouth=hit;p.frown=2*hit;
   p.cross=pulse(t,.16,.34,1.08,1.46);
  }else if(i===2){
   p.look=-3.6*pulse(t,.22,.57,1.23,1.56)+2.6*pulse(t,1.56,1.92,2.34,2.7);
   p.rot=.85*sin(tau*t/2.8);p.y=.8*(1-Math.cos(tau*t/2.8));
   p.closed=pulse(t,1.31,1.4,1.43,1.55);p.clock=pulse(t,.06,.4,2.43,2.77);p.angle=t*110;
  }else if(i===3){
   const active=pulse(t,.02,.29,2.35,2.6),beat=tau*(t-.13)/.72;
   p.rot=active*(4+2.8*sin(beat));p.y=-active*(1-Math.cos(beat))*2.1;
   p.squash=.035*active*sin(beat+.7);p.look=2.8*active;p.frown=2*active;
   p.dash=active*(.45+.55*(1+sin(beat-.8))/2);
  }else if(i===4){
   const nod=ramp(t,.08,.9),breath=(1-Math.cos(tau*(t-.9)/2.7))/2;
   p.closed=ramp(t,.18,.64);p.y=nod*(3.6+1.3*breath);p.rot=nod*(7+1.4*breath);
   p.squash=.018*nod*breath;p.brow=1.6*nod;p.z=pulse(t,.68,1.02,3.37,3.6);
  }else{
   const asleep=1-ramp(t,.09,.42),pop=pulse(t,.14,.37,.39,.76);
   p.closed=asleep+pulse(t,.56,.65,.71,.85);p.rot=7*asleep-4*pop;
   p.y=3.6*asleep-5*pop;p.brow=1.6*asleep-3*pop;
   p.squash=-.05*pop;p.mouth=.7*pop;p.sun=pulse(t,.23,.46,1.16,1.66);
  }
  return p;
 }
 function mix(a,b,f){return Object.fromEntries(Object.keys(b).map(k=>[k,a[k]+(b[k]-a[k])*f]));}
 function sample(time,solo=-1){
  let t=time,i=solo;
  if(solo<0){t=(time%total+total)%total;i=0;while(i<5&&t>=durations[i]){t-=durations[i];i++;}}
  else if(solo===4 && time>=durations[4]) t=.9+(time-.9)%2.7;
  else t=time%durations[i];
  let p=pose(i,t);
  // Night-time breathing sustains after the initial nod. Looped wake-ups ease back to sleep.
  if(solo===4 && time>=durations[4])p.z=ramp(time,3.6,3.92);
  if(solo===5 && t>1.75)p=mix(p,pose(5,0),ramp(t,1.75,2.2));
  return {i,t,p};
 }
 const ink='#292525',line=(d,w=3.6,c=ink)=>'<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"/>';
 const circle=(x,y,r,c)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
 function drawing({i,t,p}){
  let eyes='';
  for(const [x,side] of [[48,1],[80,-1]]){
   const close=p.closed,sq=p.squeeze,cx=x+p.look,cy=76.5+p.up;
   const ax=cx-4*close-3.7*side*sq, ay=cy-2.5*(1-close)-1.8*sq;
   const bx=cx+4*side*sq, by=cy+2.7*close;
   const ex=cx+4*close-3.7*side*sq, ey=cy+2.5*(1-close)+1.8*sq;
   eyes+=line('M'+num(ax)+' '+num(ay)+'Q'+num(bx)+' '+num(by)+' '+num(sq?cx+3.5*side*sq:(ax+ex)/2)+' '+num(by)+'L'+num(ex)+' '+num(ey),4.45);
  }
  const brows=line('M40 '+num(61+p.brow)+'Q46 '+num(60+p.brow)+' 54 '+num(65+p.brow*.7+p.frown)+' M74 '+num(66+p.frown)+'Q81 59 88 60',4.1);
  const mouth='<g opacity="'+num(1-p.mouth)+'">'+parts[6]+'</g>'+
   (p.mouth?'<ellipse cx="65" cy="99" rx="'+num(2+1.6*p.mouth)+'" ry="'+num(1+3.1*p.mouth)+'" fill="'+ink+'" opacity="'+num(p.mouth)+'"/>':'');
  const motion='translate('+num(p.x)+' '+num(p.y)+') translate(74 105) rotate('+num(p.rot)+') scale('+num(1+p.squash)+' '+num(1-p.squash)+') translate(-74 -105)';
  const face='<g transform="translate(10 9)">'+parts[0]+parts[1]+brows+eyes+parts[5]+mouth+parts[7]+parts[8]+'</g>';
  let fx='';
  const group=(opacity,tr,content)=>opacity<.002?'':'<g opacity="'+num(opacity)+'" transform="'+tr+'">'+content+'</g>';
  // Per-cue anchors target a 3px contour gap at 22px height, including stroke width.
  for(let j=0;j<3;j++)fx+=group(p.dots*ramp(t,.58+j*.25,.82+j*.25),'translate('+(144+j*7)+' '+num(28-2*j+1.6*(1-ramp(t,.58+j*.25,.82+j*.25)))+')',circle(0,0,2.45,'#719FD7'));
  fx+=group(p.cross,'translate(146.5 29) scale('+num(.88+.12*p.cross)+')',line('M-4-4l8 8m0-8-8 8',3.4,'#D95854'));
  fx+=group(p.clock,'translate(149 30)',line('M0-6a6 6 0 1 1-.01 0Z',2.2,'#B39453')+'<g transform="rotate('+num(p.angle)+')">'+line('M0-3.8V0l2 1',1.8,'#B39453')+'</g>');
  const dash=group(p.dash,'translate('+num(6-p.dash)+' 55)',line('M-5 0h9m-10 6h5',2.8,'#269D9B'));
  if(p.z)for(let j=0;j<2;j++){
   const u=((t-.72+j*.87)%1.74+1.74)%1.74/1.74;
   fx+=group(p.z*Math.pow(Math.sin(Math.PI*u),.8),'translate('+num(143+2*u)+' '+num(47-25*u)+') scale('+num(.68+.43*u)+')',line('M0 0h7L0 7h7',2.5,'#9987C7'));
  }
  fx+=group(p.sun,'translate(149 31) scale('+num(.9+.1*p.sun)+')',line('M-3 4l-2 4m5-9 1-6m5 9 5-3',2.6,'#DBA344'));
  return '<g transform="'+motion+'"><g data-layer="head">'+face+'</g><g data-layer="cues">'+fx+dash+'</g></g>';
 }
 return {states,durations,total,sample,drawing,mix};
}
module.exports=motionRig;
