// Real loopback API and chat view, synthetic Codex events and two offline model roles.
const {chromium}=require('playwright-core'), assert=require('node:assert/strict');
const {spawn}=require('node:child_process'), {once}=require('node:events');
const {createInterface}=require('node:readline');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const root=path.resolve(__dirname,'..'), home=fs.mkdtempSync(path.join(os.tmpdir(),'toda-memory-'));
const fixture=String.raw`
import sys,json,threading
from pathlib import Path
sys.path.insert(0,'tools')
from notch_usage import PreviewServer, Preview, Connections
from notch_chat_store import ChatStore
from notch_codex import CodexChat
from notch_retrieval import SEARCH
from test_notch_providers import response,fixture_env
from test_notch_memory import decision,FixtureCloud
import notch_providers as models

home=Path(sys.argv[1])
class Quiet(Preview):
    def log_message(self,*args): pass

def simulate(provider, secret, payload, **opts):
    system,body=payload['messages']
    data=json.loads(body['content'])
    assert "never-share" not in str(payload)
    if system['content']==SEARCH:
        assert payload["model"]=="fixture/search"
        rows=[r["id"] for r in data["catalogue"] if r["title"]=="场景调研"]
        assert rows
        out=dict(query="上次是否核对过屏幕缩放",ids=rows[:1])
        mark="S"
    else:
        assert payload["model"]=="fixture/summary"
        mark="P"
        out=[]
        for e in data['events']:
            text=e["text"]
            if text=="想解决双屏切换问题":
                item=decision(e,goal=text,intent="candidate")
                mark="C"
            elif text=="先放下这个想法":
                assert data["candidate"]["goal"]=="想解决双屏切换问题"
                item=decision(e,intent="discard")
                mark="D"
            elif text=="另外想做销售报表还没决定":
                assert data["branch"]["kind"]=="review"
                item=decision(e,rel="side",intent="candidate",goal="另做销售报表")
                mark="I"
            elif text=="打印机双面模式是什么意思":
                assert data["sideCandidate"]["goal"]=="另做销售报表"
                item=decision(e,rel="side")
                mark="Q"
            elif text.startswith("下一步"):
                item=decision(e,roadmap=[dict(label=text[3:],detail="完成用户指定的现场验证。")])
            elif text=="取消下一步":
                item=decision(e,roadmap=[])
            elif text=="双屏贴边":
                item=decision(e,goal=text,intent="start")
            elif text=="只看过相同的缩放比例":
                item=decision(e,"focus","场景调研","上次仅覆盖相同的显示比例。")
            elif text=="统一坐标":
                item=decision(e,"advance","坐标转换","将两块屏幕换算到同一坐标系。")
            elif text=="已经贴边":
                item=decision(e,"advance","适配贴边","调整面板吸附位置。")
            elif text=="开始联调":
                item=decision(e,"advance","跨屏联调","验证面板能否贴住副屏边缘。")
            elif text=="核对两块屏幕的实际像素":
                assert len(data['retrieved'])==1 and "上次仅覆盖" in data["retrieved"][0]["text"]
                item=decision(e,"branch_open","核对坐标","对比两块屏幕的逻辑坐标和像素。","support",
                              target=data["retrieved"][0]["at"],affected=[])
            elif text=="副屏的实际像素已经量完，主屏仍在核对":
                item=decision(e,"branch_update","核对坐标","副屏已测量，仍在核对主屏像素。","support",
                              target=data["branch"]["id"],affected=[])
            elif text=="旋转后已重新核对，缩放不变，原方案仍适用":
                assert "原方案可用" in data["past"][0]["reviewResult"]
                item=decision(e,"branch_note","缩放不变","旋转后缩放比例不变，原方案仍适用。","support",
                              target=data["past"][0]["at"],affected=[])
            elif text=="比对边界":
                assert data["current"]["label"]=="核对坐标" and data["node"]["label"]=="跨屏联调"
                item=decision(e,"branch_step","比对边界","检查两屏边界能否对齐。","support",
                              target=data["branch"]["id"],affected=[])
            elif text=="回放轨迹":
                item=decision(e,"branch_step","回放轨迹","观察光标跨屏时的移动路径。","support",
                              target=data["branch"]["id"],affected=[])
            else:
                assert text=="原方案适用"
                assert data["goal"]=="双屏贴边" and len(data["sideCandidate"]["notes"])==1
                item=decision(e,"branch_return","无需调整","原方案可用，继续联调。","support",
                              target=data["branch"]["id"],affected=[])
            out.append(item)
    with (home/'calls').open('a') as log:log.write(mark)
    return response("kaon",1,json.dumps(out,ensure_ascii=False))

models.invoke=simulate
cfg=Connections(home,dict(fixture_env(),TODA_KAON_SEARCH_MODEL="fixture/search",TODA_RELEASE_REPOSITORY=""),"linux","test")
cfg.memory=FixtureCloud()
server=PreviewServer(("127.0.0.1",0),Quiet,connections=cfg)
server.chat_store=ChatStore(home/"db")
bridge=server.codex_chat=CodexChat("never-share","01-curious",server.chat_store)
bridge.online=True
bridge.turn="live"
def events():
    for line in sys.stdin:
        with bridge.lock:
            if line.startswith("user "):
                bridge.activity.observe("user",line[5:].strip())
                bridge.activity.tool("edit")
            elif line.strip()=="begin":
                bridge.activity.observe("user","双屏贴边")
                bridge.activity.reply("只看过相同的缩放比例")
                bridge.activity.reply("统一坐标")
                bridge.activity.reply("已经贴边")
                bridge.activity.reply("开始联调")
            else:
                bridge.activity.reply(line.strip())
threading.Thread(target=events,daemon=True).start()
print(server.server_port,flush=True)
server.serve_forever()
`;
const server=spawn('python3',['-B','-c',fixture,home],{cwd:root,stdio:['pipe','pipe','inherit']});
(async()=>{
 let browser;
 try{
  const lines=createInterface({input:server.stdout});
  const [port]=await Promise.race([once(lines,'line'),once(server,'exit').then(()=>{throw Error('server failed')})]);
  const host='http://127.0.0.1:'+port,errors=[];
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage({viewport:{width:1260,height:840},locale:'zh-CN',reducedMotion:'reduce'});
  page.setDefaultTimeout(9000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(!r.url().startsWith(host+'/')&&!r.url().startsWith('data:'))errors.push('unexpected network')});
  const $=s=>page.locator(s),click=id=>$('#'+id).click();
  const captain=()=> $('[data-thread="Captain-1"]').click();
  const waitTitle=text=>page.waitForFunction(text=>
    document.querySelector('.stage-list [aria-current=step] .stage-name')?.textContent===text,text);
  const raw=()=>fs.existsSync(path.join(home,'calls'))?fs.readFileSync(path.join(home,'calls'),'utf8'):'';
  const calls=()=>raw().replace(/^CD/,'');
  async function waitLog(expected){
   for(let i=0;i<90&&raw()!==expected;i++)await page.waitForTimeout(100);
   assert.equal(raw(),expected);
  }
  await page.goto(host+'/notch-preview.html');
  await $('#connections').waitFor();
  const option=$('[name=dialogue][value=codex]');
  await $('[name=agent][value=codex]').check();
  assert(!(await option.isChecked()));
  assert.match(await option.locator('..').innerText(),/Supabase 云端.*新对话片段/);
  await option.check();
  await click('saveSetup');
  await $('#connections').waitFor({state:'hidden'});
  await click('pet');await captain();
  server.stdin.write('user 想解决双屏切换问题\n');
  await waitLog('C');
  await page.waitForTimeout(950);
  assert(await $('#taskProgress').isHidden(),'candidate suppressed even with an edit event');
  assert(await $('#compactStage').isHidden());
  server.stdin.write('user 先放下这个想法\n');
  await waitLog('CD');
  server.stdin.write('begin\n');
  await waitTitle('跨屏联调');
  assert.equal(calls(),'P');
  server.stdin.write('核对两块屏幕的实际像素\n');
  await waitTitle('核对坐标');
  assert.equal(calls(),'PSP');
  assert.equal(await $('[data-review-origin] .stage-name').textContent(),'场景调研');
  assert.equal(await $('[data-review-state=paused] .stage-name').textContent(),'跨屏联调');
  const current=$('.stage-list [aria-current=step]');
  const origin=$('[data-review-origin] .stage-marker'),paused=$('[data-review-state=paused] .stage-marker');
  const middle=async node=>{const b=await node.boundingBox();return b.y+b.height/2};
  const centered=async()=>assert(Math.abs(await middle(current)-await middle($('.stage-list')))<2);
  const line=await $('[data-review-origin] .review-path').boundingBox();
  assert(Math.abs(line.y-await middle(origin))<1);
  assert(Math.abs(line.y+line.height-await middle(paused))<1);
  assert.equal(await $('[data-along-review]:not([data-review])').count(),2);
  await centered();
  await current.hover();
  await $('#stageTip').waitFor();
  assert.match(await $('#stageTip').innerText(),/逻辑坐标和像素/);
  assert.match(await $('#stageTip small').innerText(),/补查中.*场景调研.*跨屏联调/);
  server.stdin.write('副屏的实际像素已经量完，主屏仍在核对\n');
  await $('#stageTip').filter({hasText:'副屏已测量，仍在核对主屏像素。'}).waitFor();
  assert.equal(await $('[data-review]').count(),1);
  assert.equal(await current.locator('.stage-name').textContent(),'核对坐标');
  await centered();
  server.stdin.write('比对边界\n回放轨迹\n');
  await waitTitle('回放轨迹');
  await centered();
  await current.hover();
  assert.equal(await $('[data-review]').count(),3);
  const start=await $('.stage-list').evaluate(el=>el.scrollTop);
  assert(await $('.stage-list').evaluate(el=>el.hasAttribute('data-scroll')),'review origin above viewport');
  await page.mouse.wheel(0,-155);
  await page.waitForFunction(top=>document.querySelector('.stage-list').scrollTop<top-50,start);
  await page.waitForFunction(top=>Math.abs(document.querySelector('.stage-list').scrollTop-top)<1,start);
  await centered();
  assert.equal(calls(),'PSPSPSP');
  server.stdin.write('user 另外想做销售报表还没决定\n');
  await waitLog('CDPSPSPSPSI');
  server.stdin.write('user 打印机双面模式是什么意思\n');
  await waitLog('CDPSPSPSPSISQ');
  await page.waitForTimeout(950);
  assert.equal(await current.locator('.stage-name').textContent(),'回放轨迹');
  assert.equal(await $('[data-review-origin] .stage-name').textContent(),'场景调研');
  assert.equal(await $('[data-review-state=paused] .stage-name').textContent(),'跨屏联调');
  assert.doesNotMatch(await $('.stage-list').innerText(),/销售报表|打印机/);
  console.log('PASS independent candidate and aside preserve review, origin and return point');
  server.stdin.write('原方案适用\n');
  await waitTitle('跨屏联调');
  assert.equal(await $('[data-review]').count(),0);
  assert.equal(await $('.review-path').count(),0);
  await centered();
  await $('[data-review-result] .stage-marker').hover();
  await $('#stageTip').waitFor();
  assert.match(await $('#stageTip').innerText(),/补查结论[\s\S]*原方案可用/);
  assert.equal(calls(),'PSPSPSPSISQSP');
  server.stdin.write('旋转后已重新核对，缩放不变，原方案仍适用\n');
  await $('#stageTip').filter({hasText:'旋转后缩放比例不变，原方案仍适用。'}).waitFor();
  assert.doesNotMatch(await $('#stageTip').innerText(),/原方案可用/);
  assert.equal(await $('[data-review]').count(),0);
  assert.equal(await $('.stage-list li').count(),4);
  assert.equal(await current.locator('.stage-name').textContent(),'跨屏联调');
  await centered();
  assert.equal(calls(),'PSPSPSPSISQSPSP');
  for(const title of ['实测双屏缩放','验证跨屏拖拽']){
   server.stdin.write('user 下一步'+title+'\n');
   const future=$('.stage-list [data-phase=next] .stage-name');
   await future.filter({hasText:title}).waitFor();
   assert.equal(await future.count(),1);
   assert.equal(await current.locator('.stage-name').textContent(),'跨屏联调');
  }
  server.stdin.write('user 取消下一步\n');
  await $('.stage-list [data-phase=next]').waitFor({state:'detached'});
  assert.equal(await $('.stage-list li').count(),4);
  assert.equal(await current.locator('.stage-name').textContent(),'跨屏联调');
  console.log('PASS candidate hidden, approved next step added, replaced and removed in place');
  await click('openSettings');await click('generalTab');await click('openAgents');
  assert(await option.isChecked());
  await option.uncheck();await click('saveSetup');
  await $('#connections').waitFor({state:'hidden'});
  const settings=await (await fetch(host+'/connections',{headers:{'X-Toda-Usage':'1'}})).json();
  assert.deepEqual(settings.dialogueSources,[]);
  assert.deepEqual(errors,[]);
  console.log('PASS opt-in → progress → model retrieval → branch → tooltip → return → revoke');
 }finally{
  await browser?.close();
  if(server.exitCode===null&&server.signalCode===null){const exit=once(server,'exit');server.kill();await exit}
  fs.rmSync(home,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e);process.exitCode=1});
