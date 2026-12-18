// Builds a self-contained live player and an inline-friendly animated audition from the same rig.
const fs=require('node:fs/promises'),path=require('node:path'),{execFileSync}=require('node:child_process');
const sharp=require('sharp'),motionRig=require('./brave_motion.cjs');
const root=path.resolve(__dirname,'../assets/notch'),out=path.join(root,'brave-motion-v1');
const parts=JSON.parse(execFileSync('python3',['-c',
 'import json,sys,xml.etree.ElementTree as E; a=E.parse(sys.argv[1]).getroot(); E.register_namespace("","http://www.w3.org/2000/svg"); print(json.dumps([E.tostring(e,encoding="unicode") for e in a]))',
 path.join(root,'captains-round-01/03-brave.svg')],{encoding:'utf8'}));
if(parts.length!==9)throw Error('Inspect the updated Brave portrait before rebuilding this rig');
const rig=motionRig(parts);
const view='-12 2 184 138';
function player(){
 const by=id=>document.getElementById(id),big=by('big'),small=by('small'),label=by('label'),play=by('play');
 const buttons=[...document.querySelectorAll('[data-mode]')];
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 let mode=-1,time=0,last=0,playing=!reduced.matches,transition=null,blendTime=0,current,raf=0;
 function updatePlay(){play.setAttribute('aria-label',playing?'暂停':'播放');play.title=play.getAttribute('aria-label');by('pauseIcon').hidden=!playing;by('playIcon').hidden=playing;}
 function paint(){
  const s=rig.sample(time,mode);
  if(transition){const x=Math.min(1,blendTime/.26);s.p=rig.mix(transition,s.p,x*x*(3-2*x));if(x>=1)transition=null;}
  current=s.p;
  big.innerHTML=rig.drawing(s);small.innerHTML=big.innerHTML;label.textContent=rig.states[s.i];
  buttons.forEach(b=>{b.classList.toggle('now',+b.dataset.mode===s.i);b.setAttribute('aria-pressed',String(+b.dataset.mode===mode));});
 }
 function tick(stamp){
  const dt=last?Math.min((stamp-last)/1000,.08):0;last=stamp;time+=dt;blendTime+=dt;paint();
  if(playing)raf=requestAnimationFrame(tick);
 }
 function run(active){playing=active;cancelAnimationFrame(raf);last=0;updatePlay();if(playing&&!document.hidden)raf=requestAnimationFrame(tick);}
 play.onclick=()=>run(!playing);
 buttons.forEach(b=>b.onclick=()=>{
  transition=current;blendTime=0;mode=+b.dataset.mode;time=0;
  if(!playing){transition=null;time=mode===4?1.5:.75;}
  paint();
 });
 document.addEventListener('visibilitychange',()=>run(playing));
 reduced.addEventListener('change',()=>{if(reduced.matches)run(false)});
 paint();run(playing);
}
async function build(){
 await fs.mkdir(out,{recursive:true});
 const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>勇敢 · 六态动效</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f5f2;color:#242926;font:15px/1.5 -apple-system,BlinkMacSystemFont,system-ui,sans-serif}main{max-width:700px;margin:auto;padding:32px 18px}header,footer,.toolbar,.sample{display:flex;align-items:center;gap:12px}header,footer{justify-content:space-between}h1{font-size:20px;margin:0}.stage{height:clamp(215px,47vh,380px);display:grid;place-items:center}#big{height:100%;width:100%;max-width:340px}.sample{justify-content:center;height:42px;background:#101313;border-radius:0 0 12px 12px;width:150px;margin:0 auto 26px;color:#c6cdc9;font-size:11px}#small{width:22px;height:22px}.toolbar{flex-wrap:wrap;gap:5px}button{font:inherit;cursor:pointer;border:0;background:transparent;color:inherit;padding:7px 10px;border-radius:5px}.toolbar button[aria-pressed=true]{background:#246858;color:white}.toolbar button.now:not([aria-pressed=true]){box-shadow:inset 0 -2px #348d74}footer{border-top:1px solid #a1afa650;padding-top:13px;align-items:flex-start}#play{min-width:36px;height:36px;background:#dde5df;font-size:16px}#label{font-size:14px;font-weight:600}button:focus-visible{outline:2px solid #438e70;outline-offset:2px}@media(prefers-color-scheme:dark){body{background:#212522;color:#edf1ed}#play{background:#35443e}}
/* Allocate side space for the cues without downscaling the 22px-high portrait. */
#small{width:calc(22px * 4 / 3);flex-shrink:0}#big{max-width:calc(340px * 4 / 3);max-height:340px}
</style><main><header><h1>勇敢</h1><span id="label"></span></header><div class="stage"><svg id="big" viewBox="${view}" role="img" aria-label="勇敢状态动画"></svg></div><div class="sample"><svg id="small" viewBox="${view}" aria-hidden="true"></svg><span>22 px</span></div><footer><div class="toolbar" aria-label="选择状态">${['连播',...rig.states].map((s,i)=>'<button data-mode="'+(i-1)+'">'+s+'</button>').join('')}</div><button id="play"><span id="pauseIcon">Ⅱ</span><span id="playIcon">▷</span></button></footer></main><script>const rig=(${motionRig.toString()})(${JSON.stringify(parts)});(${player.toString()})();</script></html>`;
 await fs.writeFile(path.join(out,'index.html'),html);
 const w=252,h=200,fps=25,n=Math.round(rig.total*fps),pixels=Buffer.alloc(n*w*h*3);
 for(let frame=0;frame<n;frame++){
  const s=rig.sample(frame/fps);
  const xml='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><rect width="100%" height="100%" fill="#f4f5f2"/><svg x="12" y="0" width="228" height="170" viewBox="'+view+'">'+rig.drawing(s)+'</svg><text x="126" y="187" text-anchor="middle" font-family="PingFang SC,sans-serif" font-size="15" fill="#333936">'+rig.states[s.i]+'</text></svg>';
  (await sharp(Buffer.from(xml)).removeAlpha().raw().toBuffer()).copy(pixels,frame*w*h*3);
 }
 await sharp(pixels,{raw:{width:w,height:h*n,channels:3,pageHeight:h}}).gif({delay:Array(n).fill(1000/fps),loop:0,colours:96,dither:0,effort:3}).toFile(path.join(out,'brave-six-states.gif'));
 console.log(out,n+' frames');
}
build().catch(e=>{console.error(e);process.exitCode=1});
