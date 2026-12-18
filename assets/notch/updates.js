// The local service owns the release source and version comparison. File demos stay offline.
(() => {
 const copy={
  en:'Software Update|Check for updates|Checking…|Up to date|Update to|Check failed · Retry|No update source',
  'zh-Hans':'软件更新|检查更新|正在检查…|已是最新版本|更新至|检查失败，重试|未配置更新源',
  'zh-Hant':'軟體更新|檢查更新|正在檢查…|已是最新版本|更新至|檢查失敗，重試|未設定更新來源',
  ja:'ソフトウェアアップデート|更新を確認|確認中…|最新です|アップデート|確認失敗・再試行|更新元が未設定です',
  ko:'소프트웨어 업데이트|업데이트 확인|확인 중…|최신 버전입니다|업데이트|확인 실패 · 다시 시도|업데이트 소스 없음',
  fr:'Mise à jour logicielle|Rechercher une mise à jour|Recherche…|À jour|Passer à|Échec · Réessayer|Aucune source',
  de:'Softwareupdate|Nach Updates suchen|Suche läuft…|Aktuell|Update auf|Fehler · Erneut prüfen|Keine Updatequelle',
  es:'Actualización de software|Buscar actualizaciones|Buscando…|Al día|Actualizar a|Error · Reintentar|Sin fuente de actualización',
  'pt-BR':'Atualização de software|Buscar atualizações|Buscando…|Em dia|Atualizar para|Falha · Tentar de novo|Sem fonte de atualização',
  it:'Aggiornamento software|Cerca aggiornamenti|Ricerca…|Aggiornato|Aggiorna a|Errore · Riprova|Origine non configurata',
  nl:'Software-update|Zoek naar updates|Zoeken…|Up-to-date|Bijwerken naar|Mislukt · Opnieuw|Geen updatebron',
  ru:'Обновление ПО|Проверить обновления|Проверка…|Актуальная версия|Обновить до|Ошибка · Повторить|Нет источника обновлений',
  uk:'Оновлення ПЗ|Перевірити оновлення|Перевірка…|Актуальна версія|Оновити до|Помилка · Повторити|Немає джерела оновлень',
  pl:'Aktualizacja oprogramowania|Sprawdź aktualizacje|Sprawdzanie…|Wersja aktualna|Zaktualizuj do|Błąd · Ponów|Brak źródła aktualizacji',
  tr:'Yazılım güncelleme|Güncellemeleri denetle|Denetleniyor…|Güncel|Güncelle|Hata · Yeniden dene|Güncelleme kaynağı yok',
  ar:'تحديث البرنامج|التحقق من التحديثات|جارٍ التحقق…|البرنامج محدّث|تحديث إلى|فشل التحقق · إعادة المحاولة|لا يوجد مصدر للتحديثات',
  he:'עדכון תוכנה|בדיקת עדכונים|מתבצעת בדיקה…|הגרסה עדכנית|עדכון לגרסה|הבדיקה נכשלה · ניסיון חוזר|אין מקור לעדכונים',
  fa:'به‌روزرسانی نرم‌افزار|بررسی به‌روزرسانی‌ها|در حال بررسی…|به‌روز است|به‌روزرسانی به|خطا · تلاش دوباره|منبع به‌روزرسانی تنظیم نشده',
  hi:'सॉफ़्टवेयर अपडेट|अपडेट जाँचें|जाँच जारी है…|नवीनतम संस्करण|अपडेट करें|जाँच विफल · फिर कोशिश करें|अपडेट स्रोत सेट नहीं है',
  bn:'সফটওয়্যার আপডেট|আপডেট দেখুন|পরীক্ষা চলছে…|সর্বশেষ সংস্করণ|আপডেট করুন|ব্যর্থ · আবার চেষ্টা করুন|আপডেটের উৎস নেই',
  id:'Pembaruan perangkat lunak|Periksa pembaruan|Memeriksa…|Sudah terbaru|Perbarui ke|Gagal · Coba lagi|Sumber belum diatur',
  vi:'Cập nhật phần mềm|Kiểm tra cập nhật|Đang kiểm tra…|Đã cập nhật|Cập nhật lên|Lỗi · Thử lại|Chưa đặt nguồn cập nhật',
  th:'รายการอัปเดตซอฟต์แวร์|ตรวจหาการอัปเดต|กำลังตรวจสอบ…|เป็นเวอร์ชันล่าสุดแล้ว|อัปเดตเป็น|ตรวจสอบไม่สำเร็จ · ลองอีกครั้ง|ยังไม่ตั้งค่าแหล่งอัปเดต',
  ms:'Kemas kini perisian|Semak kemas kini|Menyemak…|Versi terkini|Kemas kini ke|Gagal · Cuba lagi|Tiada sumber kemas kini',
  fil:'Update ng software|Tingnan kung may update|Sinusuri…|Pinakabago na|Mag-update sa|Nabigo · Subukang muli|Walang source ng update',
  sv:'Programuppdatering|Sök efter uppdateringar|Söker…|Senaste versionen|Uppdatera till|Fel · Försök igen|Ingen uppdateringskälla',
  da:'Softwareopdatering|Søg efter opdateringer|Søger…|Ajour|Opdater til|Fejl · Prøv igen|Ingen opdateringskilde',
  nb:'Programvareoppdatering|Se etter oppdateringer|Søker…|Oppdatert|Oppdater til|Feil · Prøv igjen|Ingen oppdateringskilde',
  fi:'Ohjelmistopäivitys|Tarkista päivitykset|Tarkistetaan…|Ajan tasalla|Päivitä versioon|Virhe · Yritä uudelleen|Ei päivityslähdettä',
  cs:'Aktualizace softwaru|Vyhledat aktualizace|Vyhledávání…|Aktuální verze|Aktualizovat na|Chyba · Opakovat|Chybí zdroj aktualizací',
  el:'Ενημέρωση λογισμικού|Έλεγχος ενημερώσεων|Έλεγχος…|Ενημερωμένο|Ενημέρωση σε|Αποτυχία · Δοκιμή ξανά|Δεν ορίστηκε πηγή',
  ro:'Actualizare software|Caută actualizări|Se verifică…|La zi|Actualizează la|Eroare · Reîncearcă|Sursă neconfigurată',
  hu:'Szoftverfrissítés|Frissítések keresése|Keresés…|Naprakész|Frissítés erre|Hiba · Újra|Nincs frissítési forrás'
 };
 const get=id=>document.getElementById(id);
 const button=get('softwareUpdate'),route=[get('openSettings'),get('generalTab'),button];
 const live=!!window.notchChat;
 let info={},busy=false,confirmed=false,reset,timer,next=0;
 function draw(){
  const [label,check,checking,current,update,retry,missing]=(copy[TodaI18n.locale]||copy.en).split('|');
  const available=!!info.url;
  const action=update+' \u2066v'+info.latest+'\u2069';
  get('updateLabel').textContent=label;
  get('installedVersion').textContent=info.current?'v'+info.current:'';
  button.title=available?info.notes:'';
  const status=get('updateStatus');
  status.textContent=!live?TodaI18n.strings.demo:available?action:busy?checking:
   info.status==='unconfigured'?missing:info.status==='unavailable'?retry:confirmed?current:check;
  get('releaseArrow').toggleAttribute('hidden',!available);
  button.disabled=!live||info.status==='unconfigured'||(busy&&!available);
  for(const node of route){
   node.toggleAttribute('data-update',available);
   if(node!==button){
    if(available)node.setAttribute('aria-description',label+' · '+action);
    else node.removeAttribute('aria-description');
   }
  }
 }
 async function refresh(manual=false){
  if(!live||busy||(!manual&&(document.hidden||Date.now()<next)))return;
  clearTimeout(timer);busy=true;confirmed=false;clearTimeout(reset);draw();
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),9000);
  try{
   const response=await fetch('/updates.json',{cache:'no-store',redirect:'error',signal:controller.signal,
    headers:{'X-Toda-Update':manual?'refresh':'check'}});
   if(!response.ok)throw Error();
   const data=await response.json();
   if(!['available','current','unavailable','unconfigured'].includes(data?.status))throw Error();
   if(data.url||data.status==='available'){
    const base='https://github.com/JessYLBYN/Toda/releases/download/v';
    if(typeof data.latest!=='string'||!/^(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/.test(data.latest)||
     data.url!==base+data.latest+'/Toda-v'+data.latest+(window.todaWindows?'-Windows-x64.msi':Array.isArray(window.todaScreen)?'-macOS.pkg':'.zip')||typeof data.notes!=='string'||
     !['available','unavailable'].includes(data.status))throw Error();
   }
   info=data;
   if(manual&&data.status==='current'){
    confirmed=true;
    reset=setTimeout(()=>{confirmed=false;draw()},5000);
   }
  }catch{
   info={...info,status:'unavailable',nextCheck:900};
  }finally{
   clearTimeout(timeout);busy=false;draw();
   const limit=info.status==='unavailable'?900:21600;
   const delay=(Number.isInteger(info.nextCheck)&&info.nextCheck>0?Math.min(limit,info.nextCheck):limit)*1000;
   next=Date.now()+delay;
   timer=setTimeout(()=>{next=0;refresh()},delay);
  }
 }
 button.onclick=()=>{
  if(info.url)window.open(info.url,'_blank','noopener,noreferrer');
  else refresh(true);
 };
 window.addEventListener('toda:preference',e=>{if(e.detail==='language')draw()});
 draw();
 if(live){
  refresh();
  document.addEventListener('visibilitychange',()=>refresh());
 }
})();
