"""End-to-end local routing tests. Fake vendor CLIs run solely in a throwaway home."""
from contextlib import closing
import http.client
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from uuid import uuid4

from notch_connections import Connections
from notch_usage import Preview, PreviewServer

CLI = r'''
import os,json,sys
from pathlib import Path
name = Path(sys.argv[0]).name
folder = Path(os.environ["HOME"])
assert "TODA_KAON_API_KEY" not in os.environ
def out(**kwargs): print(json.dumps(kwargs),flush=True)
def respond(sid,text):
    assert Path.cwd().resolve()==(folder/'work'/sid).resolve()
    with (Path.cwd()/'received').open('a') as f:
        print(json.dumps(text),file=f)
    return 'Which color?\n1. Blue\n2. Green' if text=='choose' else 'private reply to '+text
if name == 'claude':
    assert sys.argv[1:] == ['--resume',sys.argv[2],'--print','--output-format','json']
    sid=sys.argv[2]
    out(session_id=sid,result=respond(sid,sys.stdin.read()))
else:
    sid=None
    for line in sys.stdin:
        p=json.loads(line)
        if 'method' not in p:
            assert p['id']==888 and p['result']['outcome']['optionId']=='reject'
            (Path.cwd()/'permission').write_text('rejected')
            out(id=turn,result=dict(stopReason='end_turn'))
            continue
        i,m,params=p['id'],p['method'],p['params']
        if m=='initialize':
            caps={'list':{}}
            if name!='cursor-agent':caps['resume']={}
            out(id=i,result=dict(protocolVersion=1,agentCapabilities=dict(loadSession=True,sessionCapabilities=caps)))
        elif m=='session/list':
            out(id=i,result=dict(sessions=[dict(sessionId=d.name,cwd=str(d),title='hidden project')
                                         for d in (folder/'work').iterdir()]))
        elif m in ('session/resume','session/load'):
            assert m==('session/load' if name=='cursor-agent' else 'session/resume')
            sid=params['sessionId']
            if (folder/'reject').exists():
                out(id=i,error=dict(code=-32000,message='auth required'))
                continue
            assert Path(params['cwd'])==Path.cwd()
            out(method='session/update',params=dict(sessionId=sid,update=dict(sessionUpdate='agent_message_chunk',
                content=dict(type='text',text='old replay'))))
            out(id=i,result={})
        elif m=='session/prompt':
            assert sid and params['sessionId']==sid
            text=params['prompt'][0]['text']
            result=respond(sid,text)
            if text=='permission':
                turn=i
                out(id=888,method='session/request_permission',params=dict(sessionId=sid,
                    toolCall=dict(title='Read example?'),options=[dict(kind='reject_once',optionId='reject',name='No')]))
                continue
            out(method='session/update',params=dict(sessionId=sid,update=dict(sessionUpdate='agent_message_chunk',
                content=dict(type='text',text=result))))
            out(id=i,result=dict(stopReason='end_turn'))
        else: raise AssertionError()
'''


class Quiet(Preview):
    def log_message(self, *args):
        pass


def write(path, row):
    path.parent.mkdir(parents=True,exist_ok=True)
    with path.open("a") as f:
        print(json.dumps(row),file=f)


class Lab:
    def __init__(self, home):
        self.home=home.resolve()
        cli=self.home/'.local/bin'
        cli.mkdir(parents=True)
        for name in ('claude','agy','grok','cursor-agent'):
            file=cli/name
            file.write_text('#!'+sys.executable+'\n'+CLI)
            file.chmod(0o700)
        self.cfg=Connections(self.home,dict(HOME=str(self.home),PATH=str(cli)+os.pathsep+os.defpath,
                                        TODA_KAON_API_KEY='test-only',TODA_RELEASE_REPOSITORY=''),
                             'linux','test',summary_provider='')
        self.locations={}

    def grant(self, sources):
        self.cfg.save(self.settings(sources))

    def settings(self, sources):
        return dict(progress=list(sources), usage=[s for s in sources if s!='grok-cli'],
                    version=self.cfg.version,revision=self.cfg.read()['revision'],language='zh')

    def begin(self, source, sid=None):
        sid=sid or str(uuid4())
        cwd=self.home/'work'/sid
        cwd.mkdir(parents=True,exist_ok=True)
        if source=='claude':
            path=self.home/'.claude/projects/test'/(sid+'.jsonl')
            row=dict(sessionId=sid,type='user',cwd=str(cwd),timestamp=time.time(),message={'content':'private prompt'})
        elif source=='antigravity':
            path=self.home/'.gemini/antigravity-cli/brain'/sid/'.system_generated/logs/transcript.jsonl'
            row=dict(source='USER_EXPLICIT',type='USER_INPUT',created_at=time.time(),content='private prompt')
        else:
            root=self.home/('.cursor' if source=='cursor' else '.grok/agent-host')
            path=root/'projects/test/agent-transcripts'/sid/(sid+'.jsonl')
            row=dict(role='user', message=dict(content='private prompt'))
            if source=='grok-cli':
                meta=root/'sessions'/sid/'meta.json'
                meta.parent.mkdir(parents=True,exist_ok=True)
                meta.write_text(json.dumps(dict(sessionId=sid,workspacePaths=[str(cwd)])))
        self.locations[source,sid]=path
        write(path,row)
        return sid

    def end(self, source, sid, text="Work finished"):
        path=self.locations[source,sid]
        if source=='claude':
            write(path,dict(sessionId=sid,type='assistant',timestamp=time.time(),
                            message=dict(content=text,stop_reason='end_turn')))
        elif source=='antigravity':
            write(path,dict(source='MODEL',type='PLANNER_RESPONSE',content=text,status='DONE',created_at=time.time()))
        else:
            write(path,dict(role='assistant',message=dict(content=text)))
            write(path,dict(type='turn_ended',status='success'))

    def received(self,sid):
        file=self.home/'work'/sid/'received'
        return [json.loads(row) for row in file.read_text().splitlines()] if file.exists() else []


@unittest.skipIf(os.name=='nt','test fixtures use POSIX executable scripts')
class AutoRouteTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.lab=Lab(Path(tmp.name))
        self.cfg=self.lab.cfg
        self.sources=['claude','antigravity','cursor','grok-cli']
        self.lab.grant(self.sources)
        self.start_server()

    def start_server(self):
        self.server=PreviewServer(('127.0.0.1',0),Quiet,connections=self.cfg)
        self.server.chat_db=self.lab.home/'inbox.sqlite'
        thread=threading.Thread(target=self.server.serve_forever,args=(.01,),daemon=True)
        thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(thread.join)
        self.addCleanup(self.server.shutdown)

    def request(self, path='/chat/inbox', data=None, expected=200):
        port=self.server.server_port
        with closing(http.client.HTTPConnection('127.0.0.1',port,timeout=5)) as conn:
            conn.request('GET' if data is None else 'POST',path,json.dumps(data) if data is not None else None,
                         {'Origin':f'http://127.0.0.1:{port}','X-Notch-Chat':'1','X-Toda-Routes':'1',
                          'X-Toda-Usage':'1','Content-Type':'application/json','X-Toda-History':'initial'})
            response=conn.getresponse()
            obj=json.load(response)
            self.assertEqual(response.status,expected,obj.get('error'))
            return obj

    def poll(self):
        self.server.codex_tasks.deadline=0
        return self.request()

    def wait(self, cond):
        for _ in range(140):
            state=self.poll()
            if cond(state):
                return state
            time.sleep(.025)
        self.fail(('timeout',state['agentRoutes'],[(t['agentId'],t['status']) for t in state['tasks']]))

    def payload(self,tag,route,text):
        return dict(author="You",clientId=uuid4().hex,threadId=tag,binding=route["binding"],route=route["mode"],text=text)

    def test_busy_agent_does_not_accept_or_replay_a_local_copy(self):
        sid=self.lab.begin("claude")
        tag,route=next(iter(self.poll()["agentRoutes"].items()))
        self.assertEqual(route["mode"], "busy")
        body=self.payload(tag,route,"never submit")
        for mode in ("busy","resume"):
            result=self.request(data=dict(body,route=mode),expected=409)
            self.assertEqual(result["error"],"agent_busy")
        self.lab.end("claude",sid)
        idle=self.wait(lambda b: b["agentRoutes"][tag]["mode"]=="resume")
        self.assertFalse(self.lab.received(sid))
        self.assertFalse([m for m in idle["messages"] if m["author"]=="You"])

    def test_all_four_simultaneous(self):
        ids={s:self.lab.begin(s) for s in self.sources}
        d=self.wait(lambda b:len(b['agentRoutes'])==4 and all(r['mode']=='busy' for r in b['agentRoutes'].values()))
        self.assertEqual(len(d['tasks']),4)
        tags={t['agentId']:'Captain-'+str(int(t['captainId'][:2])) for t in d['tasks']}
        for source,tag in tags.items():
            payload=self.payload(tag,d['agentRoutes'][tag],source)
            self.request(data=payload,expected=409)
            self.assertFalse(self.lab.received(ids[source]))
        for source,sid in ids.items():
            self.lab.end(source,sid)
        idle=self.wait(lambda b:len(b['agentRoutes'])==4 and all(r['mode']=='resume' for r in b['agentRoutes'].values()))
        for source,tag in tags.items():
            payload=self.payload(tag,idle['agentRoutes'][tag],source)
            for _ in range(2):
                receipt=self.request(data=payload,expected=201)
                self.assertEqual(receipt["delivery"],"submitted")
        self.wait(lambda b:all(self.lab.received(sid) for sid in ids.values()))
        for source,sid in ids.items():
            self.assertEqual(self.lab.received(sid),[source])
        result=json.dumps(self.poll())
        for word in ['private prompt','old replay','private reply','hidden project',str(self.lab.home),'sessionId']:
            self.assertNotIn(word,result)

    def test_choices_and_permission(self):
        sid=self.lab.begin('grok-cli')
        tag,route=next(iter(self.poll()['agentRoutes'].items()))
        self.lab.end('grok-cli',sid,'Which color?\n1. Red\n2. Pink')
        for k,pick in enumerate([1,'Mint',0]):
            b=self.wait(lambda b:b['pendingChoices'])
            key=next(iter(b['pendingChoices']))
            answer=dict(threadId=tag,key=key,selected=[pick])
            self.request('/chat/choice',answer,202)
            self.request('/chat/choice',answer,409)
            if k==2: break
            b=self.wait(lambda b:len(self.lab.received(sid))==1+k*2 and b['agentRoutes'][tag]['mode']=='resume')
            self.request(data=self.payload(tag,b['agentRoutes'][tag],['choose','permission'][k]),expected=201)
        self.wait(lambda b:(self.lab.home/'work'/sid/'permission').exists())
        self.assertEqual(self.lab.received(sid),['Pink','choose','Mint','permission'])

    def test_revoke_and_stale(self):
        sid=self.lab.begin('claude')
        tag,route=next(iter(self.poll()['agentRoutes'].items()))
        body=self.payload(tag,route,'do not send')
        self.request(data=body,expected=409)
        self.request('/connections',self.lab.settings(['cursor']))
        self.lab.end('claude',sid)
        self.assertFalse(self.poll()['agentRoutes'])
        self.request(data=body,expected=409)
        self.assertFalse(self.lab.received(sid))

    def test_no_grant_no_history_no_spoof(self):
        self.lab.grant([])
        sid=self.lab.begin('claude')
        self.lab.end('claude',sid,'Which one?\n1. A\n2. B')
        self.assertFalse(self.poll()['tasks'])
        time.sleep(.01)
        self.lab.grant(['claude'])
        self.assertFalse(self.poll()['agentRoutes'])
        fake=dict(agentId='claude',captainId='01-curious',title='manual',model='x',id='manual',
                  status='Running',startedAt=int(time.time()*1000),sessionId=sid)
        self.request('/tasks/active',dict(tasks=[fake]))
        self.assertFalse(self.poll()['agentRoutes'])
        self.assertFalse(self.poll()['pendingChoices'])

    def test_login_failure_no_fallback(self):
        sid=self.lab.begin('cursor')
        (self.lab.home/'reject').touch()
        b=self.wait(lambda b:any(v['mode']=='busy' for v in b['agentRoutes'].values()))
        tag,route=next(iter(b['agentRoutes'].items()))
        self.lab.end('cursor',sid)
        self.request(data=self.payload(tag,route,'stop'),expected=503)
        self.wait(lambda b:b['agentRoutes'][tag]['failed'])
        self.assertFalse(self.lab.received(sid))

    def test_different_agents_same_id_and_restart(self):
        sid=self.lab.begin('claude')
        self.lab.begin('grok-cli',sid)
        d=self.poll()
        self.assertEqual(len(d['agentRoutes']),2)
        self.assertEqual(len(set(t['captainId'] for t in d['tasks'])),2)
        tag,route=next(iter(d['agentRoutes'].items()))
        self.server.shutdown()
        self.server.server_close()
        self.start_server()
        other=self.poll()
        self.assertEqual({t['agentId']:t['captainId'] for t in d['tasks']},
                         {t['agentId']:t['captainId'] for t in other['tasks']})
        self.request(data=self.payload(tag,route,'stale'),expected=409)
        self.assertFalse(self.lab.received(sid))

    def test_completed_cli_recipients_survive_restart_without_history_replay(self):
        ids={s:self.lab.begin(s) for s in self.sources}
        live=self.wait(lambda d:len(d["agentRoutes"])==4)
        tags={t["agentId"]:"Captain-"+str(int(t["captainId"][:2])) for t in live["tasks"]}
        for source,sid in ids.items():
            self.lab.end(source,sid)
        done=self.wait(lambda d:not d["tasks"] and len(d["agentRoutes"])==4)
        self.server.shutdown()
        self.server.server_close()
        self.start_server()
        idle=self.wait(lambda d:len(d["agentRoutes"])==4 and
                       all(route["mode"]=="resume" for route in d["agentRoutes"].values()))
        self.assertFalse(idle["tasks"])
        self.assertEqual(len(done["messages"]),len(idle["messages"]))
        for source,tag in tags.items():
            route=idle["agentRoutes"][tag]
            self.assertTrue(route["returnTitle"])
            self.assertNotEqual(route["binding"],done["agentRoutes"][tag]["binding"])
            self.assertNotIn(ids[source],json.dumps(idle))
            self.request(data=self.payload(tag,route,source),expected=201)
        self.wait(lambda d:all(self.lab.received(sid) for sid in ids.values()))
        for source,sid in ids.items():
            self.assertEqual(self.lab.received(sid),[source])

    def test_idle_codex_exact_thread_after_history_expires_and_restart(self):
        self.cfg.save(dict(self.lab.settings([]),codexTasks=True,codexChat=True))
        folder=self.lab.home/'.codex/sessions'
        folder.mkdir(parents=True)
        sid,other=str(uuid4()),str(uuid4())
        exe=self.lab.home/'.local/bin/codex'
        exe.write_text('#!'+sys.executable+'\n'+r"""
import json,sys
from pathlib import Path
for line in sys.stdin:
    msg=json.loads(line)
    if "id" not in msg:continue
    method,p=msg["method"],msg["params"]
    result={}
    if method=="thread/resume":
        assert p["excludeTurns"]
        result=dict(thread=dict(id=p["threadId"],status=dict(type="idle")))
    elif method=="turn/start":
        result=dict(turn=dict(id="resumed"))
    else:
        assert method=="initialize"
    with Path("rpc").open("a") as f:
        print(json.dumps([method,p.get("threadId"),p.get("input")]),file=f)
    print(json.dumps(dict(id=msg["id"],result=result)),flush=True)
""")
        exe.chmod(0o700)
        def event(session,kind):
            write(folder/('rollout-'+session+'.jsonl'),
                  dict(timestamp=time.time(),type="event_msg",payload=dict(type=kind)))
        event(sid,"task_started")
        live=self.poll()
        tag,route=next(iter(live["agentRoutes"].items()))
        event(sid,"task_complete")
        event(other,"task_started")
        event(other,"task_complete")
        idle=self.poll()
        self.assertEqual(list(idle["agentRoutes"]),[tag])
        self.assertEqual(idle["agentRoutes"][tag]["binding"],route["binding"])
        self.assertEqual(idle["agentRoutes"][tag]["mode"],"resume")
        time.sleep(.01)
        event(sid,"task_started")
        event(sid,"task_complete")
        quick=self.poll()["agentRoutes"][tag]
        self.assertNotEqual(quick["scope"],route["scope"])
        self.assertEqual(quick["binding"],route["binding"])
        saved=self.server.codex_tasks.returns_path.read_text()
        self.assertNotIn(sid,saved)
        self.assertNotIn(str(folder),saved)
        self.server.shutdown()
        self.server.server_close()
        self.start_server()
        with patch("notch_codex_tasks.time.time",return_value=time.time()+90000):
            idle=self.poll()
            self.assertFalse(idle["tasks"] or idle["recentTasks"])
            recovered=idle["agentRoutes"][tag]
            self.assertNotIn(sid,json.dumps(idle))
            self.request(data=self.payload(tag,route,"stale"),expected=409)
            self.assertFalse((self.lab.home/"rpc").exists())
            data=self.payload(tag,recovered,"continue here")
            receipt=self.request(data=data,expected=201)
            self.assertEqual(receipt["delivery"],"submitted")
            self.assertEqual(self.request(data=data,expected=201),receipt)
        rpc=[json.loads(s) for s in (self.lab.home/"rpc").read_text().splitlines()]
        self.assertEqual(rpc,[["initialize",None,None],["thread/resume",sid,None],
                             ["turn/start",sid,[dict(type="text",text="continue here")]]])
        self.request("/connections",self.lab.settings([]))
        self.request("/connections",dict(self.lab.settings([]),codexTasks=True,codexChat=True))
        self.assertFalse(self.poll()["agentRoutes"])
        self.request(data=data,expected=409)

    def test_manual_reassignment_invalidates_idle_recipient(self):
        sid=self.lab.begin('claude')
        task=self.poll()["tasks"][0]
        self.lab.end("claude",sid)
        tag,route=next(iter(self.poll()["agentRoutes"].items()))
        fake=dict(task,id="manual",agentId="manual")
        self.request("/tasks/active",dict(tasks=[fake]))
        self.request("/tasks/active",dict(tasks=[]))
        self.assertNotIn(tag,self.poll()["agentRoutes"])
        self.request(data=self.payload(tag,route,'never redirect'),expected=409)
        self.assertFalse(self.lab.received(sid))

    def test_upgrade_uses_last_assigned_turn_only_and_rejects_replaced_log(self):
        sid=self.lab.begin("claude")
        tag,route=next(iter(self.poll()["agentRoutes"].items()))
        self.lab.end("claude",sid)
        self.poll()
        self.server.shutdown()
        self.server.server_close()
        self.server.codex_tasks.returns_path.unlink()
        # An unrelated completed session in the same CLI is not a destination.
        unassigned=self.lab.begin("claude")
        self.lab.end("claude",unassigned)
        self.start_server()
        idle=self.poll()
        self.assertEqual(list(idle["agentRoutes"]),[tag])
        restored=idle["agentRoutes"][tag]
        self.assertEqual(restored["scope"],route["scope"])
        path=self.lab.locations["claude",sid]
        moved=path.with_suffix(".moved")
        path.rename(moved)
        path.write_bytes(moved.read_bytes())
        self.assertFalse(self.poll()["agentRoutes"])
        self.request(data=self.payload(tag,restored,"do not redirect"),expected=409)
        self.assertFalse(self.lab.received(sid) or self.lab.received(unassigned))

    def test_grok_input_only(self):
        sid=self.lab.begin('grok-cli')
        self.lab.locations['grok-cli',sid].write_text('')
        write(self.lab.home/'.grok/sessions/folder/prompt_history.jsonl',
              dict(session_id=sid,timestamp=time.time(),is_bash=False,prompt='private prompt'))
        d=self.poll()
        tag,route=next(iter(d['agentRoutes'].items()))
        self.assertEqual(route['mode'],'resume')
        self.request(data=self.payload(tag,route,'test'),expected=201)
        self.wait(lambda b:self.lab.received(sid)==['test'])

    def test_external_turn_after_toda_and_multi_select(self):
        sid=self.lab.begin('claude')
        tag,route=next(iter(self.poll()['agentRoutes'].items()))
        self.lab.end('claude',sid)
        self.request(data=self.payload(tag,route,'check'),expected=201)
        self.wait(lambda b:self.lab.received(sid)==['check'] and b['agentRoutes'][tag]['mode']=='resume')
        self.lab.begin('claude',sid)
        self.poll()
        self.lab.end('claude',sid,'请选择哪些内容（多选）？\n1. 首页\n2. 用量')
        b=self.wait(lambda b:b['pendingChoices'])
        key=next(iter(b['pendingChoices']))
        self.request('/chat/choice',dict(threadId=tag,key=key,selected=[[0,1]]),202)
        self.wait(lambda b:self.lab.received(sid)==['check','首页\n用量'])

    def test_replaced_log_rejects_previous_binding(self):
        sid=self.lab.begin('claude')
        tag,route=next(iter(self.poll()['agentRoutes'].items()))
        path=self.lab.locations['claude',sid]
        path.rename(path.with_suffix('.old'))
        self.lab.begin('claude',sid)
        self.request(data=self.payload(tag,route,'stale'),expected=409)
        self.assertNotEqual(route['binding'],self.poll()['agentRoutes'][tag]['binding'])
        self.assertFalse(self.lab.received(sid))

    def test_busy_agent_missing_or_ambiguous_workspace(self):
        sid=self.lab.begin('grok-cli')
        tag,route=next(iter(self.poll()['agentRoutes'].items()))
        self.request(data=self.payload(tag,route,'do not send'),expected=409)
        meta=self.lab.home/'.grok/agent-host/sessions'/sid/'meta.json'
        meta.write_text(json.dumps(dict(sessionId=sid,workspacePaths=[str(self.lab.home),str(self.lab.home/'work')])))
        self.lab.end('grok-cli',sid)
        self.assertFalse(self.poll()['agentRoutes'])
        self.assertFalse(self.lab.received(sid))

    def test_partial_grant_does_not_activate_cli(self):
        payload=self.lab.settings(['claude'])
        payload['usage']=[]
        self.cfg.save(payload)
        self.lab.begin('claude')
        self.assertEqual(self.poll()['agentRoutes'],{})

    def test_codex_and_cli_use_shared_pool(self):
        payload=self.lab.settings(['claude','codex'])
        payload.update(codexTasks=True,codexChat=True)
        self.cfg.save(payload)
        sid=self.lab.begin('claude')
        write(self.lab.home/'.codex/sessions'/('rollout-'+sid+'.jsonl'),
              dict(timestamp=time.time(),type='event_msg',payload=dict(type='task_started')))
        b=self.poll()
        self.assertEqual({t['agentId'] for t in b['tasks']},{'claude','codex'})
        self.assertEqual(len({t['captainId'] for t in b['tasks']}),2)
        self.assertEqual(len(b['agentRoutes']),2)
