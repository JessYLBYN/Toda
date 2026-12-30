// A scrubber for the offline replay only. No simulation controls in the live client.
function previewReview(frames){
 const panel=document.createElement('section');
 panel.id='projectScenes';
 panel.setAttribute('aria-label','模拟项目回放');
 const nav=document.createElement('nav'),row=document.createElement('div'),note=document.createElement('p');
 note.setAttribute('aria-live','polite');
 const task=desk.list[0],id='Captain-'+parseInt(task.captainId);
 const titles=['市场调研','技术选型','核心卖点','使用闭环','功能开发','跨端验证','上线发布'];
 const tabs=titles.map((title,i)=>{
  const tab=document.createElement('button');
  tab.textContent=title;
  tab.onclick=()=>select(frames.findIndex(f=>f.progress.main.step===i+1));
  nav.append(tab);
  return tab;
 });
 const prev=document.createElement('button'),next=document.createElement('button');
 prev.textContent='上一步';
 next.textContent='下一步';
 let index=0;
 function select(i){
  if(!frames[i])return;
  index=i;
  const {role,description,progress}=frames[i];
  tabs.forEach((b,j)=>b.setAttribute('aria-pressed',String(j+1===progress.main.step)));
  prev.disabled=!i;
  next.disabled=i===frames.length-1;
  note.textContent=(role==='user'?'你':'助手')+' · '+description;
  task.progress=progress;
  window.dispatchEvent(new CustomEvent('notch:tasks',{detail:desk.list}));
  menu(true);
  document.querySelector('[data-thread="'+id+'"]')?.click();
 }
 prev.onclick=()=>select(index-1);
 next.onclick=()=>select(index+1);
 el('notch').onpointerleave=null;
 panel.addEventListener('pointerdown',e=>e.stopPropagation());
 row.append(prev,note,next);
 panel.append(nav,row);
 document.body.append(panel);
 select(frames.findIndex(f=>f.progress.main.step===5&&f.progress.branch));
}
