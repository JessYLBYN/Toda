"""Local fake commands exercise the actual stdio transport, never a personal session."""
import sys
import time
import unittest
from tempfile import TemporaryDirectory
from pathlib import Path
from uuid import uuid4
from notch_agent_session import ACP, AcpSession, ClaudeSession
from notch_chat_store import ChatStore, ChatError

AGENT = r"""
import sys,json
def out(**kw):
 print(json.dumps(dict(jsonrpc='2.0',**kw)),flush=True)
def update(sid,**kw):
 out(method='session/update',params=dict(sessionId=sid,update=kw))
def text(sid,value):
 update(sid,sessionUpdate='agent_message_chunk',content=dict(type='text',text=value))
for line in sys.stdin:
 p=json.loads(line)
 method=p.get('method')
 if method=='initialize':
  caps={} if sys.argv[1]=='unsupported' else {'loadSession':True}
  if sys.argv[1]=='resume':caps['sessionCapabilities']=dict(resume={})
  out(id=p['id'],result=dict(protocolVersion=1,agentCapabilities=caps))
 elif method in ('session/load','session/resume'):
  assert method=='session/'+sys.argv[1]
  assert p['params']['sessionId']=='chosen'
  text('chosen','old conversation')
  out(id=p['id'],result={})
 elif method=='session/prompt':
  assert p['params']==dict(sessionId='chosen',prompt=[dict(type='text',text='continue my task')])
  request=p['id']
  text('other','wrong thread')
  update('chosen',sessionUpdate='agent_thought_chunk',content=dict(type='text',text='hidden'))
  update('chosen',sessionUpdate='plan',entries=[dict(status='completed',content='inspect'),dict(status='in_progress',content='test')])
  text('chosen','current ')
  text('chosen','reply')
  out(id=91,method='session/request_permission',params=dict(sessionId='chosen',toolCall=dict(title='Read sample.txt?'),
    options=[dict(kind=k,optionId=k,name=k) for k in ['allow_once','allow_always','reject_once']]))
 elif p.get('id')==91:
  assert p['result']['outcome']==dict(outcome='selected',optionId='reject_once')
  text('chosen','answer received')
  out(id=request,result=dict(stopReason='end_turn'))
 else:
  raise ValueError()
"""
class TestSession(unittest.TestCase):
    def setUp(self):
        tmp=TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path=Path(tmp.name)
        self.store=ChatStore(self.path/'db')
        self.msg=dict(threadId='Captain-1',author='You',text='continue my task',clientId='test')
    def open(self,mode):
        agent=AcpSession("kimi-cli","chosen","01-curious",self.store,"Kimi CLI")
        self.addCleanup(agent.close)
        agent.connect([sys.executable,'-u','-c',AGENT,mode],self.path)
        return agent
    def wait(self,fn):
        for _ in range(150):
            if fn(): return
            time.sleep(.02)
        self.fail('timed out')
    def test_capabilities(self):
        with self.assertRaises(ValueError):
            self.open("unsupported")
        self.assertTrue(self.open("resume").online)
        self.assertEqual(self.store.read(0)['messages'],[])
    def test_busy_session_does_not_record_a_local_placeholder(self):
        agent=ClaudeSession("claude",str(uuid4()),"01-curious",self.store,"Claude Code")
        agent.online=True
        started=[]
        agent.start=started.append
        entry=agent.send(self.msg)
        self.assertEqual(self.store.delivery(entry),"submitted")
        self.assertEqual(agent.send(self.msg),entry)
        second=dict(self.msg,clientId="second",text="next")
        with self.assertRaisesRegex(ChatError,"agent_busy"):
            agent.send(second)
        agent.finish()
        self.assertEqual(started,[self.msg["text"]])
        self.assertEqual(len(self.store.read(0)["messages"]),1)
        agent.send(second)
        self.assertEqual(started,[self.msg["text"],"next"])

    def test_original_thread(self):
        agent=self.open("load")
        with self.assertRaisesRegex(ChatError,"wrong_thread"):
            agent.send(dict(self.msg,threadId="Captain-2"))
        receipt=agent.send(self.msg)
        self.wait(lambda:agent.pending)
        self.assertEqual(agent.send(self.msg),receipt)
        self.assertEqual(agent.task['progress'],dict(step=2,steps=['inspect','test']))
        key=next(iter(agent.pending))
        selection=dict(threadId="Captain-1",key=key,selected=[1])
        with self.assertRaisesRegex(ChatError,"choice_closed"):
            agent.answer(dict(selection,threadId='Captain-3'))
        agent.answer(selection)
        self.wait(lambda:not agent.busy)
        self.assertNotIn("progress",agent.task)
        self.assertEqual([m['text'] for m in self.store.read(0)['messages']],
           [self.msg['text'],'current reply','Read sample.txt?','answer received'])
        with self.assertRaisesRegex(ChatError,"choice_closed"):
            agent.answer(selection)
    def test_claude(self):
        sid=str(uuid4())
        agent=ClaudeSession("claude",sid,"01-curious",self.store,"Claude Code")
        self.addCleanup(agent.close)
        program="""import sys,json
assert sys.argv[1:]==['--resume',sys.argv[2],'--print','--output-format','json']
print(json.dumps(dict(session_id=sys.argv[2],result='re: '+sys.stdin.read())))"""
        agent.connect([sys.executable,'-c',program],self.path)
        agent.send(self.msg)
        self.wait(lambda:not agent.busy)
        self.assertEqual(self.store.read(0)['messages'][-1]['text'],'re: continue my task')

if __name__=='__main__':
    unittest.main()
