// The preview and local senders share one ordered inbox. Files travel only on demand.
(() => {
 if (location.protocol !== 'http:' || !['localhost','127.0.0.1'].includes(location.hostname)) return;
 const demo=new URLSearchParams(location.search).get('captains')==='many';

 async function request(path, payload, binary = false, history = 'initial') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), path === '/chat/enable' ? 95000 : 20000);
  try {
   const headers = {'X-Notch-Chat':'1'};
   if(path.startsWith('/chat/inbox?')){
    if(!demo)headers['X-Toda-History']=history;
    headers['X-Toda-Routes']='1';
    headers['X-Toda-Locale']=window.TodaI18n.locale;
    const thread=document.querySelector('#chatMembers [aria-pressed="true"]');
    if(!demo&&thread&&!document.hidden&&!document.getElementById('dropdown').inert&&
       !document.getElementById('chatPanel').hidden&&!document.getElementById('connections').open)
     headers['X-Toda-Progress']=thread.dataset.thread;
   }
   const options = {headers, signal:controller.signal, cache:'no-store', redirect:'error'};
   if (payload !== undefined) {
    headers['Content-Type'] = 'application/json';
    options.method = 'POST';
    options.body = JSON.stringify(payload);
   }
   const response = await fetch(path, options);
   if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new Error(detail.error || 'unavailable');
   }
   return binary ? await response.blob() : await response.json();
  } finally {
   clearTimeout(timer);
  }
 }

 function encode(file) {
  return new Promise((resolve, reject) => {
   const reader = new FileReader();
   reader.onload = () => resolve({name:file.name, type:file.type, data:reader.result.split(',')[1]});
   reader.onerror = reader.onabort = () => reject(new Error('invalid_file'));
   reader.readAsDataURL(file);
  });
 }

 async function send(message, files) {
  const result = await request('/chat/inbox', {...message, files:await Promise.all(files.map(encode))});
  if (!Number.isSafeInteger(result.id) || result.id < 1) throw new Error('invalid_receipt');
  return result;
 }

 async function download(file) {
  if (!/^\/chat\/files\/\d+\/\d+$/.test(file.url)) throw new Error('invalid_file');
  const blob = await request(file.url, undefined, true);
  if (blob.size !== file.size) throw new Error('incomplete_file');
  return blob;
 }

 // A POST triggers an immediate read. Only reads advance the cursor, including
 // messages from another sender that may have arrived before our own receipt.
 function subscribe(onBatch, onOffline) {
  let cursor = null, timer, polling = false, again = false, history;
  async function refresh() {
   clearTimeout(timer);
   if (polling) {again = true; return}
   polling = true;
   try {
    const batch = await request('/chat/inbox?after=' + (cursor ?? 0), undefined, false, history);
    if (!Number.isSafeInteger(batch.cursor) || !Array.isArray(batch.messages)) throw new Error('invalid_batch');
    onBatch(batch, cursor === null);
    history = batch.recentRevision;
    cursor = batch.cursor;
   } catch {
    onOffline();
   } finally {
    polling = false;
    timer = setTimeout(refresh, again ? 0 : 1200);
    again = false;
   }
  }
  refresh();
  return refresh;
 }

 window.notchChat = {send, download, subscribe, post:(route, data) => request('/chat/' + route, data)};
})();
