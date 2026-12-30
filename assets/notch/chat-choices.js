// A request stays with its original chat bubble even when the user switches captains.
window.TodaChoices = function(item,message,chat,refresh) {
 const {key,questions,external,queued}=message.choice;
 const locale=window.TodaI18n.locale;
 const externalLabel=locale==='zh-Hans'?'请在 Codex 中回答':locale==='zh-Hant'?'請在 Codex 中回答':'Reply in Codex';
 const {strings:s}=window.TodaI18n;
 const selected=Array(questions.length).fill(null),groups=[];
 const notice=document.createElement('div');
 let sending=false,closed=false;
 item.classList.add('choice-card');
 notice.className='choice-notice';
 notice.setAttribute('role','status');
 function paint(){
  groups.forEach(({buttons,field,submit},index)=>{
   const pick=selected[index];
   buttons.forEach((button,i)=>{
    button.disabled=!!external||closed||sending;
    button.setAttribute('aria-pressed',String(Array.isArray(pick)?pick.includes(i):pick===i));
   });
   if(field){
    field.disabled=closed||sending;
    submit.disabled=closed||sending||(!field.value.trim()&&!(Array.isArray(pick)&&pick.length));
    if(typeof pick==='string')field.value=pick;
    field.parentNode.hidden=closed&&typeof pick!=='string';
    field.parentNode.classList.toggle('chosen',typeof pick==='string');
   }
  });
  item.setAttribute('aria-busy',String(sending));
 }
 function finish(picks){
  if(closed)return;
  closed=true;sending=false;
  message.requiresConfirmation=false;
  selected.fill(null);
  if(picks?.length)selected.splice(0,picks.length,...picks);
  item.dataset.choiceState=picks?.length?'answered':'closed';
  item.querySelector('.choice-face')?.remove();
  notice.textContent=picks?.length?(queued?window.TodaCodexCopy()[2]:''):'—';
  paint();
 }
 async function choose(index,pick){
  if(external||closed||sending)return;
  selected[index]=pick;
  if(selected.includes(null)){paint();return}
  if(!chat){finish(selected.slice());return}
  sending=true;
  notice.textContent='…';
  paint();
  try{
   await chat.post('choice',{key,threadId:message.threadId,selected:selected.slice()});
  }catch(error){
   if(error.message==='choice_closed')return refresh();
   sending=false;
   notice.textContent='⚠ '+s.send;
   paint();
  }
  refresh();
 }
 for(const [index,q] of questions.entries()){
  const section=document.createElement('div');
  section.className='choice-group';
  if(q.options.every(o=>!o.description))section.classList.add('choice-short');
  section.setAttribute('role','group');
  section.setAttribute('aria-label',q.question);
  if(index){
   const heading=document.createElement('p');
   heading.dir='auto';heading.textContent=q.question;section.append(heading);
  }
  const group={buttons:[]};groups.push(group);
  q.options.forEach(({label,description},i)=>{
   const button=document.createElement('button');
   button.type='button';button.className='choice-option';
   const title=document.createElement('span');
   title.dir='auto';title.textContent=label;button.append(title);
   if(description){
    const detail=document.createElement('small');
    detail.dir='auto';detail.textContent=description;button.append(detail);
   }
   const mark=document.createElementNS('http://www.w3.org/2000/svg','svg');
   mark.setAttribute('viewBox','0 0 20 20');
   mark.setAttribute('aria-hidden','true');
   mark.innerHTML='<path d="m8 6 4 4-4 4"/><path d="m5.5 10.5 3 3 6-7"/>';
   button.append(mark);
   button.onclick=()=>{
    if(closed||sending)return;
    if(!q.multiple)return choose(index,i);
    const was=Array.isArray(selected[index])?selected[index]:[];
    const next=was.includes(i)?was.filter(n=>n!==i):[...was,i].sort((a,b)=>a-b);
    selected[index]=next.length?next:null;
    if(group.field)group.field.value='';
    paint();
   };
   group.buttons.push(button);section.append(button);
  });
  if(q.other&&!external){
   const row=document.createElement('div'),field=document.createElement('input'),submit=document.createElement('button');
   row.className='choice-custom';
   field.type='text';field.maxLength=2000;field.dir='auto';field.placeholder=s.message;
   field.setAttribute('aria-label',s.message);
   submit.type='button';submit.append(document.querySelector('#sendButton svg').cloneNode(true));submit.setAttribute('aria-label',s.send);
   submit.onclick=()=>{
    if(field.value.trim())choose(index,field.value.trim());
    else if(Array.isArray(selected[index]))choose(index,selected[index]);
   };
   field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();submit.click()}};
   field.oninput=()=>{if(!sending){selected[index]=null;paint()}};
   row.append(field,submit);section.append(row);Object.assign(group,{field,submit});
  }
  item.append(section);
 }
 if(external){
  item.dataset.choiceState='external';
  notice.textContent=externalLabel;
 }else if(queued)notice.textContent=window.TodaCodexCopy()[1];
 item.append(notice);
 paint();
 if(external&&Array.isArray(message.choice.selected))finish(message.choice.selected);
 item.updateChoice=(pending,answers)=>{
  if(closed)return;
  if(external){
   // The desktop owns this request. Only a matching reply can close its card.
   if(Array.isArray(answers[key]))finish(answers[key]);
   return;
  }
  if(!Object.hasOwn(pending,key))return finish(answers[key]);
  if(pending[key]){
   sending=true;notice.textContent='…';paint();
  }
 };
};
