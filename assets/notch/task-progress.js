// The task owns the step number. Scrolling only changes which steps can be seen.
window.TodaTaskProgress = function ({captains,prefs}) {
 const rail=document.getElementById('taskProgress'),compact=document.getElementById('compactStage');
 const list=rail.querySelector('.stage-list'),tip=rail.querySelector('.stage-tip');
 const reduced=matchMedia('(prefers-reduced-motion:reduce)');
 let current,planKey,layoutKey,returnTimer,hoverTimer,pointed,returning=false;

 function dismiss(){
  clearTimeout(hoverTimer);
  pointed?.removeAttribute('aria-describedby');
  pointed=null;
  tip.hidden=true;
 }
 function explain(item){
  dismiss();
  if(!item||!list.contains(item))return;
  pointed=item;
  const title=document.createElement('strong'),body=document.createElement('span');
  title.dir=body.dir='auto';
  title.textContent=item.getAttribute('aria-label');
  body.textContent=item.dataset.detail||title.textContent;
  const name=item.querySelector('.stage-name');
  const abbreviated=!name.clientWidth||name.scrollWidth>name.clientWidth;
  tip.replaceChildren(body);
  if(abbreviated&&title.textContent!==body.textContent)tip.prepend(title);
  tip.hidden=false;
  item.setAttribute('aria-describedby',tip.id);
  // The bubble is a sibling of the clipped list so the edge mask never fades it.
  const y=item.offsetTop-list.scrollTop+(item.offsetHeight-tip.offsetHeight)/2;
  tip.style.top=Math.max(3,Math.min(y,list.clientHeight-tip.offsetHeight-3))+'px';
 }
 function middle(item){
  // The leading spacer already centres the first step. Subtract its offset so
  // fractional panel heights don't introduce an extra pixel of rounding.
  return item.offsetTop-list.firstElementChild.offsetTop;
 }
 function edges(){
  if(!current||!list.clientHeight)return;
  const top=list.scrollTop,bottom=top+list.clientHeight;
  const first=list.firstElementChild,last=list.lastElementChild;
  const above=top-first.offsetTop,below=last.offsetTop+last.offsetHeight-bottom;
  list.toggleAttribute('data-above',above>1);
  list.toggleAttribute('data-below',below>1);
  list.style.setProperty('--above-distance',Math.max(0,above*2)+'px');
  list.style.setProperty('--below-distance',Math.max(0,below*2)+'px');
 }
 function recenter(animate=false){
  clearTimeout(returnTimer);
  dismiss();
  returning=false;
  if(!current||!list.clientHeight)return;
  const target=middle(current);
  const last=list.lastElementChild;
  list.toggleAttribute('data-scroll',target>list.firstElementChild.offsetTop+1 ||
   target+list.clientHeight<last.offsetTop+last.offsetHeight-1);
  returning=animate&&!reduced.matches&&Math.abs(target-list.scrollTop)>1;
  list.scrollTo({top:target,behavior:returning?'smooth':'instant'});
  edges();
 }
 function settle(){
  clearTimeout(returnTimer);
  if(!current||Math.abs(list.scrollTop-middle(current))<=1){returning=false;return}
  if(!returning)returnTimer=setTimeout(()=>recenter(true),3000);
 }
 list.addEventListener('scroll',()=>{
  dismiss();
  edges();
  settle();
  if(!returning&&matchMedia('(hover:hover)').matches&&list.matches(':hover')){
   hoverTimer=setTimeout(()=>explain(list.querySelector('li:hover')),140);
  }
 },{passive:true});
 for(const type of ['wheel','touchstart']){
  list.addEventListener(type,()=>{returning=false;settle()},{passive:true});
 }
 list.addEventListener('pointermove',e=>{
  const item=e.target.closest('li');
  if(e.pointerType==='mouse'&&!returning&&pointed!==item)explain(item);
 });
 list.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')dismiss()});
 list.addEventListener('focusout',dismiss);
 list.addEventListener('focusin',e=>explain(e.target.closest('li')));
 list.addEventListener('click',e=>explain(e.target.closest('li')));
 list.addEventListener('keydown',e=>{
  const item=e.target.closest('li');
  if(!item)return;
  const next={ArrowUp:item.previousElementSibling,ArrowDown:item.nextElementSibling,
   Home:list.firstElementChild,End:list.lastElementChild}[e.key];
  if(!next)return;
  e.preventDefault();
  returning=false;
  next.focus({preventScroll:true});
  if(list.hasAttribute('data-scroll'))list.scrollTop=middle(next);
  requestAnimationFrame(()=>{if(document.activeElement===next)explain(next)});
 });
 new ResizeObserver(()=>recenter()).observe(list);

 function updateText(item,{label,detail}){
  item.dataset.detail=typeof detail==='string'?detail.trim():'';
  item.setAttribute('aria-label',label);
  item.querySelector('.stage-name').textContent=label;
 }
 // A real plan owns ordering and future steps. Observed actions have no predicted steps.
 const codes='read search edit run tool delegate plan test fix passed fixed update issue wait reply finish build'.split(' ');
 const labels={
  en:'Review|Search|Edit|Run|Tool call|Delegate|Plan|Test|Debug|Passed|Fixed|Updated|Issue|Waiting|Replied|Finished|Build',
  'zh-Hans':'检查|搜索|修改|执行|调用工具|分派任务|制定计划|验证|排查|检查通过|已修复|已更新|遇到问题|等待确认|已回复|本轮结束|构建',
  'zh-Hant':'檢查|搜尋|修改|執行|呼叫工具|分派任務|規劃|驗證|排查|檢查通過|已修復|已更新|遇到問題|等待確認|已回覆|本輪結束|建置',
  ja:'確認|検索|編集|実行|ツール|分担|計画|検証|調査|合格|修正済み|更新済み|問題|確認待ち|返信済み|終了|ビルド',
  ko:'검토|검색|수정|실행|도구|위임|계획|검증|디버깅|통과|수정됨|갱신됨|문제|확인 대기|응답함|종료|빌드',
  fr:'Examen|Recherche|Modification|Exécution|Outil|Délégation|Plan|Test|Diagnostic|Validé|Corrigé|Mis à jour|Incident|En attente|Répondu|Terminé|Compilation',
  de:'Prüfen|Suche|Bearbeiten|Ausführen|Werkzeug|Delegieren|Planung|Test|Fehlersuche|Bestanden|Behoben|Aktualisiert|Problem|Warten|Antwort|Beendet|Build',
  es:'Revisión|Búsqueda|Edición|Ejecución|Herramienta|Delegación|Plan|Prueba|Depuración|Validado|Corregido|Actualizado|Problema|En espera|Respuesta|Finalizado|Compilación',
  'pt-BR':'Revisão|Busca|Edição|Execução|Ferramenta|Delegação|Plano|Teste|Depuração|Aprovado|Corrigido|Atualizado|Problema|Aguardando|Resposta|Concluído|Compilação',
  it:'Verifica|Ricerca|Modifica|Esecuzione|Strumento|Delega|Piano|Test|Debug|Superato|Corretto|Aggiornato|Problema|In attesa|Risposta|Terminato|Build',
  nl:'Controle|Zoeken|Bewerken|Uitvoeren|Hulpmiddel|Delegeren|Plan|Test|Foutopsporing|Geslaagd|Hersteld|Bijgewerkt|Probleem|Wachten|Antwoord|Afgerond|Bouwen',
  ru:'Проверка|Поиск|Правка|Запуск|Инструмент|Передача|План|Тест|Отладка|Проверено|Исправлено|Обновлено|Ошибка|Ожидание|Ответ|Завершено|Сборка',
  uk:'Перевірка|Пошук|Зміна|Запуск|Інструмент|Передача|План|Тест|Зневадження|Успішно|Виправлено|Оновлено|Помилка|Очікування|Відповідь|Завершено|Збірка',
  pl:'Przegląd|Szukanie|Edycja|Uruchamianie|Narzędzie|Delegacja|Plan|Test|Diagnostyka|Zaliczono|Naprawiono|Zaktualizowano|Problem|Oczekiwanie|Odpowiedź|Koniec|Kompilacja',
  tr:'İnceleme|Arama|Düzenleme|Çalıştırma|Araç|Devretme|Plan|Test|Hata ayıklama|Başarılı|Düzeltildi|Güncellendi|Sorun|Bekliyor|Yanıtlandı|Bitti|Derleme',
  ar:'مراجعة|بحث|تعديل|تشغيل|أداة|تفويض|خطة|اختبار|تشخيص|نجح|تم الإصلاح|تم التحديث|مشكلة|انتظار|تم الرد|انتهى|بناء',
  he:'בדיקה|חיפוש|עריכה|הרצה|כלי|האצלה|תכנון|מבחן|ניפוי שגיאות|עבר|תוקן|עודכן|בעיה|המתנה|תשובה|הסתיים|בנייה',
  fa:'بررسی|جستجو|ویرایش|اجرا|ابزار|واگذاری|برنامه|آزمون|عیب‌یابی|موفق|اصلاح شد|به‌روز شد|مشکل|انتظار|پاسخ|پایان|ساخت',
  hi:'समीक्षा|खोज|संपादन|चलाना|टूल|सौंपना|योजना|परीक्षण|जाँच|सफल|ठीक किया|अपडेट हुआ|समस्या|प्रतीक्षा|जवाब|समाप्त|बिल्ड',
  bn:'পর্যালোচনা|অনুসন্ধান|সম্পাদনা|চালানো|টুল|অর্পণ|পরিকল্পনা|পরীক্ষা|ত্রুটি খোঁজা|সফল|সংশোধিত|আপডেট|সমস্যা|অপেক্ষা|উত্তর|শেষ|বিল্ড',
  id:'Tinjau|Cari|Edit|Jalankan|Alat|Delegasi|Rencana|Uji|Diagnosis|Lulus|Diperbaiki|Diperbarui|Masalah|Menunggu|Balasan|Selesai|Build',
  vi:'Xem xét|Tìm kiếm|Sửa|Chạy|Công cụ|Giao việc|Kế hoạch|Kiểm thử|Gỡ lỗi|Đạt|Đã sửa|Đã cập nhật|Sự cố|Đang chờ|Đã trả lời|Kết thúc|Biên dịch',
  th:'ตรวจสอบ|ค้นหา|แก้ไข|เรียกใช้|เครื่องมือ|มอบหมาย|แผน|ทดสอบ|แก้จุดบกพร่อง|ผ่าน|แก้ไขแล้ว|อัปเดตแล้ว|ปัญหา|รอ|ตอบแล้ว|เสร็จสิ้น|บิลด์',
  ms:'Semak|Cari|Edit|Jalankan|Alat|Wakilkan|Pelan|Uji|Nyahpepijat|Lulus|Dibaiki|Dikemas kini|Masalah|Menunggu|Dibalas|Tamat|Bina',
  fil:'Suriin|Hanapin|I-edit|Patakbuhin|Tool|Italaga|Plano|Subukan|Pag-debug|Pumasa|Naayos|Na-update|Problema|Naghihintay|Sagot|Tapos|Build',
  sv:'Granska|Sök|Redigera|Kör|Verktyg|Delegera|Plan|Test|Felsök|Godkänt|Åtgärdat|Uppdaterat|Problem|Väntar|Svar|Klart|Bygg',
  da:'Gennemgå|Søg|Rediger|Kør|Værktøj|Uddelegér|Plan|Test|Fejlsøg|Bestået|Rettet|Opdateret|Problem|Venter|Svar|Afsluttet|Byg',
  nb:'Gransk|Søk|Rediger|Kjør|Verktøy|Deleger|Plan|Test|Feilsøk|Bestått|Rettet|Oppdatert|Problem|Venter|Svar|Fullført|Bygg',
  fi:'Tarkistus|Haku|Muokkaus|Suoritus|Työkalu|Delegointi|Suunnitelma|Testi|Vianetsintä|Hyväksytty|Korjattu|Päivitetty|Ongelma|Odottaa|Vastaus|Valmis|Koonti',
  cs:'Kontrola|Hledání|Úprava|Spuštění|Nástroj|Předání|Plán|Test|Ladění|Úspěch|Opraveno|Aktualizováno|Problém|Čekání|Odpověď|Hotovo|Sestavení',
  el:'Έλεγχος|Αναζήτηση|Αλλαγή|Εκτέλεση|Εργαλείο|Ανάθεση|Σχέδιο|Δοκιμή|Διάγνωση|Επιτυχία|Διορθώθηκε|Ενημερώθηκε|Πρόβλημα|Αναμονή|Απάντηση|Τέλος|Δόμηση',
  ro:'Verificare|Căutare|Editare|Rulare|Instrument|Delegare|Plan|Test|Depanare|Reușit|Remediat|Actualizat|Problemă|Așteptare|Răspuns|Încheiat|Compilare',
  hu:'Áttekintés|Keresés|Módosítás|Futtatás|Eszköz|Kiosztás|Terv|Teszt|Hibakeresés|Sikeres|Javítva|Frissítve|Hiba|Várakozás|Válasz|Kész|Fordítás'
 };
 function observed(person){
  const words=(labels[window.TodaI18n.locale]||labels.en).split('|');
  const events=person.items.map(({message})=>message.activity).filter(Boolean);
  const scope=person.activityScope||person.task?.id||events.at(-1)?.scope;
  if(!scope)return;
  const stages=[];
  for(const event of events){
   if(event.scope!==scope)continue;
   const label=words[codes.indexOf(event.action)];
   if(!label||stages.at(-1)?.label===label)continue;
   if(event.action==='reply'&&stages.length)continue;
   stages.push({label,detail:event.detail||label});
  }
  if(!stages.length)return;
  return {id:scope,progress:{stages:stages.slice(-16),step:Math.min(16,stages.length)}};
 }
 function render(person){
  const task=person.task?.progress?.stages?.length?person.task:observed(person);
  const {stages,step}=task?.progress||{};
  const valid=Array.isArray(stages)&&Number.isInteger(step)&&step>=1&&step<=stages.length&&
   stages.every(s=>typeof s?.label==='string'&&s.label.trim());
  const layout=valid?JSON.stringify([prefs.state.skin,person.id,person.art,task.id,task.startedAt,step,stages.length]):null;
  const key=valid?JSON.stringify([layout,stages]):null;
  if(planKey===key)return;
  planKey=key;
  compact.textContent=valid?step+'/'+stages.length+' · '+stages[step-1].label:'';
  // Late summaries should preserve focus and the reader's three-second scroll timer.
  if(valid&&layout===layoutKey){
   stages.forEach((stage,i)=>updateText(list.children[i],stage));
   if(pointed)explain(pointed);
   return;
  }
  layoutKey=layout;
  clearTimeout(returnTimer);
  dismiss();
  current=null;
  rail.hidden=compact.hidden=!valid;
  list.replaceChildren();
  if(!valid)return;
  const [start,middleColor,end]=prefs.colors(person.art);
  for(const [name,value] of Object.entries({start,middle:middleColor,end}))
   rail.style.setProperty('--stage-'+name,value);
  // Keep visual, keyboard and screen reader order aligned with the task plan.
  const items=document.createDocumentFragment();
  for(const [i,stage] of stages.entries()){
   const item=document.createElement('li'),marker=document.createElement('span');
   const title=document.createElement('span');
   item.tabIndex=i+1===step?0:-1;
   item.dataset.phase=i+1<step?'done':i+1===step?'current':'next';
   title.className='stage-name';title.dir='auto';
   marker.className='stage-marker';marker.setAttribute('aria-hidden','true');
   if(i+1===step){
    current=item;
    item.setAttribute('aria-current','step');
    marker.append(captains.avatar(null,28,person));
   }
   item.append(title,marker);
   updateText(item,stage);
   items.append(item);
  }
  list.append(items);
  recenter();
 }
 return {render,recenter};
};
