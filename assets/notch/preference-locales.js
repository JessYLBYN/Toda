// Skin names and product names stay independent of the interface language.
(() => {
 const keys='name settings back skins classic christmas language system agents notifications confirm quiet authorize today input output hourly models peak'.split(' ');
 const rows={
  en:'English|Settings|Back|Captain skins|Classic|Christmas|Language|System default|Agent connections|Notifications|Confirmation requests|Quiet task updates|Allow system notifications|Today|Input|Output|Tokens by hour|By model|Peak',
  'zh-Hans':'简体中文|设置|返回|小队长皮肤|经典人像|圣诞人像|语言|跟随系统|智能体接入|通知|需要确认时提醒我|任务状态变化时显示小圆点|允许系统通知|今天|输入|输出|分时用量|模型占比|峰值',
  'zh-Hant':'繁體中文|設定|返回|小隊長造型|經典人像|聖誕人像|語言|跟隨系統|連接智慧代理|通知|需要確認時提醒我|任務狀態變更時顯示小圓點|允許系統通知|今天|輸入|輸出|分時用量|模型佔比|峰值',
  ja:'日本語|設定|戻る|キャプテンのスキン|クラシック|クリスマス|言語|システムに従う|エージェント接続|通知|確認が必要なときに通知|状態が変わったらドットを表示|システム通知を許可|今日|入力|出力|時間別の使用量|モデル別|ピーク',
  ko:'한국어|설정|뒤로|대장 스킨|클래식|크리스마스|언어|시스템 기본값|에이전트 연결|알림|확인 요청 알림|상태 변경 시 점 표시|시스템 알림 허용|오늘|입력|출력|시간별 사용량|모델별|최고',
  fr:'Français|Réglages|Retour|Apparence des capitaines|Classique|Noël|Langue|Langue du système|Agents connectés|Notifications|Demandes de confirmation|Point discret en cas de changement|Autoriser les notifications système|Aujourd’hui|Entrée|Sortie|Utilisation horaire|Par modèle|Pic',
  de:'Deutsch|Einstellungen|Zurück|Kapitänsdesigns|Klassisch|Weihnachten|Sprache|Systemsprache|Agenten verbinden|Mitteilungen|Bestätigungsanfragen|Punkt bei Statusänderung|Systemmitteilungen erlauben|Heute|Eingabe|Ausgabe|Stündliche Nutzung|Nach Modell|Spitze',
  es:'Español|Ajustes|Volver|Aspecto de los capitanes|Clásico|Navidad|Idioma|Del sistema|Conexiones de agentes|Notificaciones|Solicitudes de confirmación|Punto al cambiar el estado|Permitir notificaciones del sistema|Hoy|Entrada|Salida|Uso por hora|Por modelo|Pico',
  'pt-BR':'Português (Brasil)|Ajustes|Voltar|Visual dos capitães|Clássico|Natal|Idioma|Padrão do sistema|Conexões de agentes|Notificações|Pedidos de confirmação|Ponto ao mudar de status|Permitir notificações do sistema|Hoje|Entrada|Saída|Uso por hora|Por modelo|Pico',
  it:'Italiano|Impostazioni|Indietro|Aspetto dei capitani|Classico|Natale|Lingua|Lingua di sistema|Connessioni degli agenti|Notifiche|Richieste di conferma|Punto al cambio di stato|Consenti notifiche di sistema|Oggi|Input|Output|Utilizzo orario|Per modello|Picco',
  nl:'Nederlands|Instellingen|Terug|Uiterlijk van de kapiteins|Klassiek|Kerst|Taal|Systeemtaal|Agenten koppelen|Meldingen|Bevestigingsverzoeken|Stip bij statuswijzigingen|Systeemmeldingen toestaan|Vandaag|Invoer|Uitvoer|Gebruik per uur|Per model|Piek',
  ru:'Русский|Настройки|Назад|Облики капитанов|Классика|Рождество|Язык|Как в системе|Подключение агентов|Уведомления|Запросы подтверждения|Точка при смене статуса|Разрешить системные уведомления|Сегодня|Ввод|Вывод|По часам|По моделям|Пик',
  uk:'Українська|Налаштування|Назад|Образи капітанів|Класика|Різдво|Мова|Як у системі|Підключення агентів|Сповіщення|Запити на підтвердження|Крапка при зміні стану|Дозволити системні сповіщення|Сьогодні|Ввід|Вивід|За годинами|За моделями|Пік',
  pl:'Polski|Ustawienia|Wstecz|Wygląd kapitanów|Klasyczny|Świąteczny|Język|Systemowy|Połączenia agentów|Powiadomienia|Prośby o potwierdzenie|Kropka przy zmianie stanu|Zezwól na powiadomienia systemowe|Dzisiaj|Wejście|Wyjście|Według godzin|Według modeli|Szczyt',
  tr:'Türkçe|Ayarlar|Geri|Kaptan görünümleri|Klasik|Noel|Dil|Sistem dili|Aracı bağlantıları|Bildirimler|Onay istekleri|Durum değişiminde nokta göster|Sistem bildirimlerine izin ver|Bugün|Giriş|Çıkış|Saatlik kullanım|Modele göre|Zirve',
  ar:'العربية|الإعدادات|رجوع|مظهر القادة|كلاسيكي|الميلاد|اللغة|لغة النظام|ربط الوكلاء|الإشعارات|طلبات التأكيد|نقطة عند تغيّر الحالة|السماح بإشعارات النظام|اليوم|الإدخال|الإخراج|الاستخدام بالساعة|حسب النموذج|الذروة',
  he:'עברית|הגדרות|חזרה|מראה הקפטנים|קלאסי|חג המולד|שפה|שפת המערכת|חיבור סוכנים|התראות|בקשות אישור|נקודה בעת שינוי מצב|אישור התראות מערכת|היום|קלט|פלט|שימוש לפי שעה|לפי מודל|שיא',
  fa:'فارسی|تنظیمات|بازگشت|ظاهر کاپیتان‌ها|کلاسیک|کریسمس|زبان|زبان سیستم|اتصال عامل‌ها|اعلان‌ها|درخواست‌های تأیید|نقطه هنگام تغییر وضعیت|اجازهٔ اعلان‌های سیستم|امروز|ورودی|خروجی|مصرف ساعتی|بر اساس مدل|اوج',
  hi:'हिन्दी|सेटिंग्स|वापस|कप्तान की स्किन|क्लासिक|क्रिसमस|भाषा|सिस्टम की भाषा|एजेंट कनेक्शन|सूचनाएँ|पुष्टि के अनुरोध|स्थिति बदलने पर बिंदु दिखाएँ|सिस्टम सूचनाओं की अनुमति दें|आज|इनपुट|आउटपुट|प्रति घंटा उपयोग|मॉडल के अनुसार|अधिकतम',
  bn:'বাংলা|সেটিংস|ফিরুন|ক্যাপ্টেনের চেহারা|ক্লাসিক|বড়দিন|ভাষা|সিস্টেমের ভাষা|এজেন্ট সংযোগ|বিজ্ঞপ্তি|নিশ্চিত করার অনুরোধ|অবস্থা বদলালে বিন্দু দেখান|সিস্টেম বিজ্ঞপ্তির অনুমতি দিন|আজ|ইনপুট|আউটপুট|ঘণ্টাভিত্তিক ব্যবহার|মডেল অনুযায়ী|সর্বোচ্চ',
  id:'Bahasa Indonesia|Pengaturan|Kembali|Tampilan kapten|Klasik|Natal|Bahasa|Ikuti sistem|Koneksi agen|Notifikasi|Permintaan konfirmasi|Titik saat status berubah|Izinkan notifikasi sistem|Hari ini|Input|Output|Pemakaian per jam|Per model|Puncak',
  vi:'Tiếng Việt|Cài đặt|Quay lại|Diện mạo đội trưởng|Cổ điển|Giáng sinh|Ngôn ngữ|Theo hệ thống|Kết nối tác nhân|Thông báo|Yêu cầu xác nhận|Dấu chấm khi đổi trạng thái|Cho phép thông báo hệ thống|Hôm nay|Đầu vào|Đầu ra|Theo giờ|Theo mô hình|Đỉnh',
  th:'ไทย|การตั้งค่า|กลับ|สกินหัวหน้าทีม|คลาสสิก|คริสต์มาส|ภาษา|ตามระบบ|การเชื่อมต่อเอเจนต์|การแจ้งเตือน|คำขอยืนยัน|แสดงจุดเมื่อสถานะเปลี่ยน|อนุญาตการแจ้งเตือนระบบ|วันนี้|อินพุต|เอาต์พุต|รายชั่วโมง|ตามโมเดล|สูงสุด',
  ms:'Bahasa Melayu|Tetapan|Kembali|Gaya kapten|Klasik|Krismas|Bahasa|Ikut sistem|Sambungan ejen|Pemberitahuan|Permintaan pengesahan|Titik apabila status berubah|Benarkan pemberitahuan sistem|Hari ini|Input|Output|Setiap jam|Mengikut model|Puncak',
  fil:'Filipino|Mga setting|Bumalik|Hitsura ng mga kapitan|Klasiko|Pasko|Wika|Wika ng system|Mga koneksyon ng agent|Mga abiso|Mga kahilingan sa pagkumpirma|Tuldok kapag nagbago ang status|Payagan ang mga abiso ng system|Ngayon|Input|Output|Bawat oras|Ayon sa modelo|Rurok',
  sv:'Svenska|Inställningar|Tillbaka|Kaptensutseenden|Klassisk|Jul|Språk|Systemspråk|Anslut agenter|Notiser|Bekräftelseförfrågningar|Punkt vid statusändring|Tillåt systemnotiser|I dag|Indata|Utdata|Per timme|Per modell|Topp',
  da:'Dansk|Indstillinger|Tilbage|Kaptajnernes udseende|Klassisk|Jul|Sprog|Systemsprog|Forbind agenter|Notifikationer|Bekræftelsesanmodninger|Prik ved statusændring|Tillad systemnotifikationer|I dag|Input|Output|Timeforbrug|Efter model|Top',
  nb:'Norsk bokmål|Innstillinger|Tilbake|Kapteinenes utseende|Klassisk|Jul|Språk|Systemspråk|Koble til agenter|Varsler|Bekreftelsesforespørsler|Prikk ved statusendring|Tillat systemvarsler|I dag|Inndata|Utdata|Per time|Per modell|Topp',
  fi:'Suomi|Asetukset|Takaisin|Kapteenien ulkoasut|Klassinen|Joulu|Kieli|Järjestelmän kieli|Yhdistä agentteja|Ilmoitukset|Vahvistuspyynnöt|Piste tilan muuttuessa|Salli järjestelmän ilmoitukset|Tänään|Syöte|Tuloste|Tunneittain|Malleittain|Huippu',
  cs:'Čeština|Nastavení|Zpět|Vzhled kapitánů|Klasický|Vánoční|Jazyk|Jazyk systému|Připojení agentů|Oznámení|Žádosti o potvrzení|Tečka při změně stavu|Povolit systémová oznámení|Dnes|Vstup|Výstup|Po hodinách|Podle modelu|Maximum',
  el:'Ελληνικά|Ρυθμίσεις|Πίσω|Εμφάνιση αρχηγών|Κλασικό|Χριστούγεννα|Γλώσσα|Γλώσσα συστήματος|Σύνδεση πρακτόρων|Ειδοποιήσεις|Αιτήματα επιβεβαίωσης|Κουκκίδα σε αλλαγή κατάστασης|Να επιτρέπονται ειδοποιήσεις συστήματος|Σήμερα|Είσοδος|Έξοδος|Ανά ώρα|Ανά μοντέλο|Αιχμή',
  ro:'Română|Configurări|Înapoi|Aspectul căpitanilor|Clasic|Crăciun|Limbă|Limba sistemului|Conexiuni agenți|Notificări|Cereri de confirmare|Punct la schimbarea stării|Permite notificările de sistem|Azi|Intrare|Ieșire|Pe ore|După model|Vârf',
  hu:'Magyar|Beállítások|Vissza|Kapitányok kinézete|Klasszikus|Karácsonyi|Nyelv|Rendszer nyelve|Ügynökök kapcsolatai|Értesítések|Jóváhagyási kérések|Pont állapotváltozáskor|Rendszerértesítések engedélyezése|Ma|Bemenet|Kimenet|Óránként|Modellenként|Csúcs'
 };
 const catalog={};
 for(const [code,row] of Object.entries(rows)){
  const values=row.split('|');
  catalog[code]=Object.fromEntries(keys.map((key,i)=>[key,values[i]]));
 }
 window.TodaI18n.preferences=catalog;
})();

(() => {
 const keys='byAgent progress save cancel selected preview'.split(' ');
 const rows={
  en:'By agent|Chat updates|Save changes|Cancel|{n} selected|These controls affect the demo only. No local records or permissions are accessed.',
  'zh-Hans':'智能体|聊天进度|保存设置|取消|已选 {n} 个智能体|这里只调整演示数据，不会访问本机记录或更改接入授权。',
  'zh-Hant':'智慧代理|聊天進度|儲存設定|取消|已選 {n} 個|僅調整示範資料，不會存取本機紀錄或變更授權。',
  ja:'エージェント別|進捗通知|変更を保存|キャンセル|{n} 件選択中|デモ専用です。端末の記録へのアクセスや権限の変更はありません。',
  ko:'에이전트별|진행 상황|저장|취소|{n}개 선택|데모에만 적용됩니다. 기기 기록에 접근하거나 권한을 변경하지 않습니다.',
  fr:'Par agent|Progression|Enregistrer|Annuler|Sélectionnés · {n}|Démo uniquement. Aucun accès aux données locales ni modification des autorisations.',
  de:'Nach Agent|Fortschritt|Speichern|Abbrechen|{n} ausgewählt|Nur für die Demo. Kein Zugriff auf lokale Daten und keine Änderung der Berechtigungen.',
  es:'Por agente|Progreso|Guardar|Cancelar|Selección · {n}|Solo para la demo. No se leen registros locales ni se cambian permisos.',
  'pt-BR':'Por agente|Progresso|Salvar|Cancelar|Selecionados · {n}|Apenas para demonstração. Não acessa registros locais nem altera permissões.',
  it:'Per agente|Avanzamento|Salva|Annulla|Selezionati · {n}|Solo per la demo. Nessun accesso ai dati locali o modifica dei permessi.',
  nl:'Per agent|Voortgang|Bewaar|Annuleer|{n} geselecteerd|Alleen voor de demo. Geen toegang tot lokale gegevens of wijziging van rechten.',
  ru:'По агентам|Прогресс|Сохранить|Отмена|Выбрано · {n}|Только для демо. Локальные данные не читаются, права не меняются.',
  uk:'За агентами|Перебіг|Зберегти|Скасувати|Вибрано · {n}|Лише демо. Локальні дані не зчитуються, дозволи не змінюються.',
  pl:'Według agenta|Postęp|Zapisz|Anuluj|Wybrano · {n}|Tylko demo. Bez odczytu danych lokalnych i zmian uprawnień.',
  tr:'Aracıya göre|İlerleme|Kaydet|İptal|{n} seçildi|Yalnızca demo. Yerel kayıtlar okunmaz ve izinler değişmez.',
  ar:'حسب الوكيل|التقدم|حفظ|إلغاء|تم تحديد {n}|للعرض فقط. لا تتم قراءة السجلات المحلية أو تغيير الأذونات.',
  he:'לפי סוכן|התקדמות|שמירה|ביטול|נבחרו {n}|להדגמה בלבד. אין גישה לרשומות מקומיות ואין שינוי הרשאות.',
  fa:'بر اساس عامل|پیشرفت|ذخیره|لغو|{n} انتخاب شده|فقط برای نمایش است. سوابق محلی خوانده نمی‌شوند و مجوزها تغییر نمی‌کنند.',
  hi:'एजेंट के अनुसार|प्रगति|सहेजें|रद्द करें|{n} चुने गए|केवल डेमो। स्थानीय रिकॉर्ड पढ़े नहीं जाते और अनुमतियाँ नहीं बदलतीं।',
  bn:'এজেন্ট অনুযায়ী|অগ্রগতি|সংরক্ষণ|বাতিল|নির্বাচিত {n}|শুধু ডেমো। স্থানীয় রেকর্ড পড়া বা অনুমতি বদলানো হয় না।',
  id:'Per agen|Progres|Simpan|Batal|{n} dipilih|Hanya untuk demo. Catatan lokal tidak dibaca dan izin tidak diubah.',
  vi:'Theo tác nhân|Tiến độ|Lưu|Hủy|Đã chọn {n}|Chỉ dùng cho bản demo. Không đọc dữ liệu cục bộ hoặc thay đổi quyền.',
  th:'ตามเอเจนต์|ความคืบหน้า|บันทึก|ยกเลิก|เลือกแล้ว {n}|ใช้ในการสาธิตเท่านั้น ไม่มีการอ่านบันทึกในเครื่องหรือเปลี่ยนสิทธิ์',
  ms:'Mengikut ejen|Kemajuan|Simpan|Batal|{n} dipilih|Untuk demo sahaja. Rekod tempatan tidak dibaca dan kebenaran tidak diubah.',
  fil:'Ayon sa agent|Progreso|I-save|Kanselahin|{n} napili|Para lang sa demo. Walang binabasang lokal na tala o binabagong pahintulot.',
  sv:'Per agent|Förlopp|Spara|Avbryt|{n} valda|Endast demo. Inga lokala uppgifter läses och inga behörigheter ändras.',
  da:'Pr. agent|Fremskridt|Gem|Annuller|{n} valgt|Kun demo. Der læses ingen lokale data og ændres ingen tilladelser.',
  nb:'Per agent|Fremdrift|Lagre|Avbryt|{n} valgt|Kun demo. Ingen lokale data leses og ingen tillatelser endres.',
  fi:'Agenteittain|Edistyminen|Tallenna|Peruuta|Valittu {n}|Vain esittely. Paikallisia tietoja ei lueta eikä oikeuksia muuteta.',
  cs:'Podle agenta|Průběh|Uložit|Zrušit|Vybráno · {n}|Pouze ukázka. Místní data se nečtou a oprávnění se nemění.',
  el:'Ανά πράκτορα|Πρόοδος|Αποθήκευση|Ακύρωση|Επιλογές · {n}|Μόνο για επίδειξη. Δεν διαβάζονται τοπικά δεδομένα ούτε αλλάζουν δικαιώματα.',
  ro:'După agent|Progres|Salvează|Anulează|Selectați · {n}|Doar pentru demonstrație. Nu se citesc date locale și nu se schimbă permisiuni.',
  hu:'Ügynökönként|Haladás|Mentés|Mégse|{n} kiválasztva|Csak bemutató. Nem olvas helyi adatokat, és nem módosít engedélyeket.'
 };
 for(const [code,row] of Object.entries(rows)){
  const values=row.split('|');
  keys.forEach((key,i)=>window.TodaI18n.preferences[code][key]=values[i]);
 }
})();

// Home and its two sections. The older “Usage” label still names a permission.
(() => {
 const home={
  en:['Home','Task list','Usage details'],
  'zh-Hans':['首页','任务列表','用量详情'],
  'zh-Hant':['首頁','任務清單','用量詳情'],
  ja:['ホーム','タスク一覧','使用量の詳細'],
  ko:['홈','작업 목록','사용량 세부 정보'],
  fr:['Accueil','Liste des tâches','Détail de l’utilisation'],
  de:['Startseite','Aufgabenliste','Nutzungsdetails'],
  es:['Inicio','Lista de tareas','Detalles de uso'],
  'pt-BR':['Início','Lista de tarefas','Detalhes de uso'],
  it:['Home','Elenco attività','Dettagli di utilizzo'],
  nl:['Start','Takenlijst','Gebruiksdetails'],
  ru:['Главная','Список задач','Детали расхода'],
  uk:['Головна','Список завдань','Деталі використання'],
  pl:['Strona główna','Lista zadań','Szczegóły użycia'],
  tr:['Ana sayfa','Görev listesi','Kullanım ayrıntıları'],
  ar:['الرئيسية','قائمة المهام','تفاصيل الاستخدام'],
  he:['דף הבית','רשימת משימות','פרטי השימוש'],
  fa:['خانه','فهرست کارها','جزئیات مصرف'],
  hi:['होम','कार्य सूची','उपयोग का विवरण'],
  bn:['হোম','কাজের তালিকা','ব্যবহারের বিবরণ'],
  id:['Beranda','Daftar tugas','Detail penggunaan'],
  vi:['Trang chủ','Danh sách tác vụ','Chi tiết sử dụng'],
  th:['หน้าหลัก','รายการงาน','รายละเอียดการใช้งาน'],
  ms:['Utama','Senarai tugas','Butiran penggunaan'],
  fil:['Home','Mga gawain','Detalye ng paggamit'],
  sv:['Hem','Uppgiftslista','Användningsdetaljer'],
  da:['Hjem','Opgaveliste','Forbrugsdetaljer'],
  nb:['Hjem','Oppgaveliste','Forbruksdetaljer'],
  fi:['Aloitus','Tehtäväluettelo','Käytön tiedot'],
  cs:['Domů','Seznam úloh','Podrobnosti využití'],
  el:['Αρχική','Λίστα εργασιών','Λεπτομέρειες χρήσης'],
  ro:['Acasă','Lista de sarcini','Detalii de utilizare'],
  hu:['Kezdőlap','Feladatlista','Használati adatok']
 };
 for(const [code,[label,taskList,usageDetails]] of Object.entries(home))
  Object.assign(window.TodaI18n.preferences[code],{home:label,taskList,usageDetails});
})();

(() => {
 const tabs={
  en:['Skins','Layout','General','Top','Bottom','Left','Right','Drag the assistant or click an edge to dock it.'],
  'zh-Hans':['皮肤','排列','通用','上方','下方','左侧','右侧','拖动助手或单击边框，切换停靠位置'],
  'zh-Hant':['外觀','排列','一般','上方','下方','左側','右側','拖曳助手或點選邊框，切換停靠位置'],
  ja:['スキン','配置','一般','上','下','左','右','アシスタントをドラッグするか、移動先の端をクリックします。'],
  ko:['스킨','배치','일반','위','아래','왼쪽','오른쪽','도우미를 드래그하거나 원하는 가장자리를 클릭하세요.'],
  fr:['Thèmes','Disposition','Général','Haut','Bas','Gauche','Droite','Faites glisser l’assistant ou cliquez sur le bord souhaité.'],
  de:['Designs','Anordnung','Allgemein','Oben','Unten','Links','Rechts','Ziehe den Assistenten an den gewünschten Rand oder klicke darauf.'],
  es:['Aspectos','Disposición','General','Arriba','Abajo','Izquierda','Derecha','Arrastra el asistente o haz clic en el borde que prefieras.'],
  'pt-BR':['Temas','Disposição','Geral','Acima','Abaixo','Esquerda','Direita','Arraste o assistente ou clique na borda desejada.'],
  it:['Temi','Disposizione','Generali','Alto','Basso','Sinistra','Destra','Trascina l’assistente o fai clic sul bordo desiderato.'],
  nl:['Thema’s','Indeling','Algemeen','Boven','Onder','Links','Rechts','Sleep de assistent of klik op de gewenste rand.'],
  ru:['Облики','Порядок','Общие','Сверху','Снизу','Слева','Справа','Перетащите помощника или нажмите на нужный край.'],
  uk:['Образи','Порядок','Загальні','Згори','Знизу','Ліворуч','Праворуч','Перетягніть помічника або натисніть на потрібний край.'],
  pl:['Skórki','Układ','Ogólne','Góra','Dół','Lewa','Prawa','Przeciągnij asystenta lub kliknij wybraną krawędź.'],
  tr:['Görünümler','Düzen','Genel','Üst','Alt','Sol','Sağ','Asistanı sürükleyin veya istediğiniz kenara tıklayın.'],
  ar:['المظاهر','الترتيب','عام','أعلى','أسفل','يسار','يمين','اسحب المساعد أو انقر على الحافة المطلوبة لنقله إليها.'],
  he:['מראה','סידור','כללי','למעלה','למטה','שמאל','ימין','אפשר לגרור את העוזר או ללחוץ על הקצה הרצוי.'],
  fa:['پوسته‌ها','چیدمان','عمومی','بالا','پایین','چپ','راست','دستیار را بکشید یا روی لبهٔ دلخواه کلیک کنید.'],
  hi:['स्किन','लेआउट','सामान्य','ऊपर','नीचे','बाएँ','दाएँ','सहायक को खींचें या मनचाहे किनारे पर क्लिक करें।'],
  bn:['স্কিন','বিন্যাস','সাধারণ','উপরে','নিচে','বামে','ডানে','সহকারীকে টেনে নিন বা পছন্দের প্রান্তে ক্লিক করুন।'],
  id:['Tema','Tata letak','Umum','Atas','Bawah','Kiri','Kanan','Seret asisten atau klik tepi layar yang diinginkan.'],
  vi:['Giao diện','Bố cục','Chung','Trên','Dưới','Trái','Phải','Kéo trợ lý hoặc nhấp vào cạnh bạn muốn đặt trợ lý.'],
  th:['สกิน','การจัดวาง','ทั่วไป','บน','ล่าง','ซ้าย','ขวา','ลากผู้ช่วยหรือคลิกขอบจอที่ต้องการ'],
  ms:['Tema','Susun atur','Umum','Atas','Bawah','Kiri','Kanan','Seret pembantu atau klik tepi skrin yang dikehendaki.'],
  fil:['Mga skin','Ayos','Pangkalahatan','Itaas','Ibaba','Kaliwa','Kanan','I-drag ang assistant o i-click ang gustong gilid.'],
  sv:['Teman','Layout','Allmänt','Upptill','Nedtill','Vänster','Höger','Dra assistenten eller klicka på önskad kant.'],
  da:['Temaer','Layout','Generelt','Øverst','Nederst','Venstre','Højre','Træk assistenten, eller klik på den ønskede kant.'],
  nb:['Temaer','Oppsett','Generelt','Øverst','Nederst','Venstre','Høyre','Dra assistenten eller klikk på ønsket kant.'],
  fi:['Ulkoasut','Asettelu','Yleiset','Ylhäällä','Alhaalla','Vasemmalla','Oikealla','Vedä avustajaa tai napsauta haluamaasi reunaa.'],
  cs:['Motivy','Rozložení','Obecné','Nahoře','Dole','Vlevo','Vpravo','Přetáhněte asistenta nebo klikněte na požadovaný okraj.'],
  el:['Θέματα','Διάταξη','Γενικά','Πάνω','Κάτω','Αριστερά','Δεξιά','Σύρετε τον βοηθό ή κάντε κλικ στην επιθυμητή άκρη.'],
  ro:['Teme','Aranjare','General','Sus','Jos','Stânga','Dreapta','Trage asistentul sau apasă pe marginea dorită.'],
  hu:['Kinézet','Elrendezés','Általános','Felül','Alul','Balra','Jobbra','Húzd az asszisztenst a kívánt szélhez, vagy kattints oda.'],
 };
 for(const [code,[skinTab,orderTab,generalTab,edgeTop,edgeBottom,edgeLeft,edgeRight,orderHint]] of Object.entries(tabs))
  Object.assign(window.TodaI18n.preferences[code],{skinTab,orderTab,generalTab,edgeTop,edgeBottom,edgeLeft,edgeRight,orderHint});
})();

// Task conversations never go through the summary provider.
(() => {
 const routes={
  "en":["No agent session connected", "Local inbox only", "API usage covers imported records and Toda summaries. It does not connect your chats."],
  "zh-Hans":["未接管任务会话，草稿暂不发送", "仅发到本机收件箱", "API 用量仅含导入记录和 Toda 进度摘要。开启统计不会接管聊天。"],
  "zh-Hant":["尚未接管任務對話，草稿暫不傳送", "僅傳到本機收件匣", "API 用量僅含匯入紀錄和 Toda 進度摘要。開啟統計不會接管對話。"],
  "ja":["エージェントの会話に未接続", "ローカル受信箱のみ", "API 使用量はインポートした記録と Toda の進捗要約のみです。チャットには接続しません。"],
  "ko":["연결된 작업 대화가 없습니다", "로컬 수신함에만 전송", "API 사용량에는 가져온 기록과 Toda 진행 요약만 포함되며 대화가 연결되지 않습니다."],
  "fr":["Aucune session liée", "Boîte locale uniquement", "L’usage API couvre les imports et les résumés Toda. Aucun chat n’est connecté."],
  "de":["Keine Sitzung verbunden", "Nur lokales Postfach", "Die API-Nutzung umfasst Importe und Toda-Zusammenfassungen. Chats werden nicht verbunden."],
  "es":["Sin sesión de agente conectada", "Solo buzón local", "El uso de API incluye importaciones y resúmenes de Toda. No conecta chats."],
  "pt-BR":["Nenhuma sessão conectada", "Apenas caixa local", "O uso da API inclui importações e resumos do Toda. Não conecta conversas."],
  "it":["Nessuna sessione collegata", "Solo posta locale", "L’uso API include importazioni e riepiloghi di Toda. Le chat restano scollegate."],
  "nl":["Geen sessie verbonden", "Alleen lokaal postvak", "API-verbruik omvat imports en Toda-samenvattingen. Chats blijven losgekoppeld."],
  "ru":["Нет подключения к сеансу агента", "Только локальная почта", "Расход API включает импорт и сводки Toda. Чаты не подключаются."],
  "uk":["Сесію агента не підключено", "Лише місцева скринька", "Витрати API охоплюють імпорт і зведення Toda. Чати не підключаються."],
  "pl":["Nie połączono z sesją", "Tylko skrzynka lokalna", "Użycie API obejmuje import i podsumowania Toda. Nie łączy czatów."],
  "tr":["Bağlı oturum yok", "Yalnızca yerel posta kutusu", "API kullanımı içe aktarımları ve Toda özetlerini kapsar. Sohbetleri bağlamaz."],
  "ar":["لا توجد جلسة وكيل متصلة", "البريد المحلي فقط", "يشمل استخدام API السجلات المستوردة وملخصات Toda فقط. لا يتم ربط المحادثات."],
  "he":["אין שיחה מחוברת", "תיבה מקומית בלבד", "שימוש ב־API כולל ייבוא וסיכומי Toda בלבד. הצ׳אטים אינם מחוברים."],
  "fa":["نشست متصل نیست", "فقط صندوق محلی", "مصرف API شامل سوابق واردشده و خلاصه‌های Toda است. گفت‌وگوها متصل نمی‌شوند."],
  "hi":["कोई एजेंट सत्र जुड़ा नहीं है", "सिर्फ़ स्थानीय इनबॉक्स", "API उपयोग में आयातित रिकॉर्ड और Toda सारांश शामिल हैं। इससे चैट नहीं जुड़ती।"],
  "bn":["কোনো সেশন সংযুক্ত নেই", "শুধু স্থানীয় ইনবক্স", "API ব্যবহারে আমদানি করা রেকর্ড ও Toda সারাংশ রয়েছে। চ্যাট সংযুক্ত হয় না।"],
  "id":["Tidak ada sesi terhubung", "Hanya kotak masuk lokal", "Penggunaan API mencakup impor dan ringkasan Toda. Obrolan tidak terhubung."],
  "vi":["Chưa kết nối phiên", "Chỉ hộp thư cục bộ", "Mức dùng API gồm dữ liệu nhập và tóm tắt Toda. Trò chuyện không được kết nối."],
  "th":["ไม่มีเซสชันที่เชื่อมต่อ", "กล่องข้อความในเครื่องเท่านั้น", "การใช้ API รวมข้อมูลนำเข้าและสรุปของ Toda เท่านั้น ไม่เชื่อมต่อแชต"],
  "ms":["Tiada sesi disambungkan", "Peti masuk tempatan sahaja", "Penggunaan API meliputi import dan ringkasan Toda. Sembang tidak disambungkan."],
  "fil":["Walang nakakonektang session", "Lokal na inbox lang", "Saklaw ng API ang mga import at buod ng Toda. Hindi nito ikinokonekta ang chat."],
  "sv":["Ingen session ansluten", "Endast lokal inkorg", "API-användning omfattar importer och Toda-sammanfattningar. Inga chattar ansluts."],
  "da":["Ingen session tilsluttet", "Kun lokal indbakke", "API-forbrug omfatter import og Toda-resuméer. Ingen chats tilsluttes."],
  "nb":["Ingen økt tilkoblet", "Bare lokal innboks", "API-bruk dekker import og Toda-sammendrag. Ingen samtaler kobles til."],
  "fi":["Istuntoa ei ole yhdistetty", "Vain paikallinen postilaatikko", "API-käyttö sisältää tuonnit ja Toda-yhteenvedot. Keskusteluja ei yhdistetä."],
  "cs":["Žádná připojená relace", "Jen místní schránka", "Využití API zahrnuje importy a souhrny Toda. Chaty se nepřipojí."],
  "el":["Δεν υπάρχει συνδεδεμένη συνεδρία", "Μόνο τοπικά εισερχόμενα", "Η χρήση API περιλαμβάνει εισαγωγές και περιλήψεις Toda. Οι συνομιλίες δεν συνδέονται."],
  "ro":["Nicio sesiune conectată", "Doar căsuța locală", "Utilizarea API include importuri și rezumate Toda. Nu conectează conversații."],
  "hu":["Nincs csatlakoztatott munkamenet", "Csak helyi postaláda", "Az API használata az importálást és a Toda összefoglalóit tartalmazza. A csevegések nem csatlakoznak."]
 };
 window.TodaRouteCopy=()=>routes[window.TodaI18n.locale]||routes.en;
 window.TodaApiNote=()=>window.TodaRouteCopy()[2];
})();
// Read-only disclosure for the existing per-agent progress permission.
(() => {
 const notices={
  en:'Opening a chat with progress enabled sends plan steps to the summary service. Charges may apply.',
  'zh-Hans':'开启聊天进度后，打开私聊会将计划步骤发给摘要服务，可能产生费用。',
  'zh-Hant':'啟用聊天進度後，開啟私聊會將計畫步驟傳送給摘要服務，可能產生費用。',
  ja:'進捗共有を許可したチャットを開くと、計画の手順が要約サービスに送信されます。料金が発生する場合があります。',
  ko:'진행 상황 공유를 허용한 채팅을 열면 계획 단계가 요약 서비스로 전송됩니다. 요금이 발생할 수 있습니다.',
  fr:'Ouvrir une discussion avec suivi de la progression envoie les étapes du plan au service de résumé. Des frais peuvent s’appliquer.',
  de:'Beim Öffnen eines Chats mit aktivierter Fortschrittsanzeige werden die Planschritte zur Zusammenfassung an einen Dienst gesendet. Es können Kosten entstehen.',
  es:'Al abrir un chat con el seguimiento activo, se envían los pasos del plan al servicio de resúmenes. Puede haber cargos.',
  'pt-BR':'Ao abrir uma conversa com o acompanhamento ativo, as etapas do plano são enviadas ao serviço de resumo. Pode haver cobrança.',
  it:'Quando apri una chat con il monitoraggio attivo, i passaggi del piano vengono inviati al servizio di riepilogo. Potrebbero esserci costi.',
  nl:'Als je een chat met voortgangsupdates opent, worden de stappen van het plan naar de samenvattingsdienst gestuurd. Dit kan kosten met zich meebrengen.',
  ru:'При открытии чата с отслеживанием прогресса этапы плана отправляются в сервис составления сводок. Возможна плата.',
  uk:'Коли ви відкриваєте чат із відстеженням прогресу, кроки плану надсилаються до служби підсумків. Можлива оплата.',
  pl:'Otwarcie czatu z włączonym śledzeniem postępu wysyła kroki planu do usługi podsumowań. Mogą obowiązywać opłaty.',
  tr:'İlerleme takibi açık bir sohbeti açtığınızda plan adımları özetleme hizmetine gönderilir. Ücret alınabilir.',
  ar:'عند فتح محادثة مع تفعيل تتبع التقدم، تُرسل خطوات الخطة إلى خدمة التلخيص. قد تُطبّق رسوم.',
  he:'בפתיחת שיחה שבה מופעל מעקב התקדמות, שלבי התוכנית נשלחים לשירות הסיכום. ייתכן חיוב.',
  fa:'با باز کردن گفت‌وگویی که پیگیری پیشرفت در آن فعال است، مراحل برنامه به سرویس خلاصه‌سازی ارسال می‌شود. ممکن است هزینه داشته باشد.',
  hi:'प्रगति ट्रैकिंग वाली चैट खोलने पर योजना के चरण सारांश सेवा को भेजे जाते हैं। शुल्क लग सकता है।',
  bn:'অগ্রগতি ট্র্যাকিং চালু থাকা চ্যাট খুললে পরিকল্পনার ধাপগুলো সারাংশ তৈরির পরিষেবায় পাঠানো হয়। খরচ হতে পারে।',
  id:'Saat Anda membuka obrolan dengan pelacakan progres aktif, langkah rencana dikirim ke layanan ringkasan. Biaya mungkin berlaku.',
  vi:'Khi bạn mở cuộc trò chuyện đã bật theo dõi tiến độ, các bước trong kế hoạch sẽ được gửi đến dịch vụ tóm tắt. Có thể phát sinh phí.',
  th:'เมื่อเปิดแชตที่เปิดใช้การติดตามความคืบหน้า ขั้นตอนในแผนจะถูกส่งไปยังบริการสรุป อาจมีค่าใช้จ่าย',
  ms:'Apabila anda membuka sembang dengan penjejakan kemajuan aktif, langkah pelan dihantar kepada perkhidmatan ringkasan. Caj mungkin dikenakan.',
  fil:'Kapag binuksan mo ang chat na may pagsubaybay sa pag-usad, ipapadala ang mga hakbang ng plano sa serbisyo ng pagbubuod. Maaaring may bayad.',
  sv:'När du öppnar en chatt med förloppsuppföljning skickas planstegen till sammanfattningstjänsten. Avgifter kan tillkomma.',
  da:'Når du åbner en chat med aktiv statusopfølgning, sendes planens trin til opsummeringstjenesten. Det kan koste penge.',
  nb:'Når du åpner en chat med fremdriftssporing, sendes trinnene i planen til oppsummeringstjenesten. Det kan koste penger.',
  fi:'Kun avaat keskustelun, jossa edistymisen seuranta on käytössä, suunnitelman vaiheet lähetetään yhteenvetopalveluun. Tästä voi tulla kuluja.',
  cs:'Když otevřete chat se sledováním postupu, kroky plánu se odešlou službě pro tvorbu souhrnů. Mohou být účtovány poplatky.',
  el:'Όταν ανοίγετε συνομιλία με ενεργή παρακολούθηση προόδου, τα βήματα του σχεδίου στέλνονται στην υπηρεσία σύνοψης. Ενδέχεται να χρεωθείτε.',
  ro:'Când deschizi o conversație cu urmărirea progresului activată, pașii planului sunt trimiși serviciului de rezumare. Se pot aplica taxe.',
  hu:'A folyamatkövetést használó csevegés megnyitásakor a terv lépései az összefoglaló szolgáltatáshoz kerülnek. Ez díjköteles lehet.'
 };
 window.TodaPlanNotice=()=>notices[window.TodaI18n.locale]||notices.en;
})();

// Copying a draft is separate from recording an action performed in the original app.
(() => {
 const labels={
  en:['Copy draft','I sent it','Record reply'],
  'zh-Hans':['复制草稿','我已在原会话发送','记录对方回复'],
  'zh-Hant':['複製草稿','已在原對話傳送','記錄對方回覆'],
  ja:['下書きをコピー','送信済み','返信を記録'],
  ko:['초안 복사','원본에서 보냄','답변 기록'],
  fr:['Copier le brouillon','Déjà envoyé','Noter la réponse'],
  de:['Entwurf kopieren','Gesendet','Antwort erfassen'],
  es:['Copiar borrador','Ya lo envié','Guardar respuesta'],
  'pt-BR':['Copiar rascunho','Já enviei','Salvar resposta'],
  it:['Copia bozza','Già inviato','Salva risposta'],
  nl:['Concept kopiëren','Verzonden','Antwoord opslaan'],
  ru:['Копировать','Уже отправил(а)','Записать ответ'],
  uk:['Копіювати','Уже надіслано','Записати відповідь'],
  pl:['Kopiuj szkic','Wysłano','Zapisz odpowiedź'],
  tr:['Taslağı kopyala','Gönderdim','Yanıtı kaydet'],
  ar:['نسخ المسودة','أرسلتها','تسجيل الرد'],
  he:['העתקת טיוטה','כבר שלחתי','שמירת תגובה'],
  fa:['کپی پیش‌نویس','فرستادم','ثبت پاسخ'],
  hi:['ड्राफ़्ट कॉपी करें','भेज दिया','जवाब सहेजें'],
  bn:['খসড়া কপি','পাঠিয়েছি','উত্তর রাখুন'],
  id:['Salin draf','Sudah dikirim','Catat balasan'],
  vi:['Sao chép nháp','Đã gửi','Lưu phản hồi'],
  th:['คัดลอกร่าง','ส่งแล้ว','บันทึกคำตอบ'],
  ms:['Salin draf','Sudah dihantar','Simpan balasan'],
  fil:['Kopyahin','Naipadala ko na','Itala ang sagot'],
  sv:['Kopiera utkast','Skickat','Spara svar'],
  da:['Kopiér kladde','Sendt','Gem svar'],
  nb:['Kopier utkast','Sendt','Lagre svar'],
  fi:['Kopioi luonnos','Lähetetty','Tallenna vastaus'],
  cs:['Kopírovat návrh','Odesláno','Uložit odpověď'],
  el:['Αντιγραφή','Το έστειλα','Αποθήκευση απάντησης'],
  ro:['Copiază ciorna','Am trimis','Salvează răspunsul'],
  hu:['Vázlat másolása','Elküldtem','Válasz mentése']
 };
 window.TodaHandoffLabels=()=>labels[window.TodaI18n.locale]||labels.en;
})();
