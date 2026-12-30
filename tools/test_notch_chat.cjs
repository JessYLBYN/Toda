// Run with playwright-core on NODE_PATH. Only temporary, isolated data is used.
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync} = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createInterface} = require('node:readline');

const root = path.resolve(__dirname, '..');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'toda-chat-'));
const headers = {'X-Notch-Chat':'1', 'Content-Type':'application/json'};
const python = `
import sys
sys.path.insert(0, "tools")
from pathlib import Path
import notch_usage as preview
cfg = preview.Connections(Path(sys.argv[1]).parent, env={})
codex = Path(sys.argv[1]).name == 'codex.sqlite3'
cfg.save(dict(revision=cfg.read()['revision'],version=cfg.version,usage=[],progress=[],language='zh',
              codexTasks=codex, codexChat=codex))
class Quiet(preview.Preview):
    def log_message(self, *args): pass
cfg.env['TODA_RELEASE_REPOSITORY']=''
server = preview.PreviewServer(("127.0.0.1", 0), Quiet,connections=cfg)
server.chat_db = sys.argv[1]
print(server.server_port, flush=True)
server.serve_forever()
`;
let child, base;
async function start(name='chat.sqlite3') {
 child = spawn('python3', ['-B','-c',python,path.join(tmp,name)], {cwd:root, stdio:['ignore','pipe','inherit']});
 const lines = createInterface({input:child.stdout});
 const [line] = await Promise.race([once(lines,'line'),once(child,'exit').then(()=>{throw Error('Preview exited')})]);
 base = 'http://127.0.0.1:' + line;
}
async function stop() {
 if (child && child.exitCode === null && child.signalCode === null) {
  const exited = once(child,'exit');
  child.kill();
  await exited;
 }
}
async function api(route, data, code=200) {
 const response = await fetch(base + route, data ? {method:'POST',headers,body:JSON.stringify(data)} : {headers});
 assert.equal(response.status, code, route);
 return response.json();
}
const inbox = (after=0) => api('/chat/inbox?after=' + after);
const post = (data, code=201) => api('/chat/inbox', data, code);
async function open(page, reload=false) {
 if (reload) await page.reload();
 else await page.goto(base + '/notch-preview.html');
 await page.locator('#pet').click();
 await page.locator('[data-thread="Captain-1"]').click();
 await page.locator('#enableNotify').waitFor();
}
async function verifyDownload(page, name, content) {
 const [download] = await Promise.all([page.waitForEvent('download'),page.locator('a.sent-file').filter({hasText:name}).click()]);
 assert.equal(download.suggestedFilename(), name);
 assert.deepEqual(readFileSync(await download.path()), content);
}

(async () => {
 let browser;
 try {
  await start();
  const text = '准备好了吗？';
  const first = {author:'Captain-1',text,mentions:[]};
  await post(first);
  const imgPath = path.join(root,'assets/notch/idle_portrait_v2_256.png');
  const doc = {name:'核对 01.txt', mimeType:'text/plain', buffer:Buffer.from('数据 ✓\n\0\x7f')};
  browser = await chromium.launch({channel:'chrome',headless:true});
  const errors = [];
  const pages = await Promise.all(['light','dark'].map(async colorScheme => {
   const page = await browser.newPage({locale:'zh-CN',colorScheme,reducedMotion:'reduce'});
   page.setDefaultTimeout(8000);
   page.on('pageerror', e=>errors.push(e.message));
   await open(page);
   assert.deepEqual(await page.locator('.message p').allTextContents(),[text]);
   return page;
  }));
  const [a,b] = pages;
  const input = a.locator('#chatInput'), submit = a.locator('#chatForm [type=submit]');
  await a.locator('.message-actions button').first().click();
  assert.equal(await a.locator('#chatName').textContent(),'Milo');
  assert.equal(await a.locator('#chatMembers button').count(),30);
  await input.pressSequentially('ok');
  await a.locator('#chatFiles').setInputFiles(doc);
  await a.locator('#chatFiles').setInputFiles(imgPath);
  await submit.click();
  for (const page of pages) {
   await page.locator('.message.own img').evaluate(img=>img.decode());
   assert.equal(await page.locator('.message .author').first().textContent(),'Milo');
   assert.equal(await page.locator('.message.own blockquote').textContent(),'Milo · ' + text);
   assert.equal(await page.locator('.message.own p').textContent(),'ok');
   assert.equal(await page.locator('#chatMembers .unread-count:visible').count(),0);
  }
  const sent = (await inbox(1)).messages[0];
  assert.equal(sent.author,'You');
  assert.equal(sent.threadId,'Captain-1');
  assert.deepEqual(sent.mentions,['Captain-1']);
  assert.equal(sent.replyTo,1);
  assert.equal(sent.files.length,2);
  assert.equal(sent.files[0].data,undefined);
  assert.equal(sent.files[0].size,doc.buffer.length);
  assert.equal(await input.inputValue(),'');
  assert.equal(await a.locator('.file-chip').count(),0);
  await verifyDownload(b,doc.name,doc.buffer);
  await verifyDownload(b,path.basename(imgPath),readFileSync(imgPath));
  await b.locator('.message.own [data-emoji="👍"]').click();
  await a.locator('.message.own [data-emoji="👍"][aria-pressed=true]').waitFor();
  await open(a,true);
  await a.locator('.message.own [data-emoji="👍"][aria-pressed=true]').waitFor();
  assert.equal(await a.locator('.message').count(),2);
  console.log('PASS two pages, reply, private recipient, image preview, byte-exact downloads, reaction and reload');

  const offline = route=>route.abort();
  await a.route('**/chat/inbox',offline);
  await a.locator('.message-actions button').first().click();
  await input.fill('保留草稿');
  await a.locator('#chatFiles').setInputFiles({...doc, name:'retry.txt'});
  await submit.click();
  await a.locator('#chatStatus').filter({hasText:'草稿已保留'}).waitFor();
  assert.equal(await input.inputValue(),'保留草稿');
  assert.equal(await a.locator('.file-chip').count(),1);
  assert.ok(await a.locator('#replyContext').isVisible());
  assert.equal((await inbox()).cursor,2);
  assert.equal(await a.locator('.message').count(),2);
  await a.unroute('**/chat/inbox',offline);

  // The request reaches SQLite but its response is lost. Keep polling offline until retry.
  await a.route('**/chat/inbox?*',offline);
  let originalId;
  await a.route('**/chat/inbox',async route=>{
   originalId = route.request().postDataJSON().clientId;
   const response = await route.fetch();
   assert.equal(response.status(),201);
   await route.abort();
  },{times:1});
  await submit.click();
  await a.locator('#chatStatus').filter({hasText:'草稿已保留'}).waitFor();
  assert.equal((await inbox()).cursor,3);
  await post({author:'Captain-1',text:'同时到达',mentions:[]});
  await submit.click();
  await a.waitForFunction(()=>!document.querySelector('#chatInput').value);
  await a.unroute('**/chat/inbox?*',offline);
  await a.locator('.message[data-id="4"]').waitFor();
  const state = await inbox(2);
  assert.deepEqual(state.messages.map(m=>m.text),['保留草稿','同时到达']);
  assert.equal(state.messages[0].clientId,originalId);
  assert.deepEqual(await a.locator('.message p').allTextContents(),[text,'ok','保留草稿','同时到达']);
  console.log('PASS network failure, draft preserved, lost receipt, idempotent retry and concurrent inbound');

  await a.locator('#chatFiles').setInputFiles({...doc,name:'standalone.txt'});
  await submit.click();
  await b.locator('.message[data-id="5"] a').waitFor();
  await b.locator('.message[data-id="5"] .message-actions button').first().click();
  await b.locator('#chatInput').fill('已收到附件');
  await b.locator('#chatInput').press('Enter');
  await a.locator('.message[data-id="6"] blockquote').waitFor();
  assert.equal(await a.locator('.message[data-id="6"] blockquote').textContent(),'你 · standalone.txt');
  await a.locator('#chatFiles').setInputFiles(Array.from({length:9},(_,i)=>({...doc,name:i+'.txt'})));
  await a.locator('#chatStatus').filter({hasText:'10 MiB'}).waitFor();
  assert.equal(await a.locator('.file-chip').count(),0);
  const before = await inbox();
  await stop();
  await start();
  await open(b);
  assert.deepEqual(await inbox(),before);
  assert.equal(await b.locator('.message').count(),6);
  await verifyDownload(b,'standalone.txt',doc.buffer);
  await b.locator('.message[data-id="2"] [data-emoji="👍"]').click();
  await b.locator('.message[data-id="2"] [data-emoji="👍"][aria-pressed=false]').waitFor();
  assert.deepEqual((await inbox()).reactions,{});
  console.log('PASS attachment-only send, quoted file, file limits, server restart and reaction removal');

  const filePath = sent.files[0].url;
  for (const route of ['/chat/inbox',filePath]) {
   assert.equal((await fetch(base+route)).status,403);
   assert.equal((await fetch(base+route,{headers:{...headers,Origin:'https://example.org'}})).status,403);
  }
  await post({...first,clientId:sent.clientId},409);
  await post({...first,replyTo:999},409);
  await post({...first,files:[{name:'bad.txt',type:'',data:'%%%'}]},400);
  await post({...first,files:[{name:'../bad',type:'',data:'YQ=='}]},400);
  await post({...first,files:[{name:'bad',type:'',url:'https://example.org'}]},400);
  await post({...first,files:[{name:'big',type:'',data:Buffer.alloc(10*1024*1024+1).toString('base64')}]},413);
  assert.equal((await inbox()).cursor,6);
  assert.deepEqual(errors,[]);
  console.log('PASS header and origin checks, invalid replies, ID conflict, malformed and oversized attachments');

  const task = {id:'test',agentId:'agent-3',captainId:'03-brave',title:'Test job',model:'test',status:'Running',startedAt:Date.now()};
  await api('/tasks/active',{tasks:[task]});
  await b.locator('#chatMembers img[title*="Test job"]').waitFor();
  assert.deepEqual((await inbox(6)).tasks,[task]);
  const retry = {...first,clientId:'batch',files:[{name:'test.dat',type:'',data:'YQ=='}]};
  const receipts = await Promise.all(Array.from({length:16},()=>post(retry)));
  assert.ok(receipts.every(r=>r.id===7));
  await post({...retry,files:[{...retry.files[0],data:'Yg=='}]},409);
  await api('/chat/reaction',{id:7,emoji:'❤️',active:true});
  await post({...first,replyTo:7});
  for (let i=1; i<256; i++) await post({...first,text:'item '+i});
  const history = await inbox();
  assert.equal(history.messages.length,256);
  assert.equal(history.oldest,8);
  assert.equal(history.messages[0].reply.text,text);
  assert.deepEqual(history.reactions,{});
  await api('/chat/files/7/0',undefined,404);
  assert.deepEqual((await inbox(history.cursor)).messages,[]);
  await b.locator('.message[data-id="263"]').waitFor();
  assert.equal(await b.locator('.message').count(),256);
  assert.deepEqual(errors,[]);
  console.log('PASS active tasks, 16 concurrent retries, 256-message retention and cleanup of attachments and reactions');
  await a.close();await b.close();await stop();
  await start('private.sqlite3');
  await require('./test_notch_mentions.cjs')({browser,base,api,post,inbox});
  await stop();
  const sessions=path.join(tmp,'.codex','sessions');
  mkdirSync(sessions,{recursive:true});
  const log=path.join(sessions,'rollout-aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa.jsonl');
  const emit=(payload,type='response_item')=>appendFileSync(log,JSON.stringify({timestamp:Date.now(),type,payload})+'\n');
  emit({type:'task_started'},'event_msg');
  await start('codex.sqlite3');
  const page=await browser.newPage({locale:'zh-CN',reducedMotion:'reduce'});
  page.setDefaultTimeout(8000);
  const alerts=[];
  await page.route('**/chat/notify',route=>{
   alerts.push(route.request().postDataJSON().id);
   return route.fulfill({json:{status:'delivered'}});
  });
  const connected=page.waitForResponse(r=>r.url().includes('/chat/inbox?'));
  await page.goto(base+'/notch-preview.html');
  const initial=await (await connected).json();
  const [tag]=Object.keys(initial.agentRoutes);
  assert(tag);
  const request='request_user_input_async';
  const askUser=id=>emit({type:'function_call',name:request,call_id:id,
    arguments:JSON.stringify({questions:[{title:'请补充测试范围'}]})});
  const notified=page.waitForResponse(r=>r.url().endsWith('/chat/notify'));
  askUser('first');
  await notified;
  await page.locator('#pet').click();
  const face=page.locator('[data-thread="'+tag+'"]');
  const unread=face.locator('.unread-count:visible');
  await unread.waitFor();
  assert.equal(await unread.textContent(),'1');
  const reply=JSON.stringify([{questionItemId:JSON.stringify([request,'first',0]),answer:'LOCAL_ONLY'}]);
  emit({type:'message',role:'user',content:[{type:'input_text',
   text:'<send_user_message_question_reply>\n'+reply+'\n</send_user_message_question_reply>'}]});
  await unread.waitFor({state:'hidden'});
  askUser('second');
  await unread.waitFor();
  await face.click();
  await unread.waitFor({state:'hidden'});
  const card=page.locator('#messages [data-choice-state="external"]');
  await card.waitFor();
  assert((await card.textContent()).includes('请补充测试范围'));
  assert((await card.textContent()).includes('请在 Codex 中回答'));
  assert(!(await page.locator('#messages').textContent()).includes('LOCAL_ONLY'));
  assert.equal(new Set(alerts).size,2);
  assert.equal(alerts.length,2);
  await page.close();
  console.log('PASS Codex async input without options, collapsed alert, unread count and external resolution');
 } finally {
  if (browser) await browser.close();
  await stop();
  rmSync(tmp,{force:true,recursive:true});
 }
})().catch(error=>{console.error(error); process.exitCode=1});
