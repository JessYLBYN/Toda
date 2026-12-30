// Used only in the offline --review build. The regular app has no controls for simulating progress.
function previewReview(frames){
 const strip=document.createElement('section'),summary=document.createElement('p');
 strip.id='reviewScenes';
 strip.setAttribute('aria-label','分支进度预览');
 summary.setAttribute('aria-live','polite');
 const task=desk.list[0],thread='Captain-'+parseInt(task.captainId);
 const buttons=frames.map((frame,i)=>{
  const button=document.createElement('button');
  button.type='button';
  button.textContent=frame.title;
  button.onclick=()=>select(i);
  strip.append(button);
  return button;
 });
 function select(index){
  const frame=frames[index];
  buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(index===i)));
  summary.textContent=frame.description;
  task.progress=frame.progress;
  window.dispatchEvent(new CustomEvent('notch:tasks',{detail:desk.list}));
  menu(true);
  document.querySelector('[data-thread="'+thread+'"]')?.click();
 }
 // Moving from the dropdown to the fixture controls must not dismiss it.
 el('notch').onpointerleave=null;
 strip.addEventListener('pointerdown',e=>{e.stopPropagation();e.preventDefault()});
 strip.append(summary);
 document.body.append(strip);
 select(1);
}
