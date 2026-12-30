// A single, non-interactive position indicator follows the region being scrolled.
(() => {
 const regions = document.querySelectorAll(
  '#runningTasks,#chatMembers,#messages,#usagePanel,#agentUsage,#modelUsage,#usageReports,' +
  '.pref-body,#languageMenu,#taskTabs,#agentChoices,#connectForm,#portraits'
 );
 const marks = document.createElement('div');
 marks.className = 'scroll-marks';
 marks.setAttribute('aria-hidden','true');
 const reduced = matchMedia('(prefers-reduced-motion: reduce)');
 let gesture, active, idle, frame, lastTime, position = 0, target = 0;

 function hide() {
  clearTimeout(idle);
  cancelAnimationFrame(frame);
  frame = 0;
  active = gesture = null;
  marks.classList.remove('visible');
  if (reduced.matches) marks.remove();
 }
 marks.addEventListener('transitionend',()=>{if (!active) marks.remove()});

 // Mount outside the moving list, including when it lives in a modal dialog.
 function place(region) {
  const host = region.closest('#preferences,#menuContents,#connections,#finder');
  const bounds = host.getBoundingClientRect(), box = region.getBoundingClientRect();
  const scale = bounds.width / host.offsetWidth; // The local desktop uses CSS zoom.
  let {top,bottom} = box;
  const outer = region.parentElement.closest('.scroll-region');
  if (outer) {
   const clip = outer.getBoundingClientRect();
   top = Math.max(top,clip.top);
   bottom = Math.min(bottom,clip.bottom);
  }
  const height = Math.round((bottom-top)/scale) - 20;
  if (height < 12) return false;
  const style = getComputedStyle(region);
  const right = parseFloat(style.getPropertyValue('--mark-right'));
  Object.assign(marks.style, {
   width:style.getPropertyValue('--mark-width'),
   right:((bounds.right-box.right)/scale - host.clientLeft + right)+'px',
   top:((top-bounds.top)/scale - host.clientTop + 10)+'px',
   height:height+'px'
  });
  const count = Math.min(39,Math.round(height/9)+1);
  if (marks.childElementCount !== count)
   marks.replaceChildren(...Array.from({length:count},()=>document.createElement('i')));
  host.append(marks);
  return true;
 }

 function paint(now) {
  // Interpolate the centre, so even large wheel steps pass through adjacent marks.
  position += (target-position) * (1-Math.exp(-Math.max(0,now-lastTime)/42));
  lastTime = now;
  if (reduced.matches || Math.abs(target-position)<.0005) position = target;
  const centre = position*(marks.childElementCount-1);
  for (let i=0;i<marks.childElementCount;i++) {
   const weight = Math.exp(-((i-centre)**2)/4.4);
   marks.children[i].style.setProperty('--weight',weight.toFixed(3));
  }
  frame = position === target ? 0 : requestAnimationFrame(paint);
 }

 // Opening a conversation, restoring a selection or receiving a new message may
 // scroll a list automatically. Only a wheel or touch gesture can reveal marks.
 function begin(event) {
  if (event.ctrlKey || (event.type==='wheel' && (!event.deltaY || event.shiftKey))) return;
  gesture = event.target.closest('.scroll-region');
  if (!gesture) return;
  clearTimeout(idle);
  idle = setTimeout(hide,650);
 }
 function scroll(event) {
  const region = event.currentTarget;
  if (!gesture || !region.contains(gesture)) return;
  const range = region.scrollHeight - region.clientHeight;
  if (range <= 0) return hide();
  target = Math.min(1,Math.max(0,region.scrollTop/range));
  if (active !== region) {
   if (!place(region)) return hide();
   active = region;
   position = target;
   cancelAnimationFrame(frame);
   lastTime = performance.now();
   paint(lastTime);
   marks.classList.add('visible');
  } else if (!frame) {
   lastTime = performance.now();
   frame = requestAnimationFrame(paint);
  }
  clearTimeout(idle);
  idle = setTimeout(hide,650);
 }
 for (const region of regions) {
  region.classList.add('scroll-region');
  region.addEventListener('scroll',scroll,{passive:true});
  region.addEventListener('pointerleave',event=>{
   if (event.pointerType==='mouse' && (active===region || gesture===region)) hide();
  });
 }
 for (const type of ['wheel','touchmove'])
  document.addEventListener(type,begin,{passive:true,capture:true});
 for (const type of ['resize','blur','keydown','pointerdown'])
  window.addEventListener(type,hide,true);
})();
