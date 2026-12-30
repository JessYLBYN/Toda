// The task owns the step number. Scrolling only changes which steps can be seen.
window.TodaTaskProgress = function ({captains,prefs}) {
 const rail=document.getElementById('taskProgress'),compact=document.getElementById('compactStage');
 const list=rail.querySelector('.stage-list'),tip=rail.querySelector('.stage-tip');
 const reduced=matchMedia('(prefers-reduced-motion:reduce)');
 let current,planKey,layoutKey,returnTimer,hoverTimer,pointed,returning=false;

 // Compact speech and hover text. Node titles and explanations still come from the agent.
 const reviewCopy={
  en:'Review origin|Reviewing|Awaiting confirmation|Rechecking|Main task paused|Needs review|Verified|Review result',
  'zh-Hans':'补查起点|补查中|等待确认|复核中|主线暂停|待复核|已复核|补查结论',
  'zh-Hant':'補查起點|補查中|等待確認|複核中|主線暫停|待複核|已複核|補查結論',
  ja:'見直しの起点|調査中|確認待ち|再確認中|本作業を一時停止|要再確認|確認済み|見直しの結果',
  ko:'검토 시작점|검토 중|확인 대기|재확인 중|주 작업 일시 중지|재확인 필요|확인 완료|검토 결과',
  fr:'Point de départ|Vérification|Confirmation requise|Nouvelle vérification|Tâche en pause|À vérifier|Vérifié|Résultat',
  de:'Ausgangspunkt|Prüfung läuft|Bestätigung ausstehend|Erneute Prüfung|Hauptaufgabe pausiert|Zu prüfen|Geprüft|Prüfergebnis',
  es:'Origen de revisión|Revisando|Esperando confirmación|Verificando|Tarea principal en pausa|Por verificar|Verificado|Resultado',
  'pt-BR':'Início da revisão|Revisando|Aguardando confirmação|Verificando|Tarefa principal pausada|A verificar|Verificado|Resultado',
  it:'Inizio revisione|Revisione|In attesa di conferma|Nuova verifica|Attività in pausa|Da verificare|Verificato|Esito',
  nl:'Start van controle|Controleren|Wacht op bevestiging|Opnieuw controleren|Hoofdtaak gepauzeerd|Te controleren|Gecontroleerd|Resultaat',
  ru:'Начало проверки|Проверка|Ожидание подтверждения|Перепроверка|Основная задача на паузе|Нужно проверить|Проверено|Итог проверки',
  uk:'Початок перевірки|Перевірка|Очікування підтвердження|Повторна перевірка|Основне завдання на паузі|Потребує перевірки|Перевірено|Результат',
  pl:'Początek kontroli|Sprawdzanie|Oczekiwanie na potwierdzenie|Ponowna kontrola|Zadanie wstrzymane|Do sprawdzenia|Sprawdzono|Wynik',
  tr:'İnceleme başlangıcı|İnceleniyor|Onay bekliyor|Yeniden kontrol ediliyor|Ana görev duraklatıldı|Kontrol gerekli|Doğrulandı|Sonuç',
  ar:'بداية المراجعة|جارٍ التدقيق|بانتظار التأكيد|جارٍ التحقق مجددًا|المهمة الرئيسية متوقفة مؤقتًا|بحاجة إلى مراجعة|تم التحقق|نتيجة المراجعة',
  he:'תחילת הבדיקה|בבדיקה|ממתין לאישור|בדיקה חוזרת|המשימה הראשית מושהית|נדרשת בדיקה|אומת|תוצאת הבדיקה',
  fa:'آغاز بازبینی|در حال بررسی|در انتظار تأیید|بررسی دوباره|کار اصلی متوقف است|نیاز به بررسی|تأیید شد|نتیجه بازبینی',
  hi:'समीक्षा आरंभ|समीक्षा जारी|पुष्टि की प्रतीक्षा|फिर से जाँच|मुख्य कार्य रुका है|जाँच बाकी|जाँच पूरी|समीक्षा परिणाम',
  bn:'পর্যালোচনার শুরু|পর্যালোচনা চলছে|নিশ্চিতকরণের অপেক্ষা|পুনরায় যাচাই|মূল কাজ স্থগিত|যাচাই বাকি|যাচাই হয়েছে|ফলাফল',
  id:'Awal tinjauan|Meninjau|Menunggu konfirmasi|Memeriksa ulang|Tugas utama dijeda|Perlu diperiksa|Terverifikasi|Hasil tinjauan',
  vi:'Điểm bắt đầu|Đang rà soát|Chờ xác nhận|Đang kiểm tra lại|Tạm dừng việc chính|Cần kiểm tra|Đã xác minh|Kết quả',
  th:'จุดเริ่มตรวจสอบ|กำลังตรวจสอบ|รอยืนยัน|กำลังตรวจซ้ำ|พักงานหลัก|รอตรวจสอบ|ตรวจแล้ว|ผลการตรวจสอบ',
  ms:'Mula semakan|Menyemak|Menunggu pengesahan|Menyemak semula|Tugas utama dijeda|Perlu disemak|Disahkan|Hasil semakan',
  fil:'Simula ng pagsusuri|Sinusuri|Naghihintay ng kumpirmasyon|Muling sinusuri|Nakahinto ang pangunahing gawain|Susuriin|Nasuri na|Resulta',
  sv:'Startpunkt|Granskar|Väntar på bekräftelse|Kontrollerar igen|Huvuduppgiften pausad|Ska granskas|Verifierad|Resultat',
  da:'Startpunkt|Gennemgår|Afventer bekræftelse|Kontrollerer igen|Hovedopgave sat på pause|Skal kontrolleres|Bekræftet|Resultat',
  nb:'Startpunkt|Gjennomgang|Venter på bekreftelse|Sjekker igjen|Hovedoppgave satt på pause|Må sjekkes|Bekreftet|Resultat',
  fi:'Tarkistuksen alku|Tarkistus|Odottaa vahvistusta|Uusi tarkistus|Päätehtävä tauolla|Tarkistettava|Vahvistettu|Tulos',
  cs:'Začátek kontroly|Kontrola|Čeká na potvrzení|Opakovaná kontrola|Hlavní úkol pozastaven|Ke kontrole|Ověřeno|Výsledek',
  el:'Αρχή ελέγχου|Έλεγχος|Αναμονή επιβεβαίωσης|Επανέλεγχος|Κύρια εργασία σε παύση|Για έλεγχο|Επαληθεύτηκε|Αποτέλεσμα',
  ro:'Începutul verificării|Se verifică|Se așteaptă confirmarea|Se reverifică|Sarcină principală întreruptă|De verificat|Verificat|Rezultat',
  hu:'Ellenőrzés kezdete|Ellenőrzés|Megerősítésre vár|Újraellenőrzés|Fő feladat szünetel|Ellenőrizendő|Ellenőrizve|Eredmény'
 };
 const phaseCopy={
  en:'Stage|Subtask|Subtask result','zh-Hans':'阶段|支线|支线结论','zh-Hant':'階段|支線|支線結論',
  ja:'段階|サブタスク|サブタスクの結果',ko:'단계|하위 작업|하위 작업 결과',fr:'Étape|Sous-tâche|Résultat de la sous-tâche',
  de:'Phase|Teilaufgabe|Teilergebnis',es:'Etapa|Subtarea|Resultado de la subtarea','pt-BR':'Etapa|Subtarefa|Resultado da subtarefa',
  it:'Fase|Sottoattività|Risultato parziale',nl:'Fase|Deeltaak|Deelresultaat',ru:'Этап|Подзадача|Итог подзадачи',
  uk:'Етап|Підзавдання|Результат підзавдання',pl:'Etap|Podzadanie|Wynik podzadania',tr:'Aşama|Alt görev|Alt görev sonucu',
  ar:'المرحلة|مهمة فرعية|نتيجة المهمة الفرعية',he:'שלב|משימת משנה|תוצאת משימת המשנה',fa:'مرحله|زیرکار|نتیجهٔ زیرکار',
  hi:'चरण|उपकार्य|उपकार्य का परिणाम',bn:'ধাপ|উপকাজ|উপকাজের ফলাফল',id:'Tahap|Subtugas|Hasil subtugas',
  vi:'Giai đoạn|Việc phụ|Kết quả việc phụ',th:'ขั้นตอน|งานย่อย|ผลงานย่อย',ms:'Fasa|Subtugas|Hasil subtugas',
  fil:'Yugto|Subtask|Resulta ng subtask',sv:'Fas|Deluppgift|Delresultat',da:'Fase|Delopgave|Delresultat',
  nb:'Fase|Deloppgave|Delresultat',fi:'Vaihe|Alitehtävä|Alitehtävän tulos',cs:'Fáze|Dílčí úkol|Výsledek dílčího úkolu',
  el:'Στάδιο|Υποεργασία|Αποτέλεσμα υποεργασίας',ro:'Etapă|Subactivitate|Rezultat parțial',hu:'Szakasz|Részfeladat|Részeredmény'
 };
 let reviewWords,phaseWords;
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
  const abbreviated=!name.clientWidth||name.scrollWidth>name.clientWidth||name.scrollHeight>name.clientHeight;
  tip.replaceChildren(body);
  if(abbreviated&&title.textContent!==body.textContent)tip.prepend(title);
  const note=item.dataset.reviewNote,result=item.dataset.reviewResult;
  if(note||result){
   const status=document.createElement('small');
   status.dir='auto';
   status.textContent=result?(item.hasAttribute('data-task-result')?phaseWords[2]:reviewWords[7]):note;
   if(result){
    const summary=document.createElement('span');
    summary.textContent=result;
    summary.dir='auto';
    tip.append(status,summary);
   }else tip.prepend(status);
  }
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

 // Keep the primary track straight. The second track forks at the actual
 // historical step even if several unrelated milestones lie between the two.
 function drawBranch({anchor,returnStep,kind}){
  const local=kind==='task';
  const origin=list.children[anchor-1],span=local?[...list.children].indexOf(current)+1-anchor:returnStep-anchor;
  const height=span*52,svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.classList.add('review-path');
  svg.setAttribute('viewBox','0 0 49 '+height);
  svg.setAttribute('preserveAspectRatio','none');
  svg.setAttribute('aria-hidden','true');
  svg.style.height=(span*100)+'%';
  function line(d){
   const path=document.createElementNS(svg.namespaceURI,'path');
   path.setAttribute('d',d);
   svg.append(path);
  }
  line('M34.5 0 C34.5 20 15.5 12 15.5 36 V'+(local?height:height-52));
  origin.prepend(svg);
  if(local)return;
  line('M15.5 '+(height-52)+' V'+(height-36)+' C15.5 '+(height-12)+' 34.5 '+(height-20)+' 34.5 '+height);
  for(let i=anchor;i<returnStep-1;i++)list.children[i].setAttribute('data-along-review','');
 }
 function updateText(item,{label,detail,review,reviewOrigin,reviewState,reviewResult,taskResult},branch){
  const status=reviewOrigin?0:({paused:4,pending:5,reviewed:6})[reviewState];
  let note=reviewWords[status];
  if(reviewOrigin&&branch?.kind==='task')note=phaseWords[0];
  if(review&&branch?.kind==='task')note=phaseWords[1];
  if(review&&branch&&item.hasAttribute('aria-current'))note=branch.title+' · '+branch.route;
  if(note)item.dataset.reviewNote=note;
  else delete item.dataset.reviewNote;
  const result=reviewResult||taskResult;
  item.toggleAttribute('data-task-result',!!taskResult&&!reviewResult);
  if(!note&&typeof result==='string'&&result)item.dataset.reviewResult=result;
  else delete item.dataset.reviewResult;
  if(note||result)item.setAttribute('aria-description',note||(reviewResult?reviewWords[7]:phaseWords[2])+' · '+result);
  else item.removeAttribute('aria-description');
  item.toggleAttribute('data-review',!!review);
  item.toggleAttribute('data-review-origin',!!reviewOrigin);
  if(reviewState)item.dataset.reviewState=reviewState;
  else delete item.dataset.reviewState;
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
  const task=person.task?.progressHidden?null:person.task?.progress?.stages?.length?person.task:observed(person);
  const {stages,step,main}=task?.progress||{};
  const valid=Array.isArray(stages)&&Number.isInteger(step)&&step>=1&&step<=stages.length&&
   stages.every(s=>typeof s?.label==='string'&&s.label.trim());
  const locale=window.TodaI18n.locale,review=task?.progress?.branch;
  reviewWords=(reviewCopy[locale]||reviewCopy.en).split('|');
  phaseWords=(phaseCopy[locale]||phaseCopy.en).split('|');
  let branch=null;
  const local=review?.kind==='task';
  if(valid&&review&&Number.isInteger(review.anchor)&&review.anchor>0&&review.anchor<step&&
     review.returnStep===(local?review.anchor:step+1)&&stages[review.anchor-1].reviewOrigin&&
     stages[step-1].review&&stages[review.returnStep-1]?.reviewState==='paused'){
   const pending=stages.filter(s=>s.reviewState==='pending').length;
   const checked=stages.filter(s=>s.reviewState==='reviewed').length;
   const title=review.phase==='waiting'?reviewWords[2]:review.phase==='rework'?
    (checked?reviewWords[6]:reviewWords[3])+' '+checked+'/'+(checked+pending):local?phaseWords[1]:reviewWords[1];
   const route=local?stages[review.anchor-1].label:stages[review.anchor-1].label+' → '+stages[step].label;
   branch={...review,title,route};
  }
  const layout=valid?JSON.stringify([prefs.state.skin,person.id,person.art,task.id,task.startedAt,step,stages.length,branch?.anchor,branch?.kind,main]):null;
  const key=valid?JSON.stringify([layout,stages,locale,branch?.phase]):null;
  if(planKey===key)return;
  planKey=key;
  // Keep the main stage visible during a detour. Row counts can change as the plan evolves.
  compact.toggleAttribute('data-main',valid&&!!main);
  compact.textContent=valid?stages[(branch?.returnStep||step)-1].label:'';
  if(branch)rail.dataset.branch=branch.phase;
  else delete rail.dataset.branch;
  // Late summaries should preserve focus and the reader's three-second scroll timer.
  if(valid&&layout===layoutKey){
   stages.forEach((stage,i)=>updateText(list.children[i],stage,branch));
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
   item.dataset.phase=local&&stage.reviewState==='paused'?'paused':i+1<step?'done':i+1===step?'current':'next';
   title.className='stage-name';title.dir='auto';
   marker.className='stage-marker';marker.setAttribute('aria-hidden','true');
   if(i+1===step){
    current=item;
    item.setAttribute('aria-current','step');
    marker.append(captains.avatar(null,28,person));
   }
   item.append(title,marker);
   updateText(item,stage,branch);
   items.append(item);
  }
  list.append(items);
  if(branch)drawBranch(branch);
  recenter();
 }
 return {render,recenter};
};
